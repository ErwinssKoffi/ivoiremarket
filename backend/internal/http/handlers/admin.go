package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/http/middleware"
	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
	"github.com/ivoiremarche/marketplace/backend/internal/purchases"
	"github.com/ivoiremarche/marketplace/backend/internal/storage"
	"github.com/ivoiremarche/marketplace/backend/internal/users"
)

type AdminHandler struct {
	pool       *pgxpool.Pool
	orders     *orders.Service
	purchases  *purchases.Service
	storage    *storage.Client
	authAdmin  *users.Client
}

func NewAdminHandler(pool *pgxpool.Pool, ordersSvc *orders.Service, purchasesSvc *purchases.Service, storageClient *storage.Client, authAdmin *users.Client) *AdminHandler {
	return &AdminHandler{pool: pool, orders: ordersSvc, purchases: purchasesSvc, storage: storageClient, authAdmin: authAdmin}
}

func (h *AdminHandler) logAudit(ctx context.Context, actorID uuid.UUID, action, entityType, entityID string, newValues any, ip string) {
	payload, _ := json.Marshal(newValues)
	var actorPtr *uuid.UUID
	if actorID != uuid.Nil {
		actorPtr = &actorID
	}
	_, _ = h.pool.Exec(ctx,
		`INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, new_values, ip_address)
		 VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
		actorPtr, action, entityType, entityID, string(payload), ip,
	)
}

func (h *AdminHandler) Me(w http.ResponseWriter, r *http.Request) {
	user, _ := middleware.UserFromContext(r.Context())
	response.JSON(w, r, http.StatusOK, user, "")
}

func (h *AdminHandler) Dashboard(w http.ResponseWriter, r *http.Request) {
	var orderedRev, collectedRev, unpaidDelivered, cogsPaid, collectedSub int64
	var todayCount, pendingCount, confirmedCount, deliveredCount, refusedOrCancelled int64
	err := h.pool.QueryRow(r.Context(), `
		SELECT
		  COUNT(*) FILTER (WHERE created_at::date = CURRENT_DATE),
		  COUNT(*) FILTER (WHERE status = 'pending_confirmation'),
		  COUNT(*) FILTER (WHERE status IN ('confirmed','preparing','ready_for_delivery','out_for_delivery')),
		  COUNT(*) FILTER (WHERE status = 'delivered'),
		  COUNT(*) FILTER (WHERE status IN ('refused','cancelled')),
		  COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refused') THEN total_xof ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN status = 'delivered' AND payment_status = 'unpaid' THEN total_xof ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN subtotal_xof ELSE 0 END), 0)
		FROM orders
	`).Scan(&todayCount, &pendingCount, &confirmedCount, &deliveredCount, &refusedOrCancelled, &orderedRev, &collectedRev, &unpaidDelivered, &collectedSub)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur de calcul des indicateurs")
		return
	}

	_ = h.pool.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(oi.unit_cost_snapshot_xof * oi.quantity), 0)
		FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.payment_status = 'paid'
	`).Scan(&cogsPaid)

	var outOfStock, lowStock, draftProds, pubProds int64
	_ = h.pool.QueryRow(r.Context(), `
		SELECT
		  COUNT(*) FILTER (WHERE p.is_active = TRUE AND COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0) <= 0),
		  COUNT(*) FILTER (WHERE p.is_active = TRUE AND COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0) > 0 AND COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0) <= COALESCE(i.low_stock_threshold, 5)),
		  COUNT(*) FILTER (WHERE p.is_active = TRUE AND p.status = 'draft'),
		  COUNT(*) FILTER (WHERE p.is_active = TRUE AND p.status = 'published')
		FROM products p LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
	`).Scan(&outOfStock, &lowStock, &draftProds, &pubProds)

	response.JSON(w, r, http.StatusOK, map[string]any{
		"kpis": map[string]any{
			"today_orders":             todayCount,
			"pending_orders":           pendingCount,
			"confirmed_orders":         confirmedCount,
			"delivered_orders":         deliveredCount,
			"ordered_revenue_xof":      orderedRev,
			"collected_revenue_xof":    collectedRev,
			"delivered_unpaid_xof":     unpaidDelivered,
			"gross_margin_xof":         collectedSub - cogsPaid,
			"out_of_stock_count":       outOfStock,
			"low_stock_count":          lowStock,
			"draft_products_count":     draftProds,
			"published_products_count": pubProds,
		},
	}, "")
}

