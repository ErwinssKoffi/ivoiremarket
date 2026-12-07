package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

// productInput reflète le schéma Express productUpsertSchema (server/routes/admin.ts).
type productInput struct {
	CategoryID            string `json:"category_id"`
	SKU                   string `json:"sku"`
	Slug                  string `json:"slug"`
	Name                  string `json:"name"`
	ShortDescription      string `json:"short_description"`
	Description           string `json:"description"`
	SalePriceXOF          int64  `json:"sale_price_xof"`
	SuggestedSalePriceXOF int64  `json:"suggested_sale_price_xof"`
	PurchaseCostXOF       int64  `json:"purchase_cost_xof"`
	LandedCostXOF         int64  `json:"landed_cost_xof"`
	CompareAtPriceXOF     *int64 `json:"compare_at_price_xof"`
	IsFeatured            bool   `json:"is_featured"`
	SEOTitle              string `json:"seo_title"`
	SEODescription        string `json:"seo_description"`
	ImageURL              string `json:"image_url"`
}

func decodeProductInput(w http.ResponseWriter, r *http.Request) (*productInput, uuid.UUID, bool) {
	var body productInput
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données produit invalides")
		return nil, uuid.Nil, false
	}
	body.SKU = strings.TrimSpace(body.SKU)
	body.Slug = strings.TrimSpace(body.Slug)
	body.Name = strings.TrimSpace(body.Name)
	body.ImageURL = strings.TrimSpace(body.ImageURL)

	categoryID, err := uuid.Parse(strings.TrimSpace(body.CategoryID))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Catégorie invalide")
		return nil, uuid.Nil, false
	}
	if len(body.SKU) < 2 || len(body.Slug) < 2 || len(body.Name) < 2 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "SKU, slug et nom (2+ caractères) requis")
		return nil, uuid.Nil, false
	}
	if body.SalePriceXOF < 0 || body.SuggestedSalePriceXOF < 0 || body.PurchaseCostXOF < 0 || body.LandedCostXOF < 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Les prix et coûts XOF doivent être positifs ou nuls")
		return nil, uuid.Nil, false
	}
	if body.CompareAtPriceXOF != nil && *body.CompareAtPriceXOF < 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Le prix barré doit être positif ou nul")
		return nil, uuid.Nil, false
	}
	return &body, categoryID, true
}

