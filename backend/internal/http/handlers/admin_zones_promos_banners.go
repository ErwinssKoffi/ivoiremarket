package handlers

import (
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

// ---------- Zones de livraison ----------

type deliveryZoneInput struct {
	City              string `json:"city"`
	Commune           string `json:"commune"`
	Neighborhood      string `json:"neighborhood"`
	DeliveryFeeXOF    int64  `json:"delivery_fee_xof"`
	EstimatedDelivery string `json:"estimated_delivery"`
	Instructions      string `json:"instructions"`
	IsActive          *bool  `json:"is_active"`
}

func decodeDeliveryZoneInput(w http.ResponseWriter, r *http.Request) (*deliveryZoneInput, bool) {
	var body deliveryZoneInput
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données zone invalides")
		return nil, false
	}
	body.City = strings.TrimSpace(body.City)
	if body.City == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Ville requise")
		return nil, false
	}
	if body.DeliveryFeeXOF < 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Frais de livraison invalides")
		return nil, false
	}
	if body.EstimatedDelivery == "" {
		body.EstimatedDelivery = "24h - 48h"
	}
	return &body, true
}

// ListDeliveryZones liste toutes les zones (parité Express GET /admin/delivery-zones).
func (h *AdminHandler) ListDeliveryZones(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions, is_active, created_at::text
		FROM delivery_zones ORDER BY city ASC, commune ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture zones")
		return
	}
	defer rows.Close()

	type zoneDTO struct {
		ID                string `json:"id"`
		City              string `json:"city"`
		Commune           string `json:"commune"`
		Neighborhood      string `json:"neighborhood"`
		DeliveryFeeXOF    int64  `json:"delivery_fee_xof"`
		EstimatedDelivery string `json:"estimated_delivery"`
		Instructions      string `json:"instructions"`
		IsActive          bool   `json:"is_active"`
		CreatedAt         string `json:"created_at"`
	}
	out := make([]zoneDTO, 0)
	for rows.Next() {
		var z zoneDTO
		if err := rows.Scan(&z.ID, &z.City, &z.Commune, &z.Neighborhood, &z.DeliveryFeeXOF, &z.EstimatedDelivery, &z.Instructions, &z.IsActive, &z.CreatedAt); err == nil {
			out = append(out, z)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

// CreateDeliveryZone crée une zone de livraison (parité Express).
func (h *AdminHandler) CreateDeliveryZone(w http.ResponseWriter, r *http.Request) {
	body, ok := decodeDeliveryZoneInput(w, r)
	if !ok {
		return
	}
	id := uuid.New()
	_, err := h.pool.Exec(r.Context(),
		`INSERT INTO delivery_zones (id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions, is_active)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)`,
		id, body.City, body.Commune, body.Neighborhood, body.DeliveryFeeXOF, body.EstimatedDelivery, body.Instructions,
	)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création zone")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_DELIVERY_ZONE", "delivery_zones", id.String(),
		map[string]any{"city": body.City, "commune": body.Commune, "delivery_fee_xof": body.DeliveryFeeXOF}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "")
}

// UpdateDeliveryZone modifie une zone de livraison (parité Express PUT).
func (h *AdminHandler) UpdateDeliveryZone(w http.ResponseWriter, r *http.Request) {
	zoneID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	body, ok := decodeDeliveryZoneInput(w, r)
	if !ok {
		return
	}
	isActive := true
	if body.IsActive != nil {
		isActive = *body.IsActive
	}
	tag, err := h.pool.Exec(r.Context(),
		`UPDATE delivery_zones SET city = $2, commune = $3, neighborhood = $4, delivery_fee_xof = $5,
		 estimated_delivery = $6, instructions = $7, is_active = $8 WHERE id = $1`,
		zoneID, body.City, body.Commune, body.Neighborhood, body.DeliveryFeeXOF, body.EstimatedDelivery, body.Instructions, isActive,
	)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour zone")
		return
	}
	if tag.RowsAffected() == 0 {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Zone introuvable")
		return
	}
	h.logAudit(r.Context(), actorID(r), "UPDATE_DELIVERY_ZONE", "delivery_zones", zoneID.String(),
		map[string]any{"city": body.City, "commune": body.Commune, "delivery_fee_xof": body.DeliveryFeeXOF}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Zone mise à jour")
}

// ---------- Promotions ----------

// ListPromotions liste les promotions avec le nom du produit (parité Express).
func (h *AdminHandler) ListPromotions(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT pr.id, pr.name, pr.product_id, p.name AS product_name, p.sale_price_xof,
		       pr.discount_type, pr.discount_value, pr.start_date::text, pr.end_date::text, pr.is_active, pr.created_at::text
		FROM promotions pr
		JOIN products p ON p.id = pr.product_id
		ORDER BY pr.created_at DESC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture promotions")
		return
	}
	defer rows.Close()

	type promoDTO struct {
		ID             string `json:"id"`
		Name           string `json:"name"`
		ProductID      string `json:"product_id"`
		ProductName    string `json:"product_name"`
		SalePriceXOF   int64  `json:"sale_price_xof"`
		DiscountType   string `json:"discount_type"`
		DiscountValue  int64  `json:"discount_value"`
		StartDate      string `json:"start_date"`
		EndDate        string `json:"end_date"`
		IsActive       bool   `json:"is_active"`
		CreatedAt      string `json:"created_at"`
	}
	out := make([]promoDTO, 0)
	for rows.Next() {
		var p promoDTO
		if err := rows.Scan(&p.ID, &p.Name, &p.ProductID, &p.ProductName, &p.SalePriceXOF, &p.DiscountType, &p.DiscountValue, &p.StartDate, &p.EndDate, &p.IsActive, &p.CreatedAt); err == nil {
			out = append(out, p)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

// CreatePromotion crée une promotion (parité Express POST /admin/promotions).
func (h *AdminHandler) CreatePromotion(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name          string `json:"name"`
		ProductID     string `json:"product_id"`
		DiscountType  string `json:"discount_type"`
		DiscountValue int64  `json:"discount_value"`
		StartDate     string `json:"start_date"`
		EndDate       string `json:"end_date"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Paramètres de promotion invalides")
		return
	}
	body.Name = strings.TrimSpace(body.Name)
	prodID, err := uuid.Parse(strings.TrimSpace(body.ProductID))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Produit invalide")
		return
	}
	if body.Name == "" || (body.DiscountType != "fixed_xof" && body.DiscountType != "percent") || body.DiscountValue <= 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Paramètres de promotion invalides")
		return
	}
	if body.DiscountType == "percent" && body.DiscountValue > 100 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Le pourcentage de remise ne peut pas dépasser 100")
		return
	}

	var exists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)`, prodID).Scan(&exists); err != nil || !exists {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Produit introuvable")
		return
	}

	startDate := strings.TrimSpace(body.StartDate)
	if startDate == "" {
		startDate = time.Now().UTC().Format(time.RFC3339)
	}
	endDate := strings.TrimSpace(body.EndDate)
	if endDate == "" {
		endDate = "2099-12-31T23:59:59Z"
	}

	id := uuid.New()
	_, err = h.pool.Exec(r.Context(),
		`INSERT INTO promotions (id, name, product_id, discount_type, discount_value, start_date, end_date, is_active)
		 VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7::timestamptz, TRUE)`,
		id, body.Name, prodID, body.DiscountType, body.DiscountValue, startDate, endDate,
	)
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Dates de promotion invalides")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_PROMOTION", "promotions", id.String(),
		map[string]any{"name": body.Name, "product_id": prodID.String(), "discount_type": body.DiscountType, "discount_value": body.DiscountValue}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "")
}

// DeletePromotion supprime une promotion (parité Express DELETE).
func (h *AdminHandler) DeletePromotion(w http.ResponseWriter, r *http.Request) {
	promoID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	tag, err := h.pool.Exec(r.Context(), `DELETE FROM promotions WHERE id = $1`, promoID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur suppression promotion")
		return
	}
	if tag.RowsAffected() == 0 {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Promotion introuvable")
		return
	}
	h.logAudit(r.Context(), actorID(r), "DELETE_PROMOTION", "promotions", promoID.String(), nil, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Promotion supprimée")
}

// ---------- Bannières ----------

type bannerInput struct {
	Title        string `json:"title"`
	Subtitle     string `json:"subtitle"`
	ImageURL     string `json:"image_url"`
	TargetURL    string `json:"target_url"`
	DisplayOrder int    `json:"display_order"`
	IsActive     *bool  `json:"is_active"`
}

func decodeBannerInput(w http.ResponseWriter, r *http.Request) (*bannerInput, bool) {
	var body bannerInput
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données bannière invalides")
		return nil, false
	}
	body.Title = strings.TrimSpace(body.Title)
	body.ImageURL = strings.TrimSpace(body.ImageURL)
	if body.Title == "" || body.ImageURL == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Titre et image requis")
		return nil, false
	}
	if body.TargetURL == "" {
		body.TargetURL = "/boutique"
	}
	if body.DisplayOrder == 0 {
		body.DisplayOrder = 1
	}
	return &body, true
}

