package telegram

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
	"github.com/jackc/pgx/v5"
)

func (s *Service) showProducts(ctx context.Context, updateID, chatID int64, conv *conversation, forOrder bool) error {
	items, err := s.listProducts(ctx, 10)
	if err != nil {
		return err
	}
	if forOrder {
		available := items[:0]
		for _, item := range items {
			if item.Stock > 0 {
				available = append(available, item)
			}
		}
		items = available
	}
	if len(items) == 0 {
		message := "Le catalogue est momentanément vide."
		if forOrder {
			message = "Aucun produit n’est actuellement disponible à la commande."
		}
		return s.respond(ctx, conv, updateID, chatID, message, nil)
	}

	var message strings.Builder
	if forOrder {
		message.WriteString("Choisissez un produit pour préparer votre commande :\n")
	} else {
		message.WriteString("Catalogue IvoireMarché :\n")
	}
	keyboard := make([][]InlineKeyboardButton, 0, len(items))
	for _, item := range items {
		fmt.Fprintf(&message, "• %s — %s — stock : %d\n", item.Name, formatXOF(item.PriceXOF), item.Stock)
		if forOrder {
			keyboard = append(keyboard, []InlineKeyboardButton{{
				Text:         truncateRunes(item.Name, 60),
				CallbackData: "product:" + item.ID.String(),
			}})
		}
	}
	var markup *InlineKeyboardMarkup
	if forOrder {
		markup = &InlineKeyboardMarkup{InlineKeyboard: keyboard}
	}
	return s.respond(ctx, conv, updateID, chatID, strings.TrimSpace(message.String()), markup)
}

func (s *Service) beginOrderBySlug(ctx context.Context, updateID, chatID int64, conv *conversation, args string) error {
	fields := strings.Fields(args)
	if len(fields) == 0 || len(fields) > 2 {
		return s.respond(ctx, conv, updateID, chatID, "Format attendu : /commander <slug-produit> [quantité]", nil)
	}
	quantity := 1
	if len(fields) == 2 {
		parsed, err := strconv.Atoi(fields[1])
		if err != nil || parsed < 1 || parsed > 50 {
			return s.respond(ctx, conv, updateID, chatID, "La quantité doit être comprise entre 1 et 50.", nil)
		}
		quantity = parsed
	}
	item, err := s.productBySlug(ctx, fields[0])
	if errors.Is(err, pgx.ErrNoRows) {
		return s.respond(ctx, conv, updateID, chatID, "Ce produit n’est pas disponible dans le catalogue.", nil)
	}
	if err != nil {
		return err
	}
	return s.beginOrderByID(ctx, updateID, chatID, conv, item.ID, quantity)
}

func (s *Service) beginOrderByID(ctx context.Context, updateID, chatID int64, conv *conversation, productID uuid.UUID, quantity int) error {
	item, err := s.getProduct(ctx, productID)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.respond(ctx, conv, updateID, chatID, "Ce produit n’est plus disponible.", nil)
	}
	if err != nil {
		return err
	}
	if quantity < 1 || quantity > 50 {
		return s.respond(ctx, conv, updateID, chatID, "La quantité doit être comprise entre 1 et 50.", nil)
	}
	if item.Stock < quantity {
		return s.respond(ctx, conv, updateID, chatID, fmt.Sprintf("Stock insuffisant : %d article(s) disponible(s).", item.Stock), nil)
	}
	zones, err := s.getDeliveryZones(ctx)
	if err != nil {
		return err
	}
	if len(zones) == 0 {
		return s.respond(ctx, conv, updateID, chatID, "Aucune zone de livraison n’est configurée pour le moment.", nil)
	}
	draft := orderDraft{
		ProductID:   item.ID,
		ProductSlug: item.Slug,
		ProductName: item.Name,
		Quantity:    quantity,
	}
	if err := s.saveConversation(ctx, conv, "await_zone", draft, conv.Mode); err != nil {
		return err
	}
	var message strings.Builder
	fmt.Fprintf(&message, "%s — %s × %d\nChoisissez votre zone de livraison :", item.Name, formatXOF(item.PriceXOF), quantity)
	keyboard := make([][]InlineKeyboardButton, 0, len(zones))
	for _, zone := range zones {
		label := zone.City
		if zone.Commune != "" {
			label += ", " + zone.Commune
		}
		keyboard = append(keyboard, []InlineKeyboardButton{{
			Text:         truncateRunes(fmt.Sprintf("%s · %s", label, formatXOF(zone.FeeXOF)), 64),
			CallbackData: "zone:" + zone.ID.String(),
		}})
	}
	return s.respond(ctx, conv, updateID, chatID, message.String(), &InlineKeyboardMarkup{InlineKeyboard: keyboard})
}