func (h *AdminHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	status := strings.TrimSpace(r.URL.Query().Get("status"))
	payStatus := strings.TrimSpace(r.URL.Query().Get("payment_status"))
	q := strings.TrimSpace(r.URL.Query().Get("q"))

	rows, err := h.pool.Query(r.Context(), `
		SELECT o.id, o.order_number, o.customer_name, o.customer_phone, o.delivery_city, o.delivery_commune,
		       o.delivery_address, o.total_xof, o.delivery_fee_xof, o.status, o.payment_status, o.reservation_status,
		       o.courier_name, o.courier_phone, o.created_at::text,
		       (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
		FROM orders o
		WHERE ($1 = '' OR o.status::text = $1)
		  AND ($2 = '' OR o.payment_status::text = $2)
		  AND ($3 = '' OR o.order_number ILIKE '%' || $3 || '%' OR o.customer_name ILIKE '%' || $3 || '%' OR o.customer_phone ILIKE '%' || $3 || '%')
		ORDER BY o.created_at DESC LIMIT 200
	`, status, payStatus, q)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture commandes")
		return
	}
	defer rows.Close()

	type ordDTO struct {
		ID                string `json:"id"`
		OrderNumber       string `json:"order_number"`
		CustomerName      string `json:"customer_name"`
		CustomerPhone     string `json:"customer_phone"`
		DeliveryCity      string `json:"delivery_city"`
		DeliveryCommune   string `json:"delivery_commune"`
		DeliveryAddress   string `json:"delivery_address"`
		TotalXOF          int64  `json:"total_xof"`
		DeliveryFeeXOF    int64  `json:"delivery_fee_xof"`
		Status            string `json:"status"`
		PaymentStatus     string `json:"payment_status"`
		ReservationStatus string `json:"reservation_status"`
		CourierName       string `json:"courier_name"`
		CourierPhone      string `json:"courier_phone"`
		CreatedAt         string `json:"created_at"`
		ItemsCount        int64  `json:"items_count"`
	}
	out := make([]ordDTO, 0)
	for rows.Next() {
		var o ordDTO
		if err := rows.Scan(&o.ID, &o.OrderNumber, &o.CustomerName, &o.CustomerPhone, &o.DeliveryCity, &o.DeliveryCommune,
			&o.DeliveryAddress, &o.TotalXOF, &o.DeliveryFeeXOF, &o.Status, &o.PaymentStatus, &o.ReservationStatus,
			&o.CourierName, &o.CourierPhone, &o.CreatedAt, &o.ItemsCount); err == nil {
			out = append(out, o)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) GetOrderDetail(w http.ResponseWriter, r *http.Request) {
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}

	var ordNum, custName, custPhone, city, commune, neighborhood, addr, landmark, notes, status, payStatus, resStatus, courierName, courierPhone, createdAt string
	var sub, discount, fee, total int64
	err = h.pool.QueryRow(r.Context(), `
		SELECT order_number, customer_name, customer_phone, delivery_city, delivery_commune,
		       delivery_neighborhood, delivery_address, delivery_landmark, delivery_notes,
		       subtotal_xof, discount_xof, delivery_fee_xof, total_xof, status, payment_status,
		       reservation_status, courier_name, courier_phone, created_at::text
		FROM orders WHERE id = $1
	`, orderID).Scan(
		&ordNum, &custName, &custPhone, &city, &commune, &neighborhood, &addr, &landmark, &notes,
		&sub, &discount, &fee, &total, &status, &payStatus, &resStatus, &courierName, &courierPhone, &createdAt,
	)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Commande introuvable")
		return
	}

	type lineDTO struct {
		ID        string `json:"id"`
		Name      string `json:"product_name_snapshot"`
		SKU       string `json:"product_sku_snapshot"`
		UnitPrice int64  `json:"unit_price_xof"`
		Qty       int    `json:"quantity"`
		TotalXOF  int64  `json:"total_xof"`
	}
	items := make([]lineDTO, 0)
	if rows, err := h.pool.Query(r.Context(), `SELECT id, product_name_snapshot, product_sku_snapshot, unit_price_xof, quantity, total_xof FROM order_items WHERE order_id = $1`, orderID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var it lineDTO
			if err := rows.Scan(&it.ID, &it.Name, &it.SKU, &it.UnitPrice, &it.Qty, &it.TotalXOF); err == nil {
				items = append(items, it)
			}
		}
	}

	type historyDTO struct {
		PreviousStatus *string `json:"previous_status"`
		NewStatus      string  `json:"new_status"`
		Reason         string  `json:"reason"`
		CreatedAt      string  `json:"created_at"`
	}
	history := make([]historyDTO, 0)
	if rows, err := h.pool.Query(r.Context(), `SELECT previous_status, new_status, reason, created_at::text FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`, orderID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var hItem historyDTO
			if err := rows.Scan(&hItem.PreviousStatus, &hItem.NewStatus, &hItem.Reason, &hItem.CreatedAt); err == nil {
				history = append(history, hItem)
			}
		}
	}

	type paymentDTO struct {
		Status      string  `json:"status"`
		AmountXOF   int64   `json:"amount_xof"`
		CollectedBy string  `json:"collected_by"`
		CollectedAt *string `json:"collected_at"`
		Notes       string  `json:"notes"`
	}
	payments := make([]paymentDTO, 0)
	if rows, err := h.pool.Query(r.Context(), `SELECT status, amount_xof, collected_by, collected_at::text, notes FROM payments WHERE order_id = $1 ORDER BY created_at DESC`, orderID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var p paymentDTO
			if err := rows.Scan(&p.Status, &p.AmountXOF, &p.CollectedBy, &p.CollectedAt, &p.Notes); err == nil {
				payments = append(payments, p)
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"id":                    orderID,
		"order_number":          ordNum,
		"customer_name":         custName,
		"customer_phone":        custPhone,
		"delivery_city":         city,
		"delivery_commune":      commune,
		"delivery_neighborhood": neighborhood,
		"delivery_address":      addr,
		"delivery_landmark":     landmark,
		"delivery_notes":        notes,
		"subtotal_xof":          sub,
		"discount_xof":          discount,
		"delivery_fee_xof":      fee,
		"total_xof":             total,
		"status":                status,
		"payment_method":        "cash_on_delivery",
		"payment_status":        payStatus,
		"reservation_status":    resStatus,
		"courier_name":          courierName,
		"courier_phone":         courierPhone,
		"created_at":            createdAt,
		"items":                 items,
		"history":               history,
		"payments":              payments,
	}, "")
}