func (h *AdminHandler) categoryExists(r *http.Request, categoryID uuid.UUID) bool {
	var exists bool
	err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM categories WHERE id = $1)`, categoryID).Scan(&exists)
	return err == nil && exists
}

// CreateProduct crée un produit en brouillon avec stock nul (parité Express POST /admin/products).
func (h *AdminHandler) CreateProduct(w http.ResponseWriter, r *http.Request) {
	body, categoryID, ok := decodeProductInput(w, r)
	if !ok {
		return
	}
	if !h.categoryExists(r, categoryID) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Catégorie introuvable")
		return
	}

	id := uuid.New()
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	_, err = tx.Exec(r.Context(), `
		INSERT INTO products (
		  id, category_id, sku, slug, name, short_description, description,
		  sale_price_xof, suggested_sale_price_xof, purchase_cost_xof, landed_cost_xof,
		  compare_at_price_xof, status, is_featured, is_active, seo_title, seo_description
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'draft', $13, TRUE, $14, $15)`,
		id, categoryID, body.SKU, body.Slug, body.Name, body.ShortDescription, body.Description,
		body.SalePriceXOF, body.SuggestedSalePriceXOF, body.PurchaseCostXOF, body.LandedCostXOF,
		body.CompareAtPriceXOF, body.IsFeatured, body.SEOTitle, body.SEODescription,
	)
	if err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "PRODUCT_DUPLICATE", "SKU ou slug déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création produit")
		return
	}
	if _, err := tx.Exec(r.Context(),
		`INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
		 VALUES ($1, NULL, 0, 0, 5)`, id); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur initialisation stock")
		return
	}
	if body.ImageURL != "" {
		if _, err := tx.Exec(r.Context(),
			`INSERT INTO product_images (product_id, image_url, alt_text, display_order) VALUES ($1, $2, $3, 0)`,
			id, body.ImageURL, body.Name); err != nil {
			response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur enregistrement image")
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "PRODUCT_DUPLICATE", "SKU ou slug déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_PRODUCT", "products", id.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "Produit créé en brouillon (stock 0)")
}

// GetProductByID retourne le détail admin d'un produit avec images et variantes.
func (h *AdminHandler) GetProductByID(w http.ResponseWriter, r *http.Request) {
	prodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}

	var p struct {
		ID                    string  `json:"id"`
		CategoryID            string  `json:"category_id"`
		CategoryName          string  `json:"category_name"`
		SKU                   string  `json:"sku"`
		Slug                  string  `json:"slug"`
		Name                  string  `json:"name"`
		ShortDescription      string  `json:"short_description"`
		Description           string  `json:"description"`
		SalePriceXOF          int64   `json:"sale_price_xof"`
		SuggestedSalePriceXOF int64   `json:"suggested_sale_price_xof"`
		PurchaseCostXOF       int64   `json:"purchase_cost_xof"`
		LandedCostXOF         int64   `json:"landed_cost_xof"`
		CompareAtPriceXOF     *int64  `json:"compare_at_price_xof"`
		Status                string  `json:"status"`
		IsFeatured            bool    `json:"is_featured"`
		IsActive              bool    `json:"is_active"`
		SEOTitle              string  `json:"seo_title"`
		SEODescription        string  `json:"seo_description"`
		QuantityOnHand        int     `json:"quantity_on_hand"`
		QuantityReserved      int     `json:"quantity_reserved"`
		AvailableStock        int     `json:"available_stock"`
		LowStockThreshold     int     `json:"low_stock_threshold"`
		ImageURL              *string `json:"image_url"`
	}
	err = h.pool.QueryRow(r.Context(), `
		SELECT p.id, p.category_id, c.name, p.sku, p.slug, p.name, p.short_description, p.description,
		       p.sale_price_xof, p.suggested_sale_price_xof, p.purchase_cost_xof, p.landed_cost_xof,
		       p.compare_at_price_xof, p.status, p.is_featured, p.is_active, p.seo_title, p.seo_description,
		       COALESCE(i.quantity_on_hand, 0), COALESCE(i.quantity_reserved, 0),
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0),
		       COALESCE(i.low_stock_threshold, 5),
		       (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1)
		FROM products p
		JOIN categories c ON c.id = p.category_id
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		WHERE p.id = $1`, prodID).Scan(
		&p.ID, &p.CategoryID, &p.CategoryName, &p.SKU, &p.Slug, &p.Name, &p.ShortDescription, &p.Description,
		&p.SalePriceXOF, &p.SuggestedSalePriceXOF, &p.PurchaseCostXOF, &p.LandedCostXOF,
		&p.CompareAtPriceXOF, &p.Status, &p.IsFeatured, &p.IsActive, &p.SEOTitle, &p.SEODescription,
		&p.QuantityOnHand, &p.QuantityReserved, &p.AvailableStock, &p.LowStockThreshold, &p.ImageURL,
	)
	if err != nil {
		if err == pgx.ErrNoRows {
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Produit introuvable")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture produit")
		return
	}

	type imageDTO struct {
		ID          string `json:"id"`
		ProductID   string `json:"product_id"`
		ImageURL    string `json:"image_url"`
		AltText     string `json:"alt_text"`
		DisplayOrder int   `json:"display_order"`
	}
	images := make([]imageDTO, 0)
	if rows, err := h.pool.Query(r.Context(),
		`SELECT id, product_id, image_url, alt_text, display_order FROM product_images WHERE product_id = $1 ORDER BY display_order ASC`, prodID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var img imageDTO
			if err := rows.Scan(&img.ID, &img.ProductID, &img.ImageURL, &img.AltText, &img.DisplayOrder); err == nil {
				images = append(images, img)
			}
		}
	}

	type variantDTO struct {
		ID           string          `json:"id"`
		ProductID    string          `json:"product_id"`
		SKU          string          `json:"sku"`
		Name         string          `json:"name"`
		Attributes   json.RawMessage `json:"attributes"`
		SalePriceXOF *int64          `json:"sale_price_xof"`
		IsActive     bool            `json:"is_active"`
	}
	variants := make([]variantDTO, 0)
	if rows, err := h.pool.Query(r.Context(),
		`SELECT id, product_id, sku, name, attributes, sale_price_xof, is_active FROM product_variants WHERE product_id = $1 ORDER BY created_at ASC`, prodID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var v variantDTO
			if err := rows.Scan(&v.ID, &v.ProductID, &v.SKU, &v.Name, &v.Attributes, &v.SalePriceXOF, &v.IsActive); err == nil {
				variants = append(variants, v)
			}
		}
	}

	// Réponse aplatie (parité Express : {...product, images, variants}).
	flat := map[string]any{}
	if raw, err := json.Marshal(p); err == nil {
		_ = json.Unmarshal(raw, &flat)
	}
	flat["images"] = images
	flat["variants"] = variants
	response.JSON(w, r, http.StatusOK, flat, "")
}

// UpdateProduct met à jour un produit (parité Express PUT /admin/products/{id}).
func (h *AdminHandler) UpdateProduct(w http.ResponseWriter, r *http.Request) {
	prodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	body, categoryID, ok := decodeProductInput(w, r)
	if !ok {
		return
	}

	var exists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)`, prodID).Scan(&exists); err != nil || !exists {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Produit introuvable")
		return
	}
	if !h.categoryExists(r, categoryID) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Catégorie introuvable")
		return
	}

	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	_, err = tx.Exec(r.Context(), `
		UPDATE products SET
		  category_id = $2, sku = $3, slug = $4, name = $5,
		  short_description = $6, description = $7,
		  sale_price_xof = $8, suggested_sale_price_xof = $9,
		  purchase_cost_xof = $10, landed_cost_xof = $11,
		  compare_at_price_xof = $12, is_featured = $13,
		  seo_title = $14, seo_description = $15, updated_at = NOW()
		WHERE id = $1`,
		prodID, categoryID, body.SKU, body.Slug, body.Name, body.ShortDescription, body.Description,
		body.SalePriceXOF, body.SuggestedSalePriceXOF, body.PurchaseCostXOF, body.LandedCostXOF,
		body.CompareAtPriceXOF, body.IsFeatured, body.SEOTitle, body.SEODescription,
	)
	if err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "PRODUCT_DUPLICATE", "SKU ou slug déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour produit")
		return
	}
	if body.ImageURL != "" {
		if _, err := tx.Exec(r.Context(), `DELETE FROM product_images WHERE product_id = $1`, prodID); err != nil {
			response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur remplacement image")
			return
		}
		if _, err := tx.Exec(r.Context(),
			`INSERT INTO product_images (product_id, image_url, alt_text, display_order) VALUES ($1, $2, $3, 0)`,
			prodID, body.ImageURL, body.Name); err != nil {
			response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur enregistrement image")
			return
		}
	}
	if err := tx.Commit(r.Context()); err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "PRODUCT_DUPLICATE", "SKU ou slug déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation")
		return
	}
	h.logAudit(r.Context(), actorID(r), "UPDATE_PRODUCT", "products", prodID.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Produit mis à jour")
}

