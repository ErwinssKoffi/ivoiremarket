package telegram

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/config"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
)

var (
	ErrAccountNotLinked       = errors.New("compte Telegram non lié à un compte client")
	ErrInvalidLinkCode        = errors.New("code de liaison invalide ou expiré")
	ErrTelegramIdentityLinked = errors.New("identité Telegram déjà liée à un autre compte client")
)

type Service struct {
	pool   *pgxpool.Pool
	cfg    config.Config
	orders *orders.Service
	bot    *BotAPI
	logger *slog.Logger
}

type linkedCustomer struct {
	AccountID  uuid.UUID
	CustomerID uuid.UUID
	FirstName  string
	LastName   string
	Phone      string
	TelegramID int64
	ChatID     int64
	Username   string
}

type conversation struct {
	ID                uuid.UUID
	CustomerAccountID uuid.UUID
	Mode              string
	State             string
	StateData         json.RawMessage
}

type orderDraft struct {
	AttemptID        uuid.UUID `json:"attempt_id"`
	ProductID        uuid.UUID `json:"product_id"`
	ProductSlug      string    `json:"product_slug"`
	ProductName      string    `json:"product_name"`
	Quantity         int       `json:"quantity"`
	ZoneID           uuid.UUID `json:"zone_id"`
	ZoneLabel        string    `json:"zone_label"`
	DeliveryFee      int64     `json:"delivery_fee_xof"`
	ExpectedTotalXOF int64     `json:"expected_total_xof"`
	Address          string    `json:"address"`
	Landmark         string    `json:"landmark"`
}

type product struct {
	ID       uuid.UUID
	Slug     string
	Name     string
	PriceXOF int64
	Stock    int
}

type deliveryZone struct {
	ID        uuid.UUID
	City      string
	Commune   string
	FeeXOF    int64
	Estimated string
}

func NewService(pool *pgxpool.Pool, cfg config.Config, orderService *orders.Service, logger *slog.Logger) *Service {
	if logger == nil {
		logger = slog.Default()
	}
	return &Service{
		pool:   pool,
		cfg:    cfg,
		orders: orderService,
		bot:    NewBotAPI(cfg.TelegramBotToken),
		logger: logger,
	}
}

func (s *Service) CreateLinkURL(ctx context.Context, customerAccountID uuid.UUID) (string, error) {
	if s.pool == nil {
		return "", errors.New("base de données indisponible")
	}
	if s.cfg.TelegramBotUsername == "" || s.cfg.TelegramBotToken == "" {
		return "", errors.New("bot Telegram non configuré")
	}
	rawCode := make([]byte, 32)
	if _, err := rand.Read(rawCode); err != nil {
		return "", fmt.Errorf("générer le code de liaison Telegram: %w", err)
	}
	code := base64.RawURLEncoding.EncodeToString(rawCode)
	digest := sha256.Sum256([]byte(code))

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return "", fmt.Errorf("ouvrir la transaction de liaison Telegram: %w", err)
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		DELETE FROM telegram_link_codes
		WHERE customer_account_id = $1 AND consumed_at IS NULL
	`, customerAccountID)
	if err != nil {
		return "", fmt.Errorf("invalider les anciens codes Telegram: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO telegram_link_codes (token_hash, customer_account_id, expires_at)
		VALUES ($1, $2, NOW() + INTERVAL '10 minutes')
	`, digest[:], customerAccountID)
	if err != nil {
		return "", fmt.Errorf("enregistrer le code de liaison Telegram: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", fmt.Errorf("valider le code de liaison Telegram: %w", err)
	}

	return "https://t.me/" + url.PathEscape(s.cfg.TelegramBotUsername) + "?start=" + url.QueryEscape(code), nil
}