func (s *Service) selectDeliveryZone(ctx context.Context, updateID, chatID int64, conv *conversation, zoneID uuid.UUID) error {
	if conv.State != "await_zone" {
		return s.respond(ctx, conv, updateID, chatID, "Cette sélection de zone a expiré. Recommencez avec /commander.", nil)
	}
	draft, err := getOrderDraft(conv)
	if err != nil {
		return s.resetInvalidDraft(ctx, updateID, chatID, conv)
	}
	zones, err := s.getDeliveryZones(ctx)
	if err != nil {
		return err
	}
	for _, zone := range zones {
		if zone.ID != zoneID {
			continue
		}
		draft.ZoneID = zone.ID
		draft.ZoneLabel = zone.City
		if zone.Commune != "" {
			draft.ZoneLabel += ", " + zone.Commune
		}
		draft.DeliveryFee = zone.FeeXOF
		if err := s.saveConversation(ctx, conv, "await_address", draft, conv.Mode); err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, "Zone choisie : "+draft.ZoneLabel+".\nEnvoyez votre adresse de livraison (quartier, rue ou repère précis).", nil)
	}
	return s.respond(ctx, conv, updateID, chatID, "Cette zone n’est plus active. Choisissez une zone dans une nouvelle commande.", nil)
}

func (s *Service) handleAddress(ctx context.Context, updateID, chatID int64, conv *conversation, address string) error {
	address = strings.TrimSpace(address)
	if utf8.RuneCountInString(address) < 5 || utf8.RuneCountInString(address) > 250 {
		return s.respond(ctx, conv, updateID, chatID, "L’adresse doit contenir entre 5 et 250 caractères. Précisez le quartier et la rue.", nil)
	}
	draft, err := getOrderDraft(conv)
	if err != nil {
		return s.resetInvalidDraft(ctx, updateID, chatID, conv)
	}
	draft.Address = address
	if err := s.saveConversation(ctx, conv, "await_landmark", draft, conv.Mode); err != nil {
		return err
	}
	return s.respond(ctx, conv, updateID, chatID, "Indiquez un point de repère proche pour faciliter la livraison.", nil)
}

