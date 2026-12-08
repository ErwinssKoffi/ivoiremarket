package telegram

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

type WebhookHandler struct {
	service *Service
	secret  string
	logger  *slog.Logger
}

var ErrUpdateInProgress = errors.New("mise à jour Telegram déjà en cours de traitement")

func NewWebhookHandler(service *Service, secret string, logger *slog.Logger) *WebhookHandler {
	if logger == nil {
		logger = slog.Default()
	}
	return &WebhookHandler{service: service, secret: secret, logger: logger}
}

func (h *WebhookHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if h.secret == "" || h.service == nil || h.service.cfg.TelegramBotToken == "" {
		http.Error(w, "Telegram webhook is not configured", http.StatusServiceUnavailable)
		return
	}
	provided := r.Header.Get("X-Telegram-Bot-Api-Secret-Token")
	if len(provided) != len(h.secret) || subtle.ConstantTimeCompare([]byte(provided), []byte(h.secret)) != 1 {
		http.Error(w, "Unauthorized", http.StatusUnauthorized)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	defer r.Body.Close()
	var update Update
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(&update); err != nil {
		http.Error(w, "Invalid Telegram update", http.StatusBadRequest)
		return
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		http.Error(w, "Invalid Telegram update", http.StatusBadRequest)
		return
	}
	if update.UpdateID <= 0 {
		http.Error(w, "Invalid Telegram update id", http.StatusBadRequest)
		return
	}
	if err := h.service.HandleUpdate(r.Context(), update); err != nil {
		if errors.Is(err, ErrUpdateInProgress) {
			http.Error(w, "Telegram update is still processing", http.StatusServiceUnavailable)
			return
		}
		h.logger.Error("traitement webhook Telegram échoué", "update_id", update.UpdateID, "err", err)
		http.Error(w, "Telegram update processing failed", http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Service) HandleUpdate(ctx context.Context, update Update) error {
	if s.pool == nil {
		return errors.New("base de données indisponible pour le webhook Telegram")
	}
	claimed, err := s.claimUpdate(ctx, update.UpdateID)
	if err != nil {
		return err
	}
	if !claimed {
		return nil
	}

	if update.CallbackQuery != nil {
		if err := s.handleCallback(ctx, update); err != nil {
			return s.releaseFailedUpdate(ctx, update.UpdateID, err)
		}
	} else if update.Message != nil {
		if err := s.handleMessage(ctx, update); err != nil {
			return s.releaseFailedUpdate(ctx, update.UpdateID, err)
		}
	}
	if err := s.completeUpdate(ctx, update.UpdateID); err != nil {
		return err
	}
	return nil
}

func (s *Service) claimUpdate(ctx context.Context, updateID int64) (bool, error) {
	var status string
	err := s.pool.QueryRow(ctx, `
		INSERT INTO telegram_updates (update_id, status, claimed_at)
		VALUES ($1, 'processing', NOW())
		ON CONFLICT (update_id) DO UPDATE SET status = 'processing', claimed_at = NOW()
		WHERE telegram_updates.status = 'pending'
		   OR (telegram_updates.status = 'processing' AND telegram_updates.claimed_at < NOW() - INTERVAL '30 seconds')
		RETURNING status
	`, updateID).Scan(&status)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			if queryErr := s.pool.QueryRow(ctx, `SELECT status FROM telegram_updates WHERE update_id = $1`, updateID).Scan(&status); queryErr != nil {
				return false, fmt.Errorf("vérifier le statut de la mise à jour Telegram: %w", queryErr)
			}
			if status == "processed" {
				return false, nil
			}
			return false, ErrUpdateInProgress
		}
		return false, fmt.Errorf("réserver la mise à jour Telegram: %w", err)
	}
	return true, nil
}

func (s *Service) releaseUpdate(ctx context.Context, updateID int64) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE telegram_updates SET status = 'pending', claimed_at = NULL
		WHERE update_id = $1 AND status = 'processing'
	`, updateID)
	if err != nil {
		return fmt.Errorf("libérer la mise à jour Telegram après erreur: %w", err)
	}
	return nil
}

func (s *Service) releaseFailedUpdate(ctx context.Context, updateID int64, cause error) error {
	if err := s.releaseUpdate(ctx, updateID); err != nil {
		return errors.Join(cause, err)
	}
	return cause
}

func (s *Service) completeUpdate(ctx context.Context, updateID int64) error {
	_, err := s.pool.Exec(ctx, `
		UPDATE telegram_updates SET status = 'processed', processed_at = NOW()
		WHERE update_id = $1 AND status = 'processing'
	`, updateID)
	if err != nil {
		return fmt.Errorf("terminer la mise à jour Telegram: %w", err)
	}
	return nil
}

func (s *Service) handleMessage(ctx context.Context, update Update) error {
	message := update.Message
	if message == nil || message.From == nil || message.From.IsBot {
		return nil
	}
	text := strings.TrimSpace(message.Text)
	if message.Chat.ID == s.cfg.TelegramSupportChatID && message.Chat.Type != "private" {
		return s.handleSupportGroupMessage(ctx, update.UpdateID, message)
	}
	if message.Chat.Type != "private" || text == "" {
		return nil
	}
	if utf8.RuneCountInString(text) > 3900 {
		return s.bot.SendMessage(ctx, message.Chat.ID, "Votre message est trop long. Envoyez un texte de moins de 3900 caractères.")
	}

	command, args := parseCommand(text)
	if command == "/start" {
		fields := strings.Fields(args)
		code := ""
		if len(fields) > 0 {
			code = fields[0]
		}
		return s.handleStart(ctx, update.UpdateID, message, code)
	}
	customer, err := s.findLinkedCustomer(ctx, message.From.ID, message.Chat.ID)
	if errors.Is(err, ErrAccountNotLinked) {
		return s.bot.SendMessage(ctx, message.Chat.ID, "Ce bot est réservé aux clients inscrits. Connectez-vous sur le site IvoireMarché, puis utilisez le bouton Telegram pour lier votre compte.")
	}
	if err != nil {
		return err
	}
	conv, err := s.loadConversation(ctx, customer.AccountID)
	if err != nil {
		return err
	}
	if err := s.appendMessage(ctx, conv.ID, update.UpdateID, "customer", text); err != nil {
		return err
	}
	return s.handleCustomerText(ctx, update.UpdateID, message.Chat.ID, customer, conv, command, args, text)
}

func (s *Service) handleStart(ctx context.Context, updateID int64, message *Message, code string) error {
	var customer *linkedCustomer
	var err error
	if code != "" {
		customer, err = s.consumeLinkCode(ctx, code, message.From.ID, message.Chat.ID, message.From.Username)
		if errors.Is(err, ErrInvalidLinkCode) {
			customer, err = s.findLinkedCustomer(ctx, message.From.ID, message.Chat.ID)
		}
	} else {
		customer, err = s.findLinkedCustomer(ctx, message.From.ID, message.Chat.ID)
	}
	if errors.Is(err, ErrTelegramIdentityLinked) {
		return s.bot.SendMessage(ctx, message.Chat.ID, "Ce compte Telegram est déjà lié à un autre compte client. Déliez d’abord l’ancien compte avec /deconnecter, puis réessayez.")
	}
	if errors.Is(err, ErrAccountNotLinked) || errors.Is(err, ErrInvalidLinkCode) {
		return s.bot.SendMessage(ctx, message.Chat.ID, "Pour utiliser l’assistant, créez un compte ou connectez-vous sur le site IvoireMarché, puis cliquez sur son bouton Telegram. Le lien de liaison est à usage unique et expire après 10 minutes.")
	}
	if err != nil {
		return err
	}
	conv, err := s.loadConversation(ctx, customer.AccountID)
	if err != nil {
		return err
	}
	welcome := "Bonjour " + customer.FirstName + " ! Votre compte IvoireMarché est lié.\n\nJe peux répondre aux questions sur le catalogue et la livraison, consulter vos commandes, préparer une commande après votre confirmation ou transmettre une demande au support.\n\nVos messages sont conservés 90 jours; les questions libres sont traitées par Gemini. Utilisez /help pour les commandes ou /deconnecter pour délier votre compte."
	return s.respond(ctx, conv, updateID, message.Chat.ID, welcome, nil)
}

func (s *Service) handleCustomerText(
	ctx context.Context,
	updateID int64,
	chatID int64,
	customer *linkedCustomer,
	conv *conversation,
	command string,
	args string,
	text string,
) error {
	if command == "/assistant" {
		if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, "assistant"); err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, "L’assistant automatique est de nouveau actif. Utilisez /support pour joindre l’équipe.", nil)
	}
	if conv.State == "await_address" && command == "" {
		return s.handleAddress(ctx, updateID, chatID, conv, text)
	}
	if conv.State == "await_landmark" && command == "" {
		return s.handleLandmark(ctx, updateID, chatID, conv, text)
	}
	if conv.State == "await_support_message" && command == "" {
		return s.openSupportRequest(ctx, updateID, chatID, customer, conv, text, nil)
	}
	if conv.Mode == "human" && command == "" {
		return s.forwardToSupport(ctx, updateID, chatID, customer, conv, text)
	}

	switch command {
	case "/help":
		return s.respond(ctx, conv, updateID, chatID, "Commandes disponibles :\n/catalog — voir les produits\n/commander — préparer une commande\n/orders — consulter vos commandes\n/suivre NUMÉRO — suivre une commande\n/annuler-commande NUMÉRO — demander son annulation au support\n/support MESSAGE — parler à l’équipe\n/assistant — revenir à l’assistant automatique\n/deconnecter — délier votre compte Telegram\n/annuler — arrêter la saisie en cours", nil)
	case "/catalog":
		return s.showProducts(ctx, updateID, chatID, conv, false)
	case "/commander":
		if args == "" {
			return s.showProducts(ctx, updateID, chatID, conv, true)
		}
		return s.beginOrderBySlug(ctx, updateID, chatID, conv, args)
	case "/orders":
		result, err := s.accountOrders(ctx, customer.CustomerID, "")
		if err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, result, nil)
	case "/suivre":
		if args == "" {
			return s.respond(ctx, conv, updateID, chatID, "Indiquez le numéro de commande : /suivre IVM-...", nil)
		}
		result, err := s.accountOrders(ctx, customer.CustomerID, args)
		if errors.Is(err, pgx.ErrNoRows) {
			result = "Aucune commande ne correspond à ce numéro dans votre compte."
			err = nil
		}
		if err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, result, nil)
	case "/annuler-commande":
		if args == "" {
			return s.respond(ctx, conv, updateID, chatID, "Indiquez le numéro de commande à transmettre au support : /annuler-commande IVM-...", nil)
		}
		return s.requestOrderCancellation(ctx, updateID, chatID, customer, conv, args)
	case "/support":
		if args == "" {
			if err := s.saveConversation(ctx, conv, "await_support_message", map[string]any{}, conv.Mode); err != nil {
				return err
			}
			return s.respond(ctx, conv, updateID, chatID, "Décrivez votre demande; elle sera transmise à l’équipe de support.", nil)
		}
		return s.openSupportRequest(ctx, updateID, chatID, customer, conv, args, nil)
	case "/annuler":
		if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, "Saisie annulée. Aucune commande n’a été créée.", nil)
	case "/deconnecter":
		if _, err := s.pool.Exec(ctx, `
			DELETE FROM telegram_customer_links WHERE customer_account_id = $1
		`, customer.AccountID); err != nil {
			return fmt.Errorf("délier le compte Telegram: %w", err)
		}
		if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, "assistant"); err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, "Votre compte Telegram est délié. Vous pouvez arrêter cette conversation ou relier un compte depuis le site.", nil)
	case "":
		if conv.State == "await_confirmation" {
			return s.respond(ctx, conv, updateID, chatID, "Utilisez les boutons Confirmer ou Annuler pour terminer la commande.", nil)
		}
		return s.answerQuestion(ctx, updateID, chatID, conv)
	default:
		return s.respond(ctx, conv, updateID, chatID, "Commande inconnue. Utilisez /help pour voir les options.", nil)
	}
}

func (s *Service) answerQuestion(ctx context.Context, updateID int64, chatID int64, conv *conversation) error {
	catalog, err := s.catalogContext(ctx)
	if err != nil {
		s.logger.Error("chargement du contexte Telegram échoué", "update_id", updateID, "err", err)
		return s.respond(ctx, conv, updateID, chatID, "Je ne peux pas consulter le catalogue pour le moment. Réessayez ou utilisez /support.", nil)
	}
	history, err := s.conversationHistory(ctx, conv.ID, 12)
	if err != nil {
		return err
	}
	answer, err := generateAnswer(ctx, s.cfg.GeminiAPIKey, catalog, history)
	if err != nil {
		s.logger.Error("réponse Gemini échouée", "update_id", updateID, "err", err)
		answer = "Je ne peux pas répondre pour le moment. Réessayez plus tard ou utilisez /support pour parler à l’équipe."
	}
	answer = truncateRunes(answer, 3500)
	return s.respond(ctx, conv, updateID, chatID, answer, nil)
}

func (s *Service) respond(ctx context.Context, conv *conversation, updateID, chatID int64, text string, markup *InlineKeyboardMarkup) error {
	if err := s.appendMessage(ctx, conv.ID, updateID, "assistant", text); err != nil {
		return err
	}
	if err := s.bot.SendMessage(ctx, chatID, text, markup); err != nil {
		return err
	}
	return nil
}

func (s *Service) handleCallback(ctx context.Context, update Update) error {
	query := update.CallbackQuery
	if query == nil || query.Message == nil {
		return nil
	}
	if err := s.bot.AnswerCallback(ctx, query.ID); err != nil {
		s.logger.Warn("accusé de réception Telegram impossible", "update_id", update.UpdateID, "err", err)
	}
	if query.Message.Chat.Type != "private" {
		return nil
	}
	customer, err := s.findLinkedCustomer(ctx, query.From.ID, query.Message.Chat.ID)
	if errors.Is(err, ErrAccountNotLinked) {
		return s.bot.SendMessage(ctx, query.Message.Chat.ID, "Liez d’abord votre compte client depuis le site IvoireMarché.")
	}
	if err != nil {
		return err
	}
	conv, err := s.loadConversation(ctx, customer.AccountID)
	if err != nil {
		return err
	}
	if err := s.appendMessage(ctx, conv.ID, update.UpdateID, "customer", "action:"+query.Data); err != nil {
		return err
	}
	switch {
	case strings.HasPrefix(query.Data, "product:"):
		productID, err := uuid.Parse(strings.TrimPrefix(query.Data, "product:"))
		if err != nil {
			return s.respond(ctx, conv, update.UpdateID, query.Message.Chat.ID, "Produit invalide.", nil)
		}
		return s.beginOrderByID(ctx, update.UpdateID, query.Message.Chat.ID, conv, productID, 1)
	case strings.HasPrefix(query.Data, "zone:"):
		zoneID, err := uuid.Parse(strings.TrimPrefix(query.Data, "zone:"))
		if err != nil {
			return s.respond(ctx, conv, update.UpdateID, query.Message.Chat.ID, "Zone invalide.", nil)
		}
		return s.selectDeliveryZone(ctx, update.UpdateID, query.Message.Chat.ID, conv, zoneID)
	case query.Data == "order:confirm":
		return s.confirmOrder(ctx, update.UpdateID, query.Message.Chat.ID, customer, conv)
	case query.Data == "order:cancel":
		if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); err != nil {
			return err
		}
		return s.respond(ctx, conv, update.UpdateID, query.Message.Chat.ID, "Commande annulée. Aucune commande n’a été créée.", nil)
	default:
		return s.respond(ctx, conv, update.UpdateID, query.Message.Chat.ID, "Action inconnue. Utilisez /help.", nil)
	}
}

func parseCommand(text string) (string, string) {
	fields := strings.Fields(text)
	if len(fields) == 0 || !strings.HasPrefix(fields[0], "/") {
		return "", ""
	}
	command := strings.ToLower(strings.SplitN(fields[0], "@", 2)[0])
	return command, strings.TrimSpace(strings.TrimPrefix(text, fields[0]))
}

func (s *Service) handleSupportGroupMessage(ctx context.Context, updateID int64, message *Message) error {
	if message.From == nil || message.From.IsBot || !containsID(s.cfg.TelegramSupportUserIDs, message.From.ID) {
		return nil
	}
	command, args := parseCommand(strings.TrimSpace(message.Text))
	fields := strings.Fields(args)
	if command == "/reply" && len(fields) >= 2 {
		userID, err := strconv.ParseInt(fields[0], 10, 64)
		if err != nil {
			return s.bot.SendMessage(ctx, message.Chat.ID, "Format attendu : /reply <telegram_user_id> <message>")
		}
		reply := strings.TrimSpace(strings.TrimPrefix(args, fields[0]))
		return s.sendSupportReply(ctx, updateID, userID, reply)
	}
	if command == "/resolve" && len(fields) == 1 {
		userID, err := strconv.ParseInt(fields[0], 10, 64)
		if err != nil {
			return s.bot.SendMessage(ctx, message.Chat.ID, "Format attendu : /resolve <telegram_user_id>")
		}
		return s.resolveSupport(ctx, updateID, message.Chat.ID, userID)
	}
	return nil
}

func containsID(ids []int64, target int64) bool {
	for _, id := range ids {
		if id == target {
			return true
		}
	}
	return false
}

func (s *Service) sendSupportReply(ctx context.Context, updateID, telegramUserID int64, text string) error {
	if text == "" || utf8.RuneCountInString(text) > 3500 {
		return errors.New("le message de support doit contenir entre 1 et 3500 caractères")
	}
	customer, err := s.findLinkedCustomerByUserID(ctx, telegramUserID)
	if err != nil {
		return err
	}
	conv, err := s.loadConversation(ctx, customer.AccountID)
	if err != nil {
		return err
	}
	if err := s.appendMessage(ctx, conv.ID, updateID, "support", text); err != nil {
		return err
	}
	if err := s.bot.SendMessage(ctx, customer.ChatID, "Support IvoireMarché :\n"+text); err != nil {
		return err
	}
	return s.bot.SendMessage(ctx, s.cfg.TelegramSupportChatID, "Réponse envoyée.")
}

func (s *Service) resolveSupport(ctx context.Context, updateID, supportChatID, telegramUserID int64) error {
	customer, err := s.findLinkedCustomerByUserID(ctx, telegramUserID)
	if err != nil {
		return err
	}
	conv, err := s.loadConversation(ctx, customer.AccountID)
	if err != nil {
		return err
	}
	if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, "assistant"); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE telegram_support_requests SET status = 'resolved', updated_at = NOW()
		WHERE conversation_id = $1 AND status = 'open'
	`, conv.ID); err != nil {
		return fmt.Errorf("clore les demandes de support Telegram: %w", err)
	}
	if err := s.respond(ctx, conv, updateID, customer.ChatID, "Votre demande de support est clôturée. L’assistant automatique est de nouveau actif.", nil); err != nil {
		return err
	}
	return s.bot.SendMessage(ctx, supportChatID, "Conversation clôturée.")
}

func (s *Service) findLinkedCustomerByUserID(ctx context.Context, userID int64) (*linkedCustomer, error) {
	var chatID int64
	err := s.pool.QueryRow(ctx, `
		SELECT telegram_chat_id FROM telegram_customer_links WHERE telegram_user_id = $1
	`, userID).Scan(&chatID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrAccountNotLinked
	}
	if err != nil {
		return nil, fmt.Errorf("rechercher la liaison Telegram: %w", err)
	}
	return s.findLinkedCustomer(ctx, userID, chatID)
}