func (s *Service) consumeLinkCode(
	ctx context.Context,
	code string,
	userID int64,
	chatID int64,
	username string,
) (*linkedCustomer, error) {
	rawCode, err := base64.RawURLEncoding.DecodeString(code)
	if err != nil || len(rawCode) != 32 || userID == 0 || chatID == 0 {
		return nil, ErrInvalidLinkCode
	}
	digest := sha256.Sum256([]byte(code))
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return nil, fmt.Errorf("ouvrir la transaction de liaison Telegram: %w", err)
	}
	defer tx.Rollback(ctx)

	var accountID uuid.UUID
	err = tx.QueryRow(ctx, `
		SELECT customer_account_id
		FROM telegram_link_codes
		WHERE token_hash = $1 AND consumed_at IS NULL AND expires_at > NOW()
		FOR UPDATE
	`, digest[:]).Scan(&accountID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrInvalidLinkCode
	}
	if err != nil {
		return nil, fmt.Errorf("vérifier le code de liaison Telegram: %w", err)
	}
	var active bool
	if err := tx.QueryRow(ctx, `SELECT is_active FROM customer_accounts WHERE id = $1`, accountID).Scan(&active); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrInvalidLinkCode
		}
		return nil, fmt.Errorf("vérifier le compte client lié: %w", err)
	}
	if !active {
		return nil, ErrInvalidLinkCode
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO telegram_customer_links (
			customer_account_id, telegram_user_id, telegram_chat_id, telegram_username, linked_at, updated_at
		) VALUES ($1, $2, $3, $4, NOW(), NOW())
		ON CONFLICT (customer_account_id) DO UPDATE SET
			telegram_user_id = EXCLUDED.telegram_user_id,
			telegram_chat_id = EXCLUDED.telegram_chat_id,
			telegram_username = EXCLUDED.telegram_username,
			linked_at = NOW(),
			updated_at = NOW()
	`, accountID, userID, chatID, strings.TrimSpace(username))
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			return nil, ErrTelegramIdentityLinked
		}
		return nil, fmt.Errorf("lier le compte Telegram: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE telegram_link_codes SET consumed_at = NOW()
		WHERE token_hash = $1 AND consumed_at IS NULL
	`, digest[:]); err != nil {
		return nil, fmt.Errorf("consommer le code de liaison Telegram: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("valider la liaison Telegram: %w", err)
	}
	return s.findLinkedCustomer(ctx, userID, chatID)
}

func (s *Service) findLinkedCustomer(ctx context.Context, userID, chatID int64) (*linkedCustomer, error) {
	var customer linkedCustomer
	err := s.pool.QueryRow(ctx, `
		SELECT ca.id, ca.customer_id, ca.first_name, ca.last_name, ca.phone_normalized,
		       l.telegram_user_id, l.telegram_chat_id, l.telegram_username
		FROM telegram_customer_links l
		JOIN customer_accounts ca ON ca.id = l.customer_account_id
		WHERE l.telegram_user_id = $1 AND l.telegram_chat_id = $2 AND ca.is_active = TRUE
	`, userID, chatID).Scan(
		&customer.AccountID, &customer.CustomerID, &customer.FirstName, &customer.LastName,
		&customer.Phone, &customer.TelegramID, &customer.ChatID, &customer.Username,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrAccountNotLinked
	}
	if err != nil {
		return nil, fmt.Errorf("rechercher le compte client Telegram: %w", err)
	}
	return &customer, nil
}

func (s *Service) loadConversation(ctx context.Context, accountID uuid.UUID) (*conversation, error) {
	var conv conversation
	err := s.pool.QueryRow(ctx, `
		INSERT INTO telegram_conversations (customer_account_id)
		VALUES ($1)
		ON CONFLICT (customer_account_id) DO UPDATE
		  SET last_activity_at = NOW(), updated_at = NOW()
		RETURNING id, customer_account_id, mode, state, state_data
	`, accountID).Scan(&conv.ID, &conv.CustomerAccountID, &conv.Mode, &conv.State, &conv.StateData)
	if err != nil {
		return nil, fmt.Errorf("charger la conversation Telegram: %w", err)
	}
	return &conv, nil
}

func (s *Service) saveConversation(ctx context.Context, conv *conversation, state string, stateData any, mode string) error {
	encoded, err := json.Marshal(stateData)
	if err != nil {
		return fmt.Errorf("encoder l'état de conversation Telegram: %w", err)
	}
	_, err = s.pool.Exec(ctx, `
		UPDATE telegram_conversations
		SET state = $2, state_data = $3, mode = $4, last_activity_at = NOW(), updated_at = NOW()
		WHERE id = $1
	`, conv.ID, state, encoded, mode)
	if err != nil {
		return fmt.Errorf("enregistrer l'état de conversation Telegram: %w", err)
	}
	conv.State = state
	conv.StateData = encoded
	conv.Mode = mode
	return nil
}

func (s *Service) appendMessage(ctx context.Context, convID uuid.UUID, updateID int64, role, content string) error {
	_, err := s.pool.Exec(ctx, `
		INSERT INTO telegram_messages (conversation_id, source_update_id, role, content)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (conversation_id, source_update_id, role) DO NOTHING
	`, convID, updateID, role, content)
	if err != nil {
		return fmt.Errorf("enregistrer le message Telegram: %w", err)
	}
	return nil
}