func (s *Service) handleLandmark(ctx context.Context, updateID, chatID int64, conv *conversation, landmark string) error {
	landmark = strings.TrimSpace(landmark)
	if utf8.RuneCountInString(landmark) < 2 || utf8.RuneCountInString(landmark) > 250 {
		return s.respond(ctx, conv, updateID, chatID, "Le point de repère doit contenir entre 2 et 250 caractères.", nil)
	}
	draft, err := getOrderDraft(conv)
	if err != nil {
		return s.resetInvalidDraft(ctx, updateID, chatID, conv)
	}
	draft.Landmark = landmark
	item, err := s.getProduct(ctx, draft.ProductID)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.resetInvalidDraft(ctx, updateID, chatID, conv)
	}
	if err != nil {
		return err
	}
	if item.Stock < draft.Quantity {
		if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); err != nil {
			return err
		}
		return s.respond(ctx, conv, updateID, chatID, "Le stock disponible a changé. Votre saisie a été arrêtée; aucune commande n’a été créée.", nil)
	}
	zones, err := s.getDeliveryZones(ctx)
	if err != nil {
		return err
	}
	zoneFound := false
	for _, zone := range zones {
		if zone.ID == draft.ZoneID {
			draft.ZoneLabel = zone.City
			if zone.Commune != "" {
				draft.ZoneLabel += ", " + zone.Commune
			}
			draft.DeliveryFee = zone.FeeXOF
			zoneFound = true
			break
		}
	}
	if !zoneFound {
		return s.resetInvalidDraft(ctx, updateID, chatID, conv)
	}
	if s.orders == nil {
		return errors.New("service de commandes indisponible")
	}
	quote, err := s.orders.QuoteOrder(ctx, draft.ZoneID, []orders.OrderItemInput{{
		ProductID: draft.ProductID,
		Quantity:  draft.Quantity,
	}})
	if errors.Is(err, orders.ErrInsufficientStock) {
		if saveErr := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); saveErr != nil {
			return saveErr
		}
		return s.respond(ctx, conv, updateID, chatID, "Le stock disponible a changé. Aucune commande n’a été créée; recommencez avec /commander.", nil)
	}
	if err != nil {
		return err
	}
	draft.DeliveryFee = quote.DeliveryFee
	draft.ExpectedTotalXOF = quote.TotalXOF
	draft.AttemptID = uuid.New()
	if err := s.saveConversation(ctx, conv, "await_confirmation", draft, conv.Mode); err != nil {
		return err
	}
	summary := fmt.Sprintf(
		"Vérifiez votre commande :\n%s × %d\nSous-total — %s\nLivraison (%s) — %s\nTotal — %s\nAdresse : %s\nRepère : %s\n\nConfirmez-vous cette commande ?",
		item.Name, draft.Quantity, formatXOF(quote.SubtotalXOF),
		draft.ZoneLabel, formatXOF(quote.DeliveryFee), formatXOF(quote.TotalXOF), draft.Address, draft.Landmark,
	)
	markup := &InlineKeyboardMarkup{InlineKeyboard: [][]InlineKeyboardButton{
		{{Text: "Confirmer la commande", CallbackData: "order:confirm"}},
		{{Text: "Annuler", CallbackData: "order:cancel"}},
	}}
	return s.respond(ctx, conv, updateID, chatID, summary, markup)
}

func (s *Service) confirmOrder(ctx context.Context, updateID, chatID int64, customer *linkedCustomer, conv *conversation) error {
	if conv.State != "await_confirmation" {
		return s.respond(ctx, conv, updateID, chatID, "Cette confirmation a expiré. Aucune commande n’a été créée.", nil)
	}
	draft, err := getOrderDraft(conv)
	if err != nil || draft.AttemptID == uuid.Nil || draft.ProductID == uuid.Nil || draft.ZoneID == uuid.Nil || draft.Quantity < 1 ||
		draft.Address == "" || draft.Landmark == "" {
		return s.resetInvalidDraft(ctx, updateID, chatID, conv)
	}
	if s.orders == nil {
		return errors.New("service de commandes indisponible")
	}
	input := orders.CreateOrderInput{
		CustomerName:            strings.TrimSpace(customer.FirstName + " " + customer.LastName),
		CustomerPhone:           customer.Phone,
		ZoneID:                  draft.ZoneID,
		Address:                 draft.Address,
		Landmark:                draft.Landmark,
		Notes:                   "Commande confirmée via Telegram",
		Items:                   []orders.OrderItemInput{{ProductID: draft.ProductID, Quantity: draft.Quantity}},
		ExpectedTotalXOF:        &draft.ExpectedTotalXOF,
		AuthenticatedCustomerID: &customer.CustomerID,
		AuthenticatedAccountID:  &customer.AccountID,
	}
	idempotencyKey := fmt.Sprintf("telegram:%s:%s", customer.AccountID, draft.AttemptID)
	created, err := s.orders.CreateOrder(ctx, idempotencyKey, input)
	if err != nil {
		s.logger.Error("création de commande Telegram échouée", "update_id", updateID, "account_id", customer.AccountID, "err", err)
		if errors.Is(err, orders.ErrQuoteChanged) {
			if saveErr := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); saveErr != nil {
				return errors.Join(err, saveErr)
			}
			return s.respond(ctx, conv, updateID, chatID, "Le prix ou les frais de livraison ont changé. Aucune commande n’a été créée; recommencez avec /commander pour vérifier le nouveau total.", nil)
		}
		if errors.Is(err, orders.ErrInsufficientStock) {
			if saveErr := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); saveErr != nil {
				return errors.Join(err, saveErr)
			}
			return s.respond(ctx, conv, updateID, chatID, "Le stock est insuffisant. Aucune commande n’a été créée.", nil)
		}
		return s.respond(ctx, conv, updateID, chatID, "La commande n’a pas pu être créée. Aucun paiement n’a été effectué. Vérifiez le stock ou contactez /support.", nil)
	}
	if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); err != nil {
		return err
	}
	message := fmt.Sprintf(
		"Commande créée : %s\nTotal : %s\nPaiement : à la livraison.\nVous pouvez suivre son évolution avec /suivre %s.",
		created.OrderNumber, formatXOF(created.TotalXOF), created.OrderNumber,
	)
	return s.respond(ctx, conv, updateID, chatID, message, nil)
}