// ListBanners liste les bannières admin (parité Express GET /admin/banners).
func (h *AdminHandler) ListBanners(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, title, subtitle, image_url, target_url, display_order, is_active, created_at::text
		FROM banners ORDER BY display_order ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture bannières")
		return
	}
	defer rows.Close()

	type bannerDTO struct {
		ID           string `json:"id"`
		Title        string `json:"title"`
		Subtitle     string `json:"subtitle"`
		ImageURL     string `json:"image_url"`
		TargetURL    string `json:"target_url"`
		DisplayOrder int    `json:"display_order"`
		IsActive     bool   `json:"is_active"`
		CreatedAt    string `json:"created_at"`
	}
	out := make([]bannerDTO, 0)
	for rows.Next() {
		var b bannerDTO
		if err := rows.Scan(&b.ID, &b.Title, &b.Subtitle, &b.ImageURL, &b.TargetURL, &b.DisplayOrder, &b.IsActive, &b.CreatedAt); err == nil {
			out = append(out, b)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

// CreateBanner crée une bannière (parité Express POST /admin/banners).
func (h *AdminHandler) CreateBanner(w http.ResponseWriter, r *http.Request) {
	body, ok := decodeBannerInput(w, r)
	if !ok {
		return
	}
	id := uuid.New()
	_, err := h.pool.Exec(r.Context(),
		`INSERT INTO banners (id, title, subtitle, image_url, target_url, display_order, is_active)
		 VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
		id, body.Title, body.Subtitle, body.ImageURL, body.TargetURL, body.DisplayOrder,
	)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création bannière")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_BANNER", "banners", id.String(),
		map[string]string{"title": body.Title}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "")
}

// UpdateBanner modifie une bannière (parité Express PUT /admin/banners/{id}).
func (h *AdminHandler) UpdateBanner(w http.ResponseWriter, r *http.Request) {
	bannerID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	body, ok := decodeBannerInput(w, r)
	if !ok {
		return
	}
	isActive := true
	if body.IsActive != nil {
		isActive = *body.IsActive
	}
	tag, err := h.pool.Exec(r.Context(),
		`UPDATE banners SET title = $2, subtitle = $3, image_url = $4, target_url = $5,
		 display_order = $6, is_active = $7 WHERE id = $1`,
		bannerID, body.Title, body.Subtitle, body.ImageURL, body.TargetURL, body.DisplayOrder, isActive,
	)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour bannière")
		return
	}
	if tag.RowsAffected() == 0 {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Bannière introuvable")
		return
	}
	h.logAudit(r.Context(), actorID(r), "UPDATE_BANNER", "banners", bannerID.String(),
		map[string]string{"title": body.Title}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Bannière mise à jour")
}

// DeleteBanner supprime une bannière (parité Express DELETE).
func (h *AdminHandler) DeleteBanner(w http.ResponseWriter, r *http.Request) {
	bannerID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	tag, err := h.pool.Exec(r.Context(), `DELETE FROM banners WHERE id = $1`, bannerID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur suppression bannière")
		return
	}
	if tag.RowsAffected() == 0 {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Bannière introuvable")
		return
	}
	h.logAudit(r.Context(), actorID(r), "DELETE_BANNER", "banners", bannerID.String(), nil, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Bannière supprimée")
}
