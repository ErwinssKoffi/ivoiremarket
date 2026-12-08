package orders

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrInsufficientStock = errors.New("stock disponible insuffisant")
var ErrInvalidTransition = errors.New("transition de statut non autorisée")
var ErrIdempotencyConflict = errors.New("conflit de clé d'idempotence")
var ErrOrderNotFound = errors.New("commande introuvable")
var ErrQuoteChanged = errors.New("le prix ou les frais ont changé depuis le devis")

var AllowedTransitions = map[string][]string{
	"pending_confirmation": {"confirmed", "cancelled"},
	"confirmed":            {"preparing", "cancelled"},
	"preparing":            {"ready_for_delivery", "cancelled"},
	"ready_for_delivery":   {"out_for_delivery", "cancelled"},
	"out_for_delivery":     {"delivered", "refused"},
	"delivered":            {"returned"},
}

func CanTransition(from, to string) bool {
	allowed, ok := AllowedTransitions[from]
	if !ok {
		return false
	}
	for _, s := range allowed {
		if s == to {
			return true
		}
	}
	return false
}

// NormalizePhone normalise les numéros ivoiriens (+225 / 00225 / 10 chiffres).
func NormalizePhone(phone string) string {
	var b strings.Builder
	for _, r := range phone {
		if unicode.IsDigit(r) || r == '+' {
			b.WriteRune(r)
		}
	}
	digits := b.String()
	if strings.HasPrefix(digits, "00225") {
		return "+225" + digits[5:]
	}
	if strings.HasPrefix(digits, "225") && len(digits) >= 11 {
		return "+" + digits
	}
	if len(digits) == 10 && !strings.HasPrefix(digits, "+") {
		return "+225" + digits
	}
	return digits
}

// IsValidCIPhone vérifie un numéro ivoirien à 10 chiffres (préfixes 01, 05, 07, 21, 25, 27).
func IsValidCIPhone(phone string) bool {
	norm := NormalizePhone(phone)
	if len(norm) != 14 || !strings.HasPrefix(norm, "+225") {
		return false
	}
	local := norm[4:]
	for _, r := range local {
		if !unicode.IsDigit(r) {
			return false
		}
	}
	switch local[:2] {
	case "01", "05", "07", "21", "25", "27":
		return true
	default:
		return false
	}
}

type OrderItemInput struct {
	ProductID uuid.UUID  `json:"product_id"`
	VariantID *uuid.UUID `json:"variant_id,omitempty"`
	Quantity  int        `json:"quantity"`
}

type CreateOrderInput struct {
	FirstName               string           `json:"first_name"`
	LastName                string           `json:"last_name"`
	CustomerName            string           `json:"customer_name"`
	CustomerPhone           string           `json:"customer_phone"`
	ZoneID                  uuid.UUID        `json:"delivery_zone_id"`
	Address                 string           `json:"delivery_address"`
	Landmark                string           `json:"delivery_landmark"`
	Notes                   string           `json:"delivery_notes"`
	Items                   []OrderItemInput `json:"items"`
	ExpectedTotalXOF        *int64           `json:"-"`
	AuthenticatedCustomerID *uuid.UUID       `json:"-"`
	AuthenticatedAccountID  *uuid.UUID       `json:"-"`
}

func (in CreateOrderInput) ResolvedCustomerName() string {
	if n := strings.TrimSpace(in.CustomerName); n != "" {
		return n
	}
	return strings.TrimSpace(strings.TrimSpace(in.FirstName) + " " + strings.TrimSpace(in.LastName))
}

type OrderResult struct {
	ID            uuid.UUID `json:"id"`
	OrderNumber   string    `json:"order_number"`
	SubtotalXOF   int64     `json:"subtotal_xof"`
	DiscountXOF   int64     `json:"discount_xof"`
	DeliveryFee   int64     `json:"delivery_fee_xof"`
	TotalXOF      int64     `json:"total_xof"`
	Status        string    `json:"status"`
	PaymentMethod string    `json:"payment_method"`
	PaymentStatus string    `json:"payment_status"`
}