func (s *Service) requestOrderCancellation(ctx context.Context, updateID, chatID int64, customer *linkedCustomer, conv *conversation, orderNumber string) error {
	orderNumber = strings.ToUpper(strings.TrimSpace(orderNumber))
	var orderID uuid.UUID
	var status string
	err := s.pool.QueryRow(ctx, `
		SELECT id, status FROM orders WHERE customer_id = $1 AND order_number = $2
	`, customer.CustomerID, orderNumber).Scan(&orderID, &status)
	if errors.Is(err, pgx.ErrNoRows) {
		return s.respond(ctx, conv, updateID, chatID, "Aucune commande ne correspond à ce numéro dans votre compte.", nil)
	}
	if err != nil {
		return err
	}
	request := fmt.Sprintf("Demande d’annulation de la commande %s (statut actuel : %s).", orderNumber, status)
	return s.openSupportRequest(ctx, updateID, chatID, customer, conv, request, &orderID)
}

func (s *Service) openSupportRequest(ctx context.Context, updateID, chatID int64, customer *linkedCustomer, conv *conversation, message string, orderID *uuid.UUID) error {
	message = strings.TrimSpace(message)
	if message == "" || utf8.RuneCountInString(message) > 3500 {
		return s.respond(ctx, conv, updateID, chatID, "Le message doit contenir entre 1 et 3500 caractères.", nil)
	}
	requestType := "human_support"
	if orderID != nil {
		requestType = "cancel_order"
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO telegram_support_requests (
			source_update_id, conversation_id, customer_account_id, order_id, request_type, message
		) VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (source_update_id) DO NOTHING
	`, updateID, conv.ID, customer.AccountID, orderID, requestType, message)
	if err != nil {
		return fmt.Errorf("enregistrer la demande de support Telegram: %w", err)
	}
	if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, "human"); err != nil {
		return err
	}
	var notificationID uuid.UUID
	err = s.pool.QueryRow(ctx, `
		UPDATE telegram_support_requests
		SET notification_claimed_at = NOW()
		WHERE source_update_id = $1 AND notified_at IS NULL
		  AND (notification_claimed_at IS NULL OR notification_claimed_at < NOW() - INTERVAL '30 seconds')
		RETURNING id
	`, updateID).Scan(&notificationID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("réserver la notification Telegram au support: %w", err)
	}
	if err == nil {
		notification := fmt.Sprintf(
			"Nouvelle demande Telegram\nClient Telegram ID : %d\nType : %s\nDemande : %s",
			customer.TelegramID, requestType, message,
		)
		if err := s.bot.SendMessage(ctx, s.cfg.TelegramSupportChatID, notification); err != nil {
			_, resetErr := s.pool.Exec(ctx, `
				UPDATE telegram_support_requests SET notification_claimed_at = NULL
				WHERE id = $1 AND notified_at IS NULL
			`, notificationID)
			if resetErr != nil {
				return errors.Join(err, fmt.Errorf("libérer la notification de support: %w", resetErr))
			}
			return err
		}
		if _, err := s.pool.Exec(ctx, `
			UPDATE telegram_support_requests SET notified_at = NOW(), notification_claimed_at = NULL
			WHERE id = $1
		`, notificationID); err != nil {
			return fmt.Errorf("confirmer la notification Telegram au support: %w", err)
		}
	} else {
		var notified, claimActive bool
		if err := s.pool.QueryRow(ctx, `
			SELECT notified_at IS NOT NULL,
			       notification_claimed_at IS NOT NULL
			       AND notification_claimed_at >= NOW() - INTERVAL '30 seconds'
			FROM telegram_support_requests WHERE source_update_id = $1
		`, updateID).Scan(&notified, &claimActive); err != nil {
			return fmt.Errorf("vérifier le statut de notification Telegram: %w", err)
		}
		if !notified && claimActive {
			return ErrUpdateInProgress
		}
		if !notified {
			return errors.New("notification Telegram au support non réservée")
		}
	}
	reply := "Votre demande a été transmise au support."
	if orderID != nil {
		reply = "Votre demande d’annulation a été transmise au support. La commande n’est pas encore annulée; l’équipe vous confirmera sa décision."
	}
	return s.respond(ctx, conv, updateID, chatID, reply, nil)
}

func (s *Service) forwardToSupport(ctx context.Context, updateID, chatID int64, customer *linkedCustomer, conv *conversation, text string) error {
	return s.openSupportRequest(ctx, updateID, chatID, customer, conv, text, nil)
}

func (s *Service) resetInvalidDraft(ctx context.Context, updateID, chatID int64, conv *conversation) error {
	if err := s.saveConversation(ctx, conv, "idle", map[string]any{}, conv.Mode); err != nil {
		return err
	}
	return s.respond(ctx, conv, updateID, chatID, "La saisie de commande a expiré ou est invalide. Recommencez avec /commander.", nil)
}

func getOrderDraft(conv *conversation) (orderDraft, error) {
	var draft orderDraft
	if len(conv.StateData) == 0 {
		return draft, errors.New("données de commande absentes")
	}
	if err := json.Unmarshal(conv.StateData, &draft); err != nil {
		return draft, fmt.Errorf("décoder le brouillon de commande: %w", err)
	}
	return draft, nil
}

func formatXOF(amount int64) string {
	raw := strconv.FormatInt(amount, 10)
	sign := ""
	if strings.HasPrefix(raw, "-") {
		sign = "-"
		raw = strings.TrimPrefix(raw, "-")
	}
	var result strings.Builder
	result.WriteString(sign)
	for i, r := range raw {
		if i > 0 && (len(raw)-i)%3 == 0 {
			result.WriteByte(' ')
		}
		result.WriteRune(r)
	}
	result.WriteString(" XOF")
	return result.String()
}

func orderStatusLabel(status string) string {
	switch status {
	case "pending_confirmation":
		return "en attente de confirmation"
	case "confirmed":
		return "confirmée"
	case "preparing":
		return "en préparation"
	case "ready_for_delivery":
		return "prête pour livraison"
	case "out_for_delivery":
		return "en cours de livraison"
	case "delivered":
		return "livrée"
	case "cancelled":
		return "annulée"
	case "refused":
		return "refusée"
	case "returned":
		return "retournée"
	default:
		return status
	}
}

func paymentStatusLabel(status string) string {
	switch status {
	case "unpaid":
		return "à payer à la livraison"
	case "paid":
		return "payée"
	case "refunded":
		return "remboursée"
	default:
		return status
	}
}

func truncateRunes(value string, limit int) string {
	if utf8.RuneCountInString(value) <= limit {
		return value
	}
	runes := []rune(value)
	return string(runes[:limit-1]) + "…"
}
