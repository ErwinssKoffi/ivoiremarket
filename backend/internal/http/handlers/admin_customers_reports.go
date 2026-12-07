package handlers

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

// ListCustomers liste les clients avec leurs agrégats de commandes (parité Express).
func (h *AdminHandler) ListCustomers(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT c.id, c.full_name, c.phone_normalized, c.city, c.neighborhood, c.created_at::text, c.updated_at::text,
		       COUNT(o.id) AS orders_count,
		       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN o.total_xof ELSE 0 END), 0) AS total_paid_xof
		FROM customers c
		LEFT JOIN orders o ON o.customer_id = c.id
		GROUP BY c.id
		ORDER BY c.updated_at DESC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture clients")
		return
	}
	defer rows.Close()

	type custDTO struct {
		ID             string `json:"id"`
		FullName       string `json:"full_name"`
		PhoneNormalized string `json:"phone_normalized"`
		City           string `json:"city"`
		Neighborhood   string `json:"neighborhood"`
		CreatedAt      string `json:"created_at"`
		UpdatedAt      string `json:"updated_at"`
		OrdersCount    int64  `json:"orders_count"`
		TotalPaidXOF   int64  `json:"total_paid_xof"`
	}
	out := make([]custDTO, 0)
	for rows.Next() {
		var c custDTO
		if err := rows.Scan(&c.ID, &c.FullName, &c.PhoneNormalized, &c.City, &c.Neighborhood, &c.CreatedAt, &c.UpdatedAt, &c.OrdersCount, &c.TotalPaidXOF); err == nil {
			out = append(out, c)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

// GetCustomerByID retourne un client et son historique de commandes (parité Express).
func (h *AdminHandler) GetCustomerByID(w http.ResponseWriter, r *http.Request) {
	custID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}

	var c struct {
		ID              string `json:"id"`
		FullName        string `json:"full_name"`
		PhoneNormalized string `json:"phone_normalized"`
		City            string `json:"city"`
		Neighborhood    string `json:"neighborhood"`
		CreatedAt       string `json:"created_at"`
		UpdatedAt       string `json:"updated_at"`
	}
	err = h.pool.QueryRow(r.Context(),
		`SELECT id, full_name, phone_normalized, city, neighborhood, created_at::text, updated_at::text FROM customers WHERE id = $1`,
		custID).Scan(&c.ID, &c.FullName, &c.PhoneNormalized, &c.City, &c.Neighborhood, &c.CreatedAt, &c.UpdatedAt)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Client introuvable")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture client")
		return
	}

	type orderDTO struct {
		ID             string `json:"id"`
		OrderNumber    string `json:"order_number"`
		TotalXOF       int64  `json:"total_xof"`
		Status         string `json:"status"`
		PaymentStatus  string `json:"payment_status"`
		DeliveryCity   string `json:"delivery_city"`
		DeliveryCommune string `json:"delivery_commune"`
		CreatedAt      string `json:"created_at"`
	}
	orders := make([]orderDTO, 0)
	if rows, err := h.pool.Query(r.Context(),
		`SELECT id, order_number, total_xof, status, payment_status, delivery_city, delivery_commune, created_at::text
		 FROM orders WHERE customer_id = $1 ORDER BY created_at DESC`, custID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var o orderDTO
			if err := rows.Scan(&o.ID, &o.OrderNumber, &o.TotalXOF, &o.Status, &o.PaymentStatus, &o.DeliveryCity, &o.DeliveryCommune, &o.CreatedAt); err == nil {
				orders = append(orders, o)
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"id":                c.ID,
		"full_name":         c.FullName,
		"phone_normalized":  c.PhoneNormalized,
		"city":              c.City,
		"neighborhood":      c.Neighborhood,
		"created_at":        c.CreatedAt,
		"updated_at":        c.UpdatedAt,
		"orders":            orders,
	}, "")
}