type OrderQuote struct {
	SubtotalXOF int64
	DeliveryFee int64
	TotalXOF    int64
}

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func RequestHash(input CreateOrderInput) (string, error) {
	raw, err := json.Marshal(input)
	if err != nil {
		return "", err
	}
	h := sha256.New()
	if input.AuthenticatedAccountID != nil {
		_, _ = h.Write([]byte(input.AuthenticatedAccountID.String()))
		_, _ = h.Write([]byte{':'})
	}
	_, _ = h.Write(raw)
	if input.ExpectedTotalXOF != nil {
		_, _ = h.Write([]byte(":expected-total:"))
		_, _ = h.Write([]byte(strconv.FormatInt(*input.ExpectedTotalXOF, 10)))
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (s *Service) QuoteOrder(ctx context.Context, zoneID uuid.UUID, items []OrderItemInput) (*OrderQuote, error) {
	if len(items) == 0 {
		return nil, errors.New("au moins un article est requis")
	}
	var quote OrderQuote
	err := s.pool.QueryRow(ctx, `
		SELECT delivery_fee_xof FROM delivery_zones WHERE id = $1 AND is_active = TRUE
	`, zoneID).Scan(&quote.DeliveryFee)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errors.New("zone de livraison invalide")
	}
	if err != nil {
		return nil, fmt.Errorf("charger les frais de livraison du devis: %w", err)
	}
	for _, item := range items {
		if item.Quantity <= 0 || item.Quantity > 50 {
			return nil, errors.New("quantité invalide (1 à 50)")
		}
		var basePrice int64
		var available int
		err := s.pool.QueryRow(ctx, `
			SELECT p.sale_price_xof, (i.quantity_on_hand - i.quantity_reserved)
			FROM products p
			JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
			WHERE p.id = $1 AND p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
		`, item.ProductID).Scan(&basePrice, &available)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, errors.New("produit indisponible")
		}
		if err != nil {
			return nil, fmt.Errorf("charger le produit du devis: %w", err)
		}
		if available < item.Quantity {
			return nil, ErrInsufficientStock
		}
		var promoType string
		var promoValue int64
		err = s.pool.QueryRow(ctx, `
			SELECT discount_type, discount_value FROM promotions
			WHERE product_id = $1 AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			ORDER BY created_at DESC LIMIT 1
		`, item.ProductID).Scan(&promoType, &promoValue)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("charger la promotion du devis: %w", err)
		}
		unitPrice := basePrice
		if err == nil {
			unitPrice = applyPromotion(basePrice, promoType, promoValue)
		}
		quote.SubtotalXOF += unitPrice * int64(item.Quantity)
	}
	quote.TotalXOF = quote.SubtotalXOF + quote.DeliveryFee
	return &quote, nil
}

func applyPromotion(basePrice int64, promoType string, promoValue int64) int64 {
	switch promoType {
	case "percent":
		discounted := (basePrice * (100 - promoValue)) / 100
		if discounted > 0 {
			return discounted
		}
	case "fixed_xof":
		if basePrice-promoValue > 0 {
			return basePrice - promoValue
		}
	}
	return basePrice
}