// DeleteProduct supprime un produit sans historique, sinon l'archive (parité Express).
func (h *AdminHandler) DeleteProduct(w http.ResponseWriter, r *http.Request) {
	prodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}

	var exists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)`, prodID).Scan(&exists); err != nil || !exists {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Produit introuvable")
		return
	}

	var orderItems int64
	_ = h.pool.QueryRow(r.Context(), `SELECT COUNT(*) FROM order_items WHERE product_id = $1`, prodID).Scan(&orderItems)
	if orderItems > 0 {
		if _, err := h.pool.Exec(r.Context(),
			`UPDATE products SET status = 'archived', is_active = FALSE, updated_at = NOW() WHERE id = $1`, prodID); err != nil {
			response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur archivage produit")
			return
		}
		h.logAudit(r.Context(), actorID(r), "ARCHIVE_PRODUCT", "products", prodID.String(), map[string]string{"reason": "historique commandes"}, r.RemoteAddr)
		response.JSON(w, r, http.StatusOK, nil, "Produit archivé (lié à des commandes historiques)")
		return
	}

	if _, err := h.pool.Exec(r.Context(), `DELETE FROM products WHERE id = $1`, prodID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur suppression produit")
		return
	}
	h.logAudit(r.Context(), actorID(r), "DELETE_PRODUCT", "products", prodID.String(), nil, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Produit supprimé")
}

// CreateVariant ajoute une variante à un produit (parité Express).
func (h *AdminHandler) CreateVariant(w http.ResponseWriter, r *http.Request) {
	prodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}

	var body struct {
		SKU          string          `json:"sku"`
		Name         string          `json:"name"`
		Attributes   json.RawMessage `json:"attributes"`
		SalePriceXOF *int64          `json:"sale_price_xof"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données variante invalides")
		return
	}
	body.SKU = strings.TrimSpace(body.SKU)
	body.Name = strings.TrimSpace(body.Name)
	if len(body.SKU) < 2 || body.Name == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "SKU (2+ caractères) et nom de variante requis")
		return
	}
	if body.SalePriceXOF != nil && *body.SalePriceXOF < 0 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Prix de variante invalide")
		return
	}
	attributes := string(body.Attributes)
	if strings.TrimSpace(attributes) == "" || attributes == "null" {
		attributes = "{}"
	} else if strings.HasPrefix(strings.TrimSpace(attributes), "\"") {
		// Parité Express : attributes peut arriver comme chaîne JSON.
		var asString string
		if err := json.Unmarshal(body.Attributes, &asString); err != nil || strings.TrimSpace(asString) == "" {
			response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Attributs de variante invalides")
			return
		}
		attributes = asString
	}
	if !json.Valid([]byte(attributes)) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Attributs de variante invalides")
		return
	}

	var exists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM products WHERE id = $1)`, prodID).Scan(&exists); err != nil || !exists {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Produit introuvable")
		return
	}

	id := uuid.New()
	_, err = h.pool.Exec(r.Context(),
		`INSERT INTO product_variants (id, product_id, sku, name, attributes, sale_price_xof, is_active)
		 VALUES ($1, $2, $3, $4, $5::jsonb, $6, TRUE)`,
		id, prodID, body.SKU, body.Name, attributes, body.SalePriceXOF,
	)
	if err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "VARIANT_DUPLICATE", "Ce SKU variante existe déjà")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création variante")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_VARIANT", "product_variants", id.String(), body, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "Variante ajoutée")
}

// DeleteVariant supprime une variante rattachée au produit (parité Express).
func (h *AdminHandler) DeleteVariant(w http.ResponseWriter, r *http.Request) {
	prodID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	variantID, err := uuid.Parse(chi.URLParam(r, "variantId"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant de variante invalide")
		return
	}

	var sku, name string
	err = h.pool.QueryRow(r.Context(),
		`SELECT sku, name FROM product_variants WHERE id = $1 AND product_id = $2`, variantID, prodID).Scan(&sku, &name)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Variante introuvable")
		return
	}
	if _, err := h.pool.Exec(r.Context(),
		`DELETE FROM product_variants WHERE id = $1 AND product_id = $2`, variantID, prodID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur suppression variante")
		return
	}
	h.logAudit(r.Context(), actorID(r), "DELETE_VARIANT", "product_variants", variantID.String(),
		map[string]string{"sku": sku, "name": name}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Variante supprimée")
}
