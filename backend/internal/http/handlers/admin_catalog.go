package handlers

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/ivoiremarche/marketplace/backend/internal/http/middleware"
	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/purchases"
)

func (h *AdminHandler) ListAdminProducts(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT p.id, p.category_id, c.name, p.sku, p.slug, p.name, p.short_description, p.description,
		       p.sale_price_xof, p.suggested_sale_price_xof, p.purchase_cost_xof, p.landed_cost_xof,
		       p.compare_at_price_xof, p.status, p.is_featured, p.is_active, p.seo_title, p.seo_description,
		       COALESCE(i.quantity_on_hand, 0), COALESCE(i.quantity_reserved, 0),
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0),
		       (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1)
		FROM products p
		JOIN categories c ON c.id = p.category_id
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		ORDER BY p.created_at ASC, p.name ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture produits")
		return
	}
	defer rows.Close()

	type prodDTO struct {
		ID                  string  `json:"id"`
		CategoryID          string  `json:"category_id"`
		CategoryName        string  `json:"category_name"`
		SKU                 string  `json:"sku"`
		Slug                string  `json:"slug"`
		Name                string  `json:"name"`
		ShortDescription    string  `json:"short_description"`
		Description         string  `json:"description"`
		SalePriceXOF        int64   `json:"sale_price_xof"`
		SuggestedPriceXOF   int64   `json:"suggested_sale_price_xof"`
		PurchaseCostXOF     int64   `json:"purchase_cost_xof"`
		LandedCostXOF       int64   `json:"landed_cost_xof"`
		CompareAtXOF        *int64  `json:"compare_at_price_xof"`
		Status              string  `json:"status"`
		IsFeatured          bool    `json:"is_featured"`
		IsActive            bool    `json:"is_active"`
		SEOTitle            string  `json:"seo_title"`
		SEODescription      string  `json:"seo_description"`
		QuantityOnHand      int     `json:"quantity_on_hand"`
		QuantityReserved    int     `json:"quantity_reserved"`
		AvailableStock      int     `json:"available_stock"`
		ImageURL            *string `json:"image_url"`
	}
	out := make([]prodDTO, 0)
	for rows.Next() {
		var p prodDTO
		if err := rows.Scan(&p.ID, &p.CategoryID, &p.CategoryName, &p.SKU, &p.Slug, &p.Name, &p.ShortDescription, &p.Description,
			&p.SalePriceXOF, &p.SuggestedPriceXOF, &p.PurchaseCostXOF, &p.LandedCostXOF, &p.CompareAtXOF, &p.Status,
			&p.IsFeatured, &p.IsActive, &p.SEOTitle, &p.SEODescription, &p.QuantityOnHand, &p.QuantityReserved, &p.AvailableStock, &p.ImageURL); err == nil {
			out = append(out, p)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) PublishProduct(w http.ResponseWriter, r *http.Request) {
	prodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	var body struct {
		Status string `json:"status"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || (body.Status != "draft" && body.Status != "published" && body.Status != "archived") {
		response.Error(w, r, http.StatusBadRequest, "INVALID_STATUS", "Statut produit invalide")
		return
	}

	var salePrice int64
	if err := h.pool.QueryRow(r.Context(), `SELECT sale_price_xof FROM products WHERE id = $1`, prodID).Scan(&salePrice); err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Produit introuvable")
		return
	}
	if body.Status == "published" && salePrice <= 0 {
		response.Error(w, r, http.StatusBadRequest, "PRICE_REQUIRED", "Définissez un prix de vente validé (> 0 FCFA) avant publication")
		return
	}
	if _, err := h.pool.Exec(r.Context(), `UPDATE products SET status = $1, updated_at = NOW() WHERE id = $2`, body.Status, prodID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour statut")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	h.logAudit(r.Context(), user.ID, "PUBLISH_PRODUCT", "products", prodID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Statut produit mis à jour")
}

func (h *AdminHandler) GetInventory(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT i.id, i.product_id, p.name, p.sku, p.status, c.name, i.quantity_on_hand, i.quantity_reserved,
		       GREATEST(i.quantity_on_hand - i.quantity_reserved, 0) AS available_stock, i.low_stock_threshold
		FROM inventory i
		JOIN products p ON p.id = i.product_id
		JOIN categories c ON c.id = p.category_id
		WHERE i.variant_id IS NULL
		ORDER BY available_stock ASC, p.name ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture stocks")
		return
	}
	defer rows.Close()

	type invDTO struct {
		ID           string `json:"id"`
		ProductID    string `json:"product_id"`
		ProductName  string `json:"product_name"`
		SKU          string `json:"sku"`
		Status       string `json:"product_status"`
		CategoryName string `json:"category_name"`
		OnHand       int    `json:"quantity_on_hand"`
		Reserved     int    `json:"quantity_reserved"`
		Available    int    `json:"available_stock"`
		Threshold    int    `json:"low_stock_threshold"`
	}
	items := make([]invDTO, 0)
	for rows.Next() {
		var it invDTO
		if err := rows.Scan(&it.ID, &it.ProductID, &it.ProductName, &it.SKU, &it.Status, &it.CategoryName, &it.OnHand, &it.Reserved, &it.Available, &it.Threshold); err == nil {
			items = append(items, it)
		}
	}
	response.JSON(w, r, http.StatusOK, map[string]any{"items": items}, "")
}

func (h *AdminHandler) CreateStockMovement(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ProductID    string `json:"product_id"`
		MovementType string `json:"movement_type"`
		Quantity     int    `json:"quantity"`
		Reason       string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Quantity <= 0 || strings.TrimSpace(body.Reason) == "" ||
		(body.MovementType != "adjustment_in" && body.MovementType != "adjustment_out") {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Paramètres mouvement invalides")
		return
	}
	prodID, err := uuid.Parse(body.ProductID)
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Produit invalide")
		return
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	var invID uuid.UUID
	var onHand, reserved int
	err = tx.QueryRow(r.Context(), `SELECT id, quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = $1 AND variant_id IS NULL FOR UPDATE`, prodID).
		Scan(&invID, &onHand, &reserved)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Stock introuvable")
		return
	}
	delta := body.Quantity
	if body.MovementType == "adjustment_out" {
		delta = -body.Quantity
	}
	if onHand+delta < reserved {
		response.Error(w, r, http.StatusConflict, "BELOW_RESERVED", "Impossible de descendre sous le stock réservé")
		return
	}
	if _, err := tx.Exec(r.Context(), `UPDATE inventory SET quantity_on_hand = $1, updated_at = NOW() WHERE id = $2`, onHand+delta, invID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour stock")
		return
	}
	user, _ := middleware.UserFromContext(r.Context())
	if _, err := tx.Exec(r.Context(),
		`INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
		 VALUES ($1, $2, $3, 'manual', $4, $5, $6)`,
		prodID, body.MovementType, delta, uuid.NewString(), strings.TrimSpace(body.Reason), user.ID,
	); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur journal mouvement")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_STOCK_MOVEMENT", "stock_movements", prodID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, nil, "Mouvement de stock enregistré")
}

func (h *AdminHandler) ListSuppliers(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `SELECT id, company_name, country, platform, website_url, contact_name, contact, notes FROM suppliers ORDER BY created_at DESC`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture fournisseurs")
		return
	}
	defer rows.Close()
	type supDTO struct {
		ID          string `json:"id"`
		CompanyName string `json:"company_name"`
		Country     string `json:"country"`
		Platform    string `json:"platform"`
		WebsiteURL  string `json:"website_url"`
		ContactName string `json:"contact_name"`
		Contact     string `json:"contact"`
		Notes       string `json:"notes"`
	}
	out := make([]supDTO, 0)
	for rows.Next() {
		var s supDTO
		if err := rows.Scan(&s.ID, &s.CompanyName, &s.Country, &s.Platform, &s.WebsiteURL, &s.ContactName, &s.Contact, &s.Notes); err == nil {
			out = append(out, s)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) CreateSupplier(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CompanyName string `json:"company_name"`
		Country     string `json:"country"`
		Platform    string `json:"platform"`
		WebsiteURL  string `json:"website_url"`
		ContactName string `json:"contact_name"`
		Contact     string `json:"contact"`
		Notes       string `json:"notes"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.CompanyName) == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Nom de fournisseur requis")
		return
	}
	if body.Country == "" {
		body.Country = "Chine"
	}
	if body.Platform == "" {
		body.Platform = "Alibaba"
	}
	if !validPlatform(body.Platform) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Plateforme invalide (Alibaba, AliExpress, 1688, Autre)")
		return
	}
	id := uuid.New()
	if _, err := h.pool.Exec(r.Context(),
		`INSERT INTO suppliers (id, company_name, country, platform, website_url, contact_name, contact, notes)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		id, body.CompanyName, body.Country, body.Platform, body.WebsiteURL, body.ContactName, body.Contact, body.Notes,
	); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création fournisseur")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_SUPPLIER", "suppliers", id.String(),
		map[string]string{"company_name": body.CompanyName, "platform": body.Platform}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "Fournisseur créé")
}

func (h *AdminHandler) CreatePurchase(w http.ResponseWriter, r *http.Request) {
	var body struct {
		SupplierID       string `json:"supplier_id"`
		AllocationMethod string `json:"allocation_method"`
		TransportXOF     int64  `json:"transport_cost_xof"`
		InsuranceXOF     int64  `json:"insurance_cost_xof"`
		CustomsXOF       int64  `json:"customs_cost_xof"`
		ForwarderXOF     int64  `json:"forwarder_cost_xof"`
		OtherXOF         int64  `json:"other_costs_xof"`
		ExpectedArrival  string `json:"expected_arrival"`
		Items            []struct {
			ProductID         string  `json:"product_id"`
			SupplierReference string  `json:"supplier_reference"`
			QuantityOrdered   int64   `json:"quantity_ordered"`
			PurchaseUnitPrice int64   `json:"purchase_unit_price"`
			UnitWeightKg      float64 `json:"unit_weight_kg"`
		} `json:"items"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || len(body.Items) == 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données approvisionnement invalides")
		return
	}
	supID, err := uuid.Parse(body.SupplierID)
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Fournisseur invalide")
		return
	}
	if body.AllocationMethod == "" {
		body.AllocationMethod = "value"
	}
	if !validAllocationMethod(body.AllocationMethod) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Méthode de répartition invalide (value, quantity, weight)")
		return
	}
	if body.TransportXOF < 0 || body.InsuranceXOF < 0 || body.CustomsXOF < 0 || body.ForwarderXOF < 0 || body.OtherXOF < 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Les coûts d'approche XOF doivent être positifs ou nuls")
		return
	}

	var purchaseAmount int64
	for _, it := range body.Items {
		if it.QuantityOrdered <= 0 || it.PurchaseUnitPrice < 0 {
			response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Quantités et prix unitaires invalides")
			return
		}
		purchaseAmount += it.PurchaseUnitPrice * it.QuantityOrdered
	}

	var supplierExists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM suppliers WHERE id = $1)`, supID).Scan(&supplierExists); err != nil || !supplierExists {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Fournisseur introuvable")
		return
	}
	totalCost := purchaseAmount + body.TransportXOF + body.InsuranceXOF + body.CustomsXOF + body.ForwarderXOF + body.OtherXOF
	poID := uuid.New()
	ref := fmt.Sprintf("PO-%s-%s", time.Now().Format("20060102"), strings.ToUpper(uuid.NewString()[:4]))

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	var expectedArrival any
	if strings.TrimSpace(body.ExpectedArrival) != "" {
		parsed, err := time.Parse("2006-01-02", strings.TrimSpace(body.ExpectedArrival))
		if err != nil {
			response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Date d'arrivée prévue invalide (AAAA-MM-JJ)")
			return
		}
		expectedArrival = parsed
	}
	if _, err := tx.Exec(r.Context(),
		`INSERT INTO purchase_orders (id, supplier_id, reference, status, allocation_method, purchase_amount, transport_cost_xof, insurance_cost_xof, customs_cost_xof, forwarder_cost_xof, other_costs_xof, total_cost_xof, expected_arrival)
		 VALUES ($1, $2, $3, 'ordered', $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
		poID, supID, ref, body.AllocationMethod, purchaseAmount, body.TransportXOF, body.InsuranceXOF, body.CustomsXOF, body.ForwarderXOF, body.OtherXOF, totalCost, expectedArrival,
	); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création approvisionnement")
		return
	}
	for _, it := range body.Items {
		pID, err := uuid.Parse(it.ProductID)
		if err != nil {
			response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Produit invalide")
			return
		}
		if it.UnitWeightKg <= 0 {
			it.UnitWeightKg = 0.5
		}
		if _, err := tx.Exec(r.Context(),
			`INSERT INTO purchase_order_items (purchase_order_id, product_id, supplier_reference, quantity_ordered, purchase_unit_price, unit_weight_kg)
			 VALUES ($1, $2, $3, $4, $5, $6)`,
			poID, pID, it.SupplierReference, it.QuantityOrdered, it.PurchaseUnitPrice, it.UnitWeightKg,
		); err != nil {
			response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur ligne approvisionnement")
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_PURCHASE", "purchase_orders", poID.String(),
		map[string]any{"reference": ref, "supplier_id": supID.String(), "total_cost_xof": totalCost}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": poID, "reference": ref}, "Approvisionnement enregistré")
}

func (h *AdminHandler) ReceivePurchase(w http.ResponseWriter, r *http.Request) {
	poID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	var body struct {
		ReceivedQuantities map[string]int64 `json:"received_quantities"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	overrides := make(map[uuid.UUID]int64)
	for k, v := range body.ReceivedQuantities {
		if id, err := uuid.Parse(k); err == nil {
			overrides[id] = v
		}
	}
	user, _ := middleware.UserFromContext(r.Context())
	if err := h.purchases.ReceivePurchaseOrder(r.Context(), poID, user.ID, overrides); err != nil {
		switch {
		case errors.Is(err, purchases.ErrPurchaseNotFound):
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", err.Error())
		case errors.Is(err, purchases.ErrAlreadyReceived):
			response.Error(w, r, http.StatusConflict, "ALREADY_RECEIVED", err.Error())
		default:
			response.Error(w, r, http.StatusInternalServerError, "RECEIVE_ERROR", "Erreur réception approvisionnement")
		}
		return
	}
	h.logAudit(r.Context(), user.ID, "RECEIVE_PURCHASE", "purchase_orders", poID.String(), overrides, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Réception validée, coûts rendus calculés et stocks crédités")
}

func (h *AdminHandler) ProfitabilityReport(w http.ResponseWriter, r *http.Request) {
	var orderedXOF, confirmedXOF, deliveredXOF, collectedXOF int64
	_ = h.pool.QueryRow(r.Context(), `
		SELECT
		  COALESCE(SUM(CASE WHEN status NOT IN ('cancelled','refused') THEN total_xof ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN status IN ('confirmed','preparing','ready_for_delivery','out_for_delivery','delivered') THEN total_xof ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN status = 'delivered' THEN total_xof ELSE 0 END), 0),
		  COALESCE(SUM(CASE WHEN payment_status = 'paid' THEN total_xof ELSE 0 END), 0)
		FROM orders
	`).Scan(&orderedXOF, &confirmedXOF, &deliveredXOF, &collectedXOF)

	rows, err := h.pool.Query(r.Context(), `
		SELECT p.id, p.sku, p.name, p.sale_price_xof, p.landed_cost_xof,
		       (p.sale_price_xof - p.landed_cost_xof) AS estimated_unit_margin_xof,
		       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.quantity ELSE 0 END), 0) AS paid_units,
		       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.total_xof ELSE 0 END), 0) AS paid_revenue_xof,
		       COALESCE(SUM(CASE WHEN o.payment_status = 'paid' THEN oi.unit_cost_snapshot_xof * oi.quantity ELSE 0 END), 0) AS paid_cogs_xof
		FROM products p
		LEFT JOIN order_items oi ON oi.product_id = p.id
		LEFT JOIN orders o ON o.id = oi.order_id
		WHERE p.is_active = TRUE
		GROUP BY p.id
		ORDER BY paid_revenue_xof DESC, p.name ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur calcul rentabilité")
		return
	}
	defer rows.Close()

	type rowDTO struct {
		ID            string `json:"id"`
		SKU           string `json:"sku"`
		Name          string `json:"name"`
		SalePriceXOF  int64  `json:"sale_price_xof"`
		LandedCostXOF int64  `json:"landed_cost_xof"`
		EstMarginXOF  int64  `json:"estimated_unit_margin_xof"`
		PaidUnits     int64  `json:"paid_units"`
		PaidRevXOF    int64  `json:"paid_revenue_xof"`
		PaidCogsXOF   int64  `json:"paid_cogs_xof"`
	}
	prods := make([]rowDTO, 0)
	for rows.Next() {
		var p rowDTO
		if err := rows.Scan(&p.ID, &p.SKU, &p.Name, &p.SalePriceXOF, &p.LandedCostXOF, &p.EstMarginXOF, &p.PaidUnits, &p.PaidRevXOF, &p.PaidCogsXOF); err == nil {
			prods = append(prods, p)
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"revenue_stages": map[string]int64{
			"ordered_xof":   orderedXOF,
			"confirmed_xof": confirmedXOF,
			"delivered_xof": deliveredXOF,
			"collected_xof": collectedXOF,
		},
		"products": prods,
	}, "")
}