// CreateOrder crée une commande paiement à la livraison de manière atomique et idempotente.
// Les prix, promotions, variantes et frais de livraison sont recalculés côté serveur uniquement.
func (s *Service) CreateOrder(ctx context.Context, idempotencyKey string, input CreateOrderInput) (*OrderResult, error) {
	if len(input.Items) == 0 {
		return nil, errors.New("au moins un article est requis")
	}
	fullName := input.ResolvedCustomerName()
	if len(fullName) < 2 {
		return nil, errors.New("nom du client requis")
	}
	phoneNorm := NormalizePhone(input.CustomerPhone)
	if len(phoneNorm) < 8 {
		return nil, errors.New("numéro de téléphone invalide")
	}
	if strings.TrimSpace(input.Address) == "" || strings.TrimSpace(input.Landmark) == "" {
		return nil, errors.New("adresse et point de repère requis")
	}

	reqHash, err := RequestHash(input)
	if err != nil {
		return nil, err
	}

	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if idempotencyKey != "" {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, idempotencyKey); err != nil {
			return nil, fmt.Errorf("verrouiller la clé d'idempotence: %w", err)
		}
		var existingHash, orderRef string
		err := tx.QueryRow(ctx,
			`SELECT request_hash, response_reference FROM idempotency_keys WHERE key = $1 AND expires_at > NOW()`,
			idempotencyKey,
		).Scan(&existingHash, &orderRef)
		if err == nil {
			if existingHash != reqHash {
				return nil, ErrIdempotencyConflict
			}
			var existing OrderResult
			err = tx.QueryRow(ctx,
				`SELECT id, order_number, subtotal_xof, discount_xof, delivery_fee_xof, total_xof, status, payment_method, payment_status
				 FROM orders WHERE order_number = $1`, orderRef,
			).Scan(&existing.ID, &existing.OrderNumber, &existing.SubtotalXOF, &existing.DiscountXOF, &existing.DeliveryFee, &existing.TotalXOF, &existing.Status, &existing.PaymentMethod, &existing.PaymentStatus)
			if err == nil {
				return &existing, nil
			}
		}
	}

	var city, commune, neighborhood string
	var deliveryFee int64
	err = tx.QueryRow(ctx,
		`SELECT city, commune, neighborhood, delivery_fee_xof FROM delivery_zones WHERE id = $1 AND is_active = TRUE`,
		input.ZoneID,
	).Scan(&city, &commune, &neighborhood, &deliveryFee)
	if err != nil {
		return nil, errors.New("zone de livraison invalide")
	}

	var customerID uuid.UUID
	if input.AuthenticatedCustomerID != nil {
		customerID = *input.AuthenticatedCustomerID
		_, err = tx.Exec(ctx,
			`UPDATE customers SET city = $1, neighborhood = $2, updated_at = NOW() WHERE id = $3`,
			city, neighborhood, customerID,
		)
		if err != nil {
			return nil, err
		}
		if input.AuthenticatedAccountID != nil {
			_, _ = tx.Exec(ctx,
				`UPDATE customer_accounts
				 SET default_zone_id = COALESCE(default_zone_id, $1),
				     default_address = CASE WHEN default_address = '' THEN $2 ELSE default_address END,
				     default_landmark = CASE WHEN default_landmark = '' THEN $3 ELSE default_landmark END,
				     updated_at = NOW()
				 WHERE id = $4`,
				input.ZoneID, strings.TrimSpace(input.Address), strings.TrimSpace(input.Landmark), *input.AuthenticatedAccountID,
			)
		}
	} else {
		err = tx.QueryRow(ctx,
			`INSERT INTO customers (full_name, phone_normalized, city, neighborhood)
			 VALUES ($1, $2, $3, $4)
			 ON CONFLICT (phone_normalized) DO UPDATE SET full_name = EXCLUDED.full_name, city = EXCLUDED.city, neighborhood = EXCLUDED.neighborhood, updated_at = NOW()
			 RETURNING id`,
			fullName, phoneNorm, city, neighborhood,
		).Scan(&customerID)
		if err != nil {
			return nil, err
		}
	}

	var subtotal, totalDiscount int64
	type lineItem struct {
		productID uuid.UUID
		variantID *uuid.UUID
		name      string
		sku       string
		price     int64
		cost      int64
		qty       int
		total     int64
	}
	var lines []lineItem

	for _, item := range input.Items {
		if item.Quantity <= 0 || item.Quantity > 50 {
			return nil, errors.New("quantité invalide (1 à 50)")
		}
		var name, sku string
		var basePrice, landedCost int64
		var available int
		err := tx.QueryRow(ctx,
			`SELECT p.name, p.sku, p.sale_price_xof, p.landed_cost_xof,
			        (i.quantity_on_hand - i.quantity_reserved) AS available
			 FROM products p
			 JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
			 WHERE p.id = $1 AND p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
			 FOR UPDATE OF i`,
			item.ProductID,
		).Scan(&name, &sku, &basePrice, &landedCost, &available)
		if err != nil {
			return nil, errors.New("produit indisponible")
		}
		if available < item.Quantity {
			return nil, ErrInsufficientStock
		}

		if item.VariantID != nil {
			var vName, vSku string
			var vPrice *int64
			err := tx.QueryRow(ctx,
				`SELECT name, sku, sale_price_xof FROM product_variants WHERE id = $1 AND product_id = $2 AND is_active = TRUE`,
				*item.VariantID, item.ProductID,
			).Scan(&vName, &vSku, &vPrice)
			if err != nil {
				return nil, errors.New("variante introuvable")
			}
			name = name + " (" + vName + ")"
			sku = vSku
			if vPrice != nil && *vPrice > 0 {
				basePrice = *vPrice
			}
		}

		// Appliquer une promotion active côté serveur uniquement
		unitPrice := basePrice
		var promoType string
		var promoVal int64
		promoErr := tx.QueryRow(ctx,
			`SELECT discount_type, discount_value FROM promotions
			 WHERE product_id = $1 AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			 ORDER BY created_at DESC LIMIT 1`,
			item.ProductID,
		).Scan(&promoType, &promoVal)
		if promoErr != nil && !errors.Is(promoErr, pgx.ErrNoRows) {
			return nil, fmt.Errorf("charger la promotion du produit: %w", promoErr)
		}
		if promoErr == nil {
			unitPrice = applyPromotion(basePrice, promoType, promoVal)
		}

		totalDiscount += (basePrice - unitPrice) * int64(item.Quantity)
		lineTotal := unitPrice * int64(item.Quantity)
		subtotal += lineTotal
		lines = append(lines, lineItem{
			productID: item.ProductID,
			variantID: item.VariantID,
			name:      name,
			sku:       sku,
			price:     unitPrice,
			cost:      landedCost,
			qty:       item.Quantity,
			total:     lineTotal,
		})
	}

	total := subtotal + deliveryFee
	if input.ExpectedTotalXOF != nil && total != *input.ExpectedTotalXOF {
		return nil, ErrQuoteChanged
	}
	orderID := uuid.New()
	orderNum := fmt.Sprintf("IVM-%s-%s", time.Now().Format("20060102"), strings.ToUpper(uuid.NewString()[:6]))

	_, err = tx.Exec(ctx,
		`INSERT INTO orders (
			id, order_number, customer_id, customer_name, customer_phone,
			delivery_zone_id, delivery_city, delivery_commune, delivery_neighborhood,
			delivery_address, delivery_landmark, delivery_notes,
			subtotal_xof, discount_xof, delivery_fee_xof, total_xof,
			currency, status, payment_method, payment_status, reservation_status
		) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'XOF','pending_confirmation','cash_on_delivery','unpaid','unreserved')`,
		orderID, orderNum, customerID, fullName, phoneNorm,
		input.ZoneID, city, commune, neighborhood,
		input.Address, input.Landmark, input.Notes,
		subtotal, totalDiscount, deliveryFee, total,
	)
	if err != nil {
		return nil, err
	}

	for _, l := range lines {
		_, err = tx.Exec(ctx,
			`INSERT INTO order_items (order_id, product_id, variant_id, product_name_snapshot, product_sku_snapshot, unit_price_xof, unit_cost_snapshot_xof, quantity, total_xof)
			 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
			orderID, l.productID, l.variantID, l.name, l.sku, l.price, l.cost, l.qty, l.total,
		)
		if err != nil {
			return nil, err
		}
	}

	_, err = tx.Exec(ctx,
		`INSERT INTO payments (order_id, method, amount_xof, status) VALUES ($1, 'cash_on_delivery', $2, 'unpaid')`,
		orderID, total,
	)
	if err != nil {
		return nil, err
	}

	_, err = tx.Exec(ctx,
		`INSERT INTO order_status_history (order_id, previous_status, new_status, reason) VALUES ($1, NULL, 'pending_confirmation', 'Commande créée côté boutique')`,
		orderID,
	)
	if err != nil {
		return nil, err
	}

	if idempotencyKey != "" {
		_, err = tx.Exec(ctx,
			`INSERT INTO idempotency_keys (key, request_hash, response_reference, expires_at)
			 VALUES ($1, $2, $3, NOW() + INTERVAL '24 hours')`,
			idempotencyKey, reqHash, orderNum,
		)
		if err != nil {
			return nil, err
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &OrderResult{
		ID:            orderID,
		OrderNumber:   orderNum,
		SubtotalXOF:   subtotal,
		DiscountXOF:   totalDiscount,
		DeliveryFee:   deliveryFee,
		TotalXOF:      total,
		Status:        "pending_confirmation",
		PaymentMethod: "cash_on_delivery",
		PaymentStatus: "unpaid",
	}, nil
}

// ConfirmAndReserve verrouille les lignes de stock via SELECT FOR UPDATE et réserve atomiquement les quantités.
func (s *Service) ConfirmAndReserve(ctx context.Context, orderID uuid.UUID, actorUserID uuid.UUID) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var currentStatus string
	err = tx.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1 FOR UPDATE`, orderID).Scan(&currentStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrOrderNotFound
		}
		return err
	}
	if !CanTransition(currentStatus, "confirmed") {
		return ErrInvalidTransition
	}

	rows, err := tx.Query(ctx, `SELECT product_id, quantity FROM order_items WHERE order_id = $1`, orderID)
	if err != nil {
		return err
	}
	type itemQty struct {
		productID uuid.UUID
		qty       int
	}
	var items []itemQty
	for rows.Next() {
		var iq itemQty
		if err := rows.Scan(&iq.productID, &iq.qty); err != nil {
			rows.Close()
			return err
		}
		items = append(items, iq)
	}
	rows.Close()

	for _, iq := range items {
		var onHand, reserved int
		err := tx.QueryRow(ctx,
			`SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = $1 AND variant_id IS NULL FOR UPDATE`,
			iq.productID,
		).Scan(&onHand, &reserved)
		if err != nil {
			return err
		}
		if onHand-reserved < iq.qty {
			return ErrInsufficientStock
		}
		_, err = tx.Exec(ctx,
			`UPDATE inventory SET quantity_reserved = quantity_reserved + $1, updated_at = NOW() WHERE product_id = $2 AND variant_id IS NULL`,
			iq.qty, iq.productID,
		)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx,
			`INSERT INTO stock_reservations (order_id, product_id, quantity, status) VALUES ($1, $2, $3, 'active')`,
			orderID, iq.productID, iq.qty,
		)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx,
			`INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
			 VALUES ($1, 'reservation', $2, 'order', $3, 'Réservation à la confirmation de commande', $4)`,
			iq.productID, iq.qty, orderID.String(), actorUserID,
		)
		if err != nil {
			return err
		}
	}

	_, err = tx.Exec(ctx,
		`UPDATE orders SET status = 'confirmed', reservation_status = 'reserved', updated_at = NOW() WHERE id = $1`,
		orderID,
	)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx,
		`INSERT INTO order_status_history (order_id, previous_status, new_status, reason, actor_user_id)
		 VALUES ($1, $2, 'confirmed', 'Stock réservé et commande confirmée', $3)`,
		orderID, currentStatus, actorUserID,
	)
	if err != nil {
		return err
	}

	return tx.Commit(ctx)
}