// SalesReport retourne les ventes par jour (60 derniers jours) et par zone (parité Express).
func (h *AdminHandler) SalesReport(w http.ResponseWriter, r *http.Request) {
	type dayDTO struct {
		Day         string `json:"day"`
		OrdersCount int64  `json:"orders_count"`
		OrderedXOF  int64  `json:"ordered_xof"`
		DeliveredXOF int64 `json:"delivered_xof"`
		CollectedXOF int64 `json:"collected_xof"`
	}
	daily := make([]dayDTO, 0)
	if rows, err := h.pool.Query(r.Context(), `
		SELECT created_at::date::text AS day,
		       COUNT(*) AS orders_count,
		       COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'refused') THEN total_xof ELSE 0 END), 0) AS ordered_xof,
		       COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_xof ELSE 0 END), 0) AS delivered_xof,
		       COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
		FROM orders
		GROUP BY created_at::date
		ORDER BY day DESC
		LIMIT 60
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var d dayDTO
			if err := rows.Scan(&d.Day, &d.OrdersCount, &d.OrderedXOF, &d.DeliveredXOF, &d.CollectedXOF); err == nil {
				daily = append(daily, d)
			}
		}
	}

	type zoneDTO struct {
		DeliveryCity    string `json:"delivery_city"`
		DeliveryCommune string `json:"delivery_commune"`
		OrdersCount     int64  `json:"orders_count"`
		CollectedXOF    int64  `json:"collected_xof"`
	}
	byZone := make([]zoneDTO, 0)
	if rows, err := h.pool.Query(r.Context(), `
		SELECT delivery_city, delivery_commune, COUNT(*) AS orders_count,
		       COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0) AS collected_xof
		FROM orders
		WHERE status NOT IN ('cancelled', 'refused')
		GROUP BY delivery_city, delivery_commune
		ORDER BY orders_count DESC
	`); err == nil {
		defer rows.Close()
		for rows.Next() {
			var z zoneDTO
			if err := rows.Scan(&z.DeliveryCity, &z.DeliveryCommune, &z.OrdersCount, &z.CollectedXOF); err == nil {
				byZone = append(byZone, z)
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"daily":   daily,
		"by_zone": byZone,
	}, "")
}

// ProductsReport retourne la performance produits et la rotation des stocks (parité Express).
func (h *AdminHandler) ProductsReport(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT p.id, p.sku, p.name, p.status, p.sale_price_xof, p.landed_cost_xof,
		       COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand,
		       COALESCE(i.quantity_reserved, 0) AS quantity_reserved,
		       COALESCE(SUM(CASE WHEN o.status NOT IN ('cancelled', 'refused') THEN oi.quantity ELSE 0 END), 0) AS ordered_units,
		       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.quantity ELSE 0 END), 0) AS paid_units,
		       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.total_xof ELSE 0 END), 0) AS paid_revenue_xof
		FROM products p
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		LEFT JOIN order_items oi ON oi.product_id = p.id
		LEFT JOIN orders o ON o.id = oi.order_id
		GROUP BY p.id, i.quantity_on_hand, i.quantity_reserved
		ORDER BY paid_revenue_xof DESC, ordered_units DESC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur calcul rapport produits")
		return
	}
	defer rows.Close()

	type rowDTO struct {
		ID             string `json:"id"`
		SKU            string `json:"sku"`
		Name           string `json:"name"`
		Status         string `json:"status"`
		SalePriceXOF   int64  `json:"sale_price_xof"`
		LandedCostXOF  int64  `json:"landed_cost_xof"`
		QuantityOnHand int    `json:"quantity_on_hand"`
		QuantityReserved int  `json:"quantity_reserved"`
		OrderedUnits   int64  `json:"ordered_units"`
		PaidUnits      int64  `json:"paid_units"`
		PaidRevenueXOF int64  `json:"paid_revenue_xof"`
	}
	out := make([]rowDTO, 0)
	for rows.Next() {
		var p rowDTO
		if err := rows.Scan(&p.ID, &p.SKU, &p.Name, &p.Status, &p.SalePriceXOF, &p.LandedCostXOF,
			&p.QuantityOnHand, &p.QuantityReserved, &p.OrderedUnits, &p.PaidUnits, &p.PaidRevenueXOF); err == nil {
			out = append(out, p)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}