func (h *AdminHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT up.id, up.full_name, up.email, up.is_active, COALESCE(array_agg(ur.role::text) FILTER (WHERE ur.role IS NOT NULL), '{}')
		FROM user_profiles up LEFT JOIN user_roles ur ON ur.user_id = up.id
		GROUP BY up.id ORDER BY up.created_at ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture utilisateurs")
		return
	}
	defer rows.Close()
	type uDTO struct {
		ID       string   `json:"id"`
		FullName string   `json:"full_name"`
		Email    string   `json:"email"`
		IsActive bool     `json:"is_active"`
		Roles    []string `json:"roles"`
	}
	out := make([]uDTO, 0)
	for rows.Next() {
		var u uDTO
		if err := rows.Scan(&u.ID, &u.FullName, &u.Email, &u.IsActive, &u.Roles); err == nil {
			out = append(out, u)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *AdminHandler) UpdateUserRole(w http.ResponseWriter, r *http.Request) {
	targetID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	var body struct {
		Role string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Rôle requis")
		return
	}
	allowed := map[string]bool{"owner": true, "admin": true, "manager": true, "inventory_manager": true, "order_manager": true, "delivery_manager": true}
	if !allowed[body.Role] {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Rôle invalide")
		return
	}
	actor, _ := middleware.UserFromContext(r.Context())
	if targetID == actor.ID && body.Role != "owner" {
		response.Error(w, r, http.StatusConflict, "SELF_DEMOTION_FORBIDDEN", "Vous ne pouvez pas retirer votre propre rôle propriétaire")
		return
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	_, _ = tx.Exec(r.Context(), `DELETE FROM user_roles WHERE user_id = $1`, targetID)
	if _, err := tx.Exec(r.Context(), `INSERT INTO user_roles (user_id, role) VALUES ($1, $2)`, targetID, body.Role); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur attribution rôle")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation")
		return
	}
	h.logAudit(r.Context(), actor.ID, "UPDATE_USER_ROLE", "user_roles", targetID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Rôle mis à jour")
}