// UpdateStatus applique les transitions logistiques et met à jour les réservations/stocks.
// RÈGLE CRITIQUE : passer à 'delivered' ne modifie JAMAIS payment_status (reste 'unpaid').
func (s *Service) UpdateStatus(ctx context.Context, orderID uuid.UUID, newStatus, reason string, restock bool, actorUserID uuid.UUID) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var currentStatus string
	err = tx.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1 FOR UPDATE`, orderID).Scan(&currentStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrOrderNotFound
		}
		return err
	}
	if !CanTransition(currentStatus, newStatus) {
		return ErrInvalidTransition
	}

	switch newStatus {
	case "cancelled", "refused":
		rows, err := tx.Query(ctx, `SELECT id, product_id, quantity FROM stock_reservations WHERE order_id = $1 AND status = 'active' FOR UPDATE`, orderID)
		if err != nil {
			return err
		}
		type resRow struct {
			id, productID uuid.UUID
			qty           int
		}
		var list []resRow
		for rows.Next() {
			var r resRow
			if err := rows.Scan(&r.id, &r.productID, &r.qty); err == nil {
				list = append(list, r)
			}
		}
		rows.Close()

		for _, r := range list {
			_, _ = tx.Exec(ctx, `UPDATE inventory SET quantity_reserved = GREATEST(0, quantity_reserved - $1), updated_at = NOW() WHERE product_id = $2 AND variant_id IS NULL`, r.qty, r.productID)
			_, _ = tx.Exec(ctx, `UPDATE stock_reservations SET status = 'released' WHERE id = $1`, r.id)
			_, _ = tx.Exec(ctx,
				`INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
				 VALUES ($1, 'release', $2, 'order', $3, $4, $5)`,
				r.productID, r.qty, orderID.String(), reason, actorUserID,
			)
		}
		_, _ = tx.Exec(ctx, `UPDATE orders SET reservation_status = CASE WHEN reservation_status = 'reserved' THEN 'released' ELSE reservation_status END WHERE id = $1`, orderID)

	case "delivered":
		rows, err := tx.Query(ctx, `SELECT id, product_id, quantity FROM stock_reservations WHERE order_id = $1 AND status = 'active' FOR UPDATE`, orderID)
		if err != nil {
			return err
		}
		type resRow struct {
			id, productID uuid.UUID
			qty           int
		}
		var list []resRow
		for rows.Next() {
			var r resRow
			if err := rows.Scan(&r.id, &r.productID, &r.qty); err == nil {
				list = append(list, r)
			}
		}
		rows.Close()

		for _, r := range list {
			_, _ = tx.Exec(ctx,
				`UPDATE inventory SET quantity_on_hand = GREATEST(0, quantity_on_hand - $1), quantity_reserved = GREATEST(0, quantity_reserved - $1), updated_at = NOW()
				 WHERE product_id = $2 AND variant_id IS NULL`,
				r.qty, r.productID,
			)
			_, _ = tx.Exec(ctx, `UPDATE stock_reservations SET status = 'consumed' WHERE id = $1`, r.id)
			_, _ = tx.Exec(ctx,
				`INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
				 VALUES ($1, 'sale_out', $2, 'order', $3, 'Sortie physique sur livraison effectuée', $4)`,
				r.productID, -r.qty, orderID.String(), actorUserID,
			)
		}
		_, _ = tx.Exec(ctx, `UPDATE orders SET reservation_status = 'consumed', delivered_at = NOW() WHERE id = $1`, orderID)

	case "returned":
		if restock {
			rows, err := tx.Query(ctx, `SELECT product_id, quantity FROM order_items WHERE order_id = $1`, orderID)
			if err != nil {
				return err
			}
			type retRow struct {
				productID uuid.UUID
				qty       int
			}
			var list []retRow
			for rows.Next() {
				var r retRow
				if err := rows.Scan(&r.productID, &r.qty); err == nil {
					list = append(list, r)
				}
			}
			rows.Close()
			for _, r := range list {
				_, _ = tx.Exec(ctx, `UPDATE inventory SET quantity_on_hand = quantity_on_hand + $1, updated_at = NOW() WHERE product_id = $2 AND variant_id IS NULL`, r.qty, r.productID)
				_, _ = tx.Exec(ctx,
					`INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
					 VALUES ($1, 'return_in', $2, 'order', $3, $4, $5)`,
					r.productID, r.qty, orderID.String(), reason, actorUserID,
				)
			}
		}
	}

	if _, err := tx.Exec(ctx, `UPDATE orders SET status = $1, updated_at = NOW() WHERE id = $2`, newStatus, orderID); err != nil {
		return err
	}
	if reason == "" {
		reason = "Statut mis à jour vers " + newStatus
	}
	if _, err := tx.Exec(ctx,
		`INSERT INTO order_status_history (order_id, previous_status, new_status, reason, actor_user_id) VALUES ($1, $2, $3, $4, $5)`,
		orderID, currentStatus, newStatus, reason, actorUserID,
	); err != nil {
		return err
	}

	return tx.Commit(ctx)
}