func (s *Service) conversationHistory(ctx context.Context, convID uuid.UUID, limit int) ([]conversationMessage, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT role, content FROM (
			SELECT role, content, created_at
			FROM telegram_messages
			WHERE conversation_id = $1
			ORDER BY created_at DESC
			LIMIT $2
		) recent
		ORDER BY created_at ASC
	`, convID, limit)
	if err != nil {
		return nil, fmt.Errorf("charger l'historique Telegram: %w", err)
	}
	defer rows.Close()
	history := make([]conversationMessage, 0, limit)
	for rows.Next() {
		var message conversationMessage
		if err := rows.Scan(&message.Role, &message.Content); err != nil {
			return nil, fmt.Errorf("lire l'historique Telegram: %w", err)
		}
		history = append(history, message)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("parcourir l'historique Telegram: %w", err)
	}
	return history, nil
}

func (s *Service) listProducts(ctx context.Context, limit int) ([]product, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT p.id, p.slug, p.name,
		       CASE
		         WHEN promo.discount_type = 'percent'
		          AND (p.sale_price_xof * (100 - promo.discount_value) / 100) > 0
		           THEN p.sale_price_xof * (100 - promo.discount_value) / 100
		         WHEN promo.discount_type = 'fixed_xof'
		          AND p.sale_price_xof - promo.discount_value > 0
		           THEN p.sale_price_xof - promo.discount_value
		         ELSE p.sale_price_xof
		       END,
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)
		FROM products p
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		LEFT JOIN LATERAL (
			SELECT discount_type, discount_value FROM promotions
			WHERE product_id = p.id AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			ORDER BY created_at DESC LIMIT 1
		) promo ON TRUE
		WHERE p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
		ORDER BY p.is_featured DESC, p.created_at DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, fmt.Errorf("charger le catalogue pour Telegram: %w", err)
	}
	defer rows.Close()
	products := make([]product, 0, limit)
	for rows.Next() {
		var item product
		if err := rows.Scan(&item.ID, &item.Slug, &item.Name, &item.PriceXOF, &item.Stock); err != nil {
			return nil, fmt.Errorf("lire le catalogue pour Telegram: %w", err)
		}
		products = append(products, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("parcourir le catalogue pour Telegram: %w", err)
	}
	return products, nil
}

func (s *Service) getProduct(ctx context.Context, productID uuid.UUID) (*product, error) {
	var item product
	err := s.pool.QueryRow(ctx, `
		SELECT p.id, p.slug, p.name,
		       CASE
		         WHEN promo.discount_type = 'percent'
		          AND (p.sale_price_xof * (100 - promo.discount_value) / 100) > 0
		           THEN p.sale_price_xof * (100 - promo.discount_value) / 100
		         WHEN promo.discount_type = 'fixed_xof'
		          AND p.sale_price_xof - promo.discount_value > 0
		           THEN p.sale_price_xof - promo.discount_value
		         ELSE p.sale_price_xof
		       END,
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)
		FROM products p
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		LEFT JOIN LATERAL (
			SELECT discount_type, discount_value FROM promotions
			WHERE product_id = p.id AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			ORDER BY created_at DESC LIMIT 1
		) promo ON TRUE
		WHERE p.id = $1 AND p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
	`, productID).Scan(&item.ID, &item.Slug, &item.Name, &item.PriceXOF, &item.Stock)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, pgx.ErrNoRows
	}
	if err != nil {
		return nil, fmt.Errorf("charger le produit Telegram: %w", err)
	}
	return &item, nil
}

func (s *Service) getDeliveryZones(ctx context.Context) ([]deliveryZone, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, city, commune, delivery_fee_xof, estimated_delivery
		FROM delivery_zones WHERE is_active = TRUE
		ORDER BY city, commune
	`)
	if err != nil {
		return nil, fmt.Errorf("charger les zones de livraison Telegram: %w", err)
	}
	defer rows.Close()
	zones := make([]deliveryZone, 0)
	for rows.Next() {
		var zone deliveryZone
		if err := rows.Scan(&zone.ID, &zone.City, &zone.Commune, &zone.FeeXOF, &zone.Estimated); err != nil {
			return nil, fmt.Errorf("lire les zones de livraison Telegram: %w", err)
		}
		zones = append(zones, zone)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("parcourir les zones de livraison Telegram: %w", err)
	}
	return zones, nil
}