func (h *AdminHandler) ConfirmOrder(w http.ResponseWriter, r *http.Request) {
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant de commande invalide")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	if err := h.orders.ConfirmAndReserve(r.Context(), orderID, user.ID); err != nil {
		switch {
		case errors.Is(err, orders.ErrOrderNotFound):
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", err.Error())
		case errors.Is(err, orders.ErrInsufficientStock), errors.Is(err, orders.ErrInvalidTransition):
			response.Error(w, r, http.StatusConflict, "CONFIRM_CONFLICT", err.Error())
		default:
			response.Error(w, r, http.StatusInternalServerError, "CONFIRM_ERROR", "Impossible de confirmer la commande")
		}
		return
	}
	h.logAudit(r.Context(), user.ID, "CONFIRM_ORDER", "orders", orderID.String(), map[string]string{"status": "confirmed"}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Commande confirmée et stock réservé")
}

func (h *AdminHandler) UpdateOrderStatus(w http.ResponseWriter, r *http.Request) {
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	var body struct {
		Status  string `json:"status"`
		Reason  string `json:"reason"`
		Restock bool   `json:"restock"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Status) == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Nouveau statut requis")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	if err := h.orders.UpdateStatus(r.Context(), orderID, body.Status, body.Reason, body.Restock, user.ID); err != nil {
		switch {
		case errors.Is(err, orders.ErrOrderNotFound):
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", err.Error())
		case errors.Is(err, orders.ErrInvalidTransition):
			response.Error(w, r, http.StatusConflict, "INVALID_TRANSITION", err.Error())
		default:
			response.Error(w, r, http.StatusInternalServerError, "STATUS_ERROR", "Erreur de mise à jour")
		}
		return
	}
	h.logAudit(r.Context(), user.ID, "UPDATE_ORDER_STATUS", "orders", orderID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Statut mis à jour")
}

func (h *AdminHandler) CancelOrder(w http.ResponseWriter, r *http.Request) {
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	var body struct {
		Reason string `json:"reason"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	if strings.TrimSpace(body.Reason) == "" {
		body.Reason = "Annulation administrative"
	}
	user, _ := middleware.UserFromContext(r.Context())
	if err := h.orders.UpdateStatus(r.Context(), orderID, "cancelled", body.Reason, false, user.ID); err != nil {
		switch {
		case errors.Is(err, orders.ErrOrderNotFound):
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", err.Error())
		case errors.Is(err, orders.ErrInvalidTransition):
			response.Error(w, r, http.StatusConflict, "INVALID_TRANSITION", err.Error())
		default:
			response.Error(w, r, http.StatusInternalServerError, "CANCEL_ERROR", "Erreur d'annulation")
		}
		return
	}
	h.logAudit(r.Context(), user.ID, "CANCEL_ORDER", "orders", orderID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Commande annulée et stock libéré")
}

func (h *AdminHandler) CollectPayment(w http.ResponseWriter, r *http.Request) {
	orderID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	var body struct {
		CollectedBy string `json:"collected_by"`
		Notes       string `json:"notes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.CollectedBy) == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Le nom de la personne ayant remis les fonds est obligatoire")
		return
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	var status, payStatus string
	err = tx.QueryRow(r.Context(), `SELECT status, payment_status FROM orders WHERE id = $1 FOR UPDATE`, orderID).Scan(&status, &payStatus)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Commande introuvable")
		return
	}
	if status != "delivered" {
		response.Error(w, r, http.StatusConflict, "NOT_DELIVERED", "La commande doit être livrée avant confirmation d'encaissement")
		return
	}
	if payStatus == "paid" {
		response.Error(w, r, http.StatusConflict, "ALREADY_PAID", "Commande déjà encaissée")
		return
	}

	if _, err := tx.Exec(r.Context(), `UPDATE orders SET payment_status = 'paid', updated_at = NOW() WHERE id = $1`, orderID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Erreur mise à jour paiement")
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE payments SET status = 'paid', collected_by = $1, collected_at = NOW(), notes = $2 WHERE order_id = $3`, body.CollectedBy, body.Notes, orderID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Erreur mise à jour encaissement")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation transaction")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	h.logAudit(r.Context(), user.ID, "COLLECT_PAYMENT", "orders", orderID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Encaissement confirmé")
}

func (h *AdminHandler) ListDeliveries(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT o.id, o.order_number, o.customer_name, o.customer_phone, o.delivery_city, o.delivery_commune,
		       o.total_xof, o.status, o.payment_status, o.courier_name, o.courier_phone, COALESCE(p.collected_by, '')
		FROM orders o
		LEFT JOIN payments p ON p.order_id = o.id
		WHERE o.status IN ('confirmed','preparing','ready_for_delivery','out_for_delivery','delivered','refused','returned')
		ORDER BY o.created_at DESC LIMIT 200
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture livraisons")
		return
	}
	defer rows.Close()

	type delDTO struct {
		ID              string `json:"id"`
		OrderNumber     string `json:"order_number"`
		CustomerName    string `json:"customer_name"`
		CustomerPhone   string `json:"customer_phone"`
		DeliveryCity    string `json:"delivery_city"`
		DeliveryCommune string `json:"delivery_commune"`
		TotalXOF        int64  `json:"total_xof"`
		Status          string `json:"status"`
		PaymentStatus   string `json:"payment_status"`
		CourierName     string `json:"courier_name"`
		CourierPhone    string `json:"courier_phone"`
		CollectedBy     string `json:"collected_by"`
	}
	out := make([]delDTO, 0)
	for rows.Next() {
		var d delDTO
		if err := rows.Scan(&d.ID, &d.OrderNumber, &d.CustomerName, &d.CustomerPhone, &d.DeliveryCity, &d.DeliveryCommune,
			&d.TotalXOF, &d.Status, &d.PaymentStatus, &d.CourierName, &d.CourierPhone, &d.CollectedBy); err == nil {
			out = append(out, d)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) AssignCourier(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OrderID      string `json:"order_id"`
		CourierName  string `json:"courier_name"`
		CourierPhone string `json:"courier_phone"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.OrderID == "" || strings.TrimSpace(body.CourierName) == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Commande et nom du livreur requis")
		return
	}
	orderID, err := uuid.Parse(body.OrderID)
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	if _, err := h.pool.Exec(r.Context(),
		`UPDATE orders SET courier_name = $1, courier_phone = $2, dispatched_at = COALESCE(dispatched_at, NOW()), updated_at = NOW() WHERE id = $3`,
		strings.TrimSpace(body.CourierName), strings.TrimSpace(body.CourierPhone), orderID,
	); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur affectation livreur")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	h.logAudit(r.Context(), user.ID, "ASSIGN_COURIER", "orders", orderID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Livreur affecté")
}

func (h *AdminHandler) ListAuditLogs(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT a.id, COALESCE(up.full_name, 'Système'), a.action, a.entity_type, a.entity_id, a.ip_address, a.created_at::text
		FROM audit_logs a LEFT JOIN user_profiles up ON up.id = a.actor_user_id
		ORDER BY a.created_at DESC LIMIT 100
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture audit")
		return
	}
	defer rows.Close()

	type auditDTO struct {
		ID         string `json:"id"`
		ActorName  string `json:"actor_name"`
		Action     string `json:"action"`
		EntityType string `json:"entity_type"`
		EntityID   string `json:"entity_id"`
		IPAddress  string `json:"ip_address"`
		CreatedAt  string `json:"created_at"`
	}
	out := make([]auditDTO, 0)
	for rows.Next() {
		var a auditDTO
		if err := rows.Scan(&a.ID, &a.ActorName, &a.Action, &a.EntityType, &a.EntityID, &a.IPAddress, &a.CreatedAt); err == nil {
			out = append(out, a)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) GetSettings(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT setting_key, setting_value FROM store_settings`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture paramètres")
		return
	}
	defer rows.Close()
	out := map[string]string{}
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err == nil {
			out[k] = v
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	var body map[string]string
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_JSON", "Format JSON invalide")
		return
	}
	for k, v := range body {
		_, _ = h.pool.Exec(r.Context(),
			`INSERT INTO store_settings (setting_key, setting_value, updated_at)
			 VALUES ($1, $2, NOW())
			 ON CONFLICT (setting_key) DO UPDATE SET setting_value = EXCLUDED.setting_value, updated_at = NOW()`,
			k, v,
		)
	}
	user, _ := middleware.UserFromContext(r.Context())
	h.logAudit(r.Context(), user.ID, "UPDATE_SETTINGS", "store_settings", "global", body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Paramètres enregistrés")
}