func (s *Service) catalogContext(ctx context.Context) (string, error) {
	products, err := s.listProducts(ctx, 10)
	if err != nil {
		return "", err
	}
	zones, err := s.getDeliveryZones(ctx)
	if err != nil {
		return "", err
	}
	var result strings.Builder
	result.WriteString("Produits publiés et stocks disponibles :\n")
	for _, item := range products {
		fmt.Fprintf(&result, "- %s, %s, %d XOF, stock %d\n", item.Name, item.Slug, item.PriceXOF, item.Stock)
	}
	result.WriteString("Zones et frais de livraison :\n")
	for _, zone := range zones {
		label := zone.City
		if zone.Commune != "" {
			label += ", " + zone.Commune
		}
		fmt.Fprintf(&result, "- %s : %d XOF; délai estimé : %s\n", label, zone.FeeXOF, zone.Estimated)
	}
	return result.String(), nil
}

func (s *Service) accountOrders(ctx context.Context, customerID uuid.UUID, orderNumber string) (string, error) {
	if orderNumber != "" {
		var number, status, paymentStatus string
		var total int64
		err := s.pool.QueryRow(ctx, `
			SELECT order_number, status, payment_status, total_xof
			FROM orders WHERE customer_id = $1 AND order_number = $2
		`, customerID, strings.ToUpper(strings.TrimSpace(orderNumber))).Scan(&number, &status, &paymentStatus, &total)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", pgx.ErrNoRows
		}
		if err != nil {
			return "", fmt.Errorf("charger le suivi de commande Telegram: %w", err)
		}
		return fmt.Sprintf("Commande %s\nStatut : %s\nPaiement : %s\nTotal : %s", number, orderStatusLabel(status), paymentStatusLabel(paymentStatus), formatXOF(total)), nil
	}

	rows, err := s.pool.Query(ctx, `
		SELECT order_number, status, payment_status, total_xof, created_at
		FROM orders WHERE customer_id = $1
		ORDER BY created_at DESC LIMIT 5
	`, customerID)
	if err != nil {
		return "", fmt.Errorf("charger les commandes Telegram: %w", err)
	}
	defer rows.Close()
	var result strings.Builder
	result.WriteString("Vos commandes récentes :\n")
	count := 0
	for rows.Next() {
		var number, status, paymentStatus string
		var total int64
		var createdAt time.Time
		if err := rows.Scan(&number, &status, &paymentStatus, &total, &createdAt); err != nil {
			return "", fmt.Errorf("lire une commande Telegram: %w", err)
		}
		fmt.Fprintf(&result, "- %s · %s · %s · %s · %s\n",
			number, orderStatusLabel(status), paymentStatusLabel(paymentStatus), formatXOF(total), createdAt.Format("02/01/2006"))
		count++
	}
	if err := rows.Err(); err != nil {
		return "", fmt.Errorf("parcourir les commandes Telegram: %w", err)
	}
	if count == 0 {
		return "Vous n'avez pas encore de commande.", nil
	}
	return result.String(), nil
}

func (s *Service) productBySlug(ctx context.Context, slug string) (*product, error) {
	var item product
	err := s.pool.QueryRow(ctx, `
		SELECT p.id, p.slug, p.name,
		       CASE
		         WHEN promo.discount_type = 'percent'
		          AND (p.sale_price_xof * (100 - promo.discount_value) / 100) > 0
		           THEN p.sale_price_xof * (100 - promo.discount_value) / 100
		         WHEN promo.discount_type = 'fixed_xof'
		          AND p.sale_price_xof - promo.discount_value > 0
		           THEN p.sale_price_xof - promo.discount_value
		         ELSE p.sale_price_xof
		       END,
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0)
		FROM products p
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		LEFT JOIN LATERAL (
			SELECT discount_type, discount_value FROM promotions
			WHERE product_id = p.id AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			ORDER BY created_at DESC LIMIT 1
		) promo ON TRUE
		WHERE p.slug = $1 AND p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
	`, strings.TrimSpace(slug)).Scan(&item.ID, &item.Slug, &item.Name, &item.PriceXOF, &item.Stock)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, pgx.ErrNoRows
	}
	if err != nil {
		return nil, fmt.Errorf("rechercher le produit Telegram: %w", err)
	}
	return &item, nil
}
