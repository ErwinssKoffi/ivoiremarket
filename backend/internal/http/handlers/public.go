package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
)

type PublicHandler struct {
	pool   *pgxpool.Pool
	orders *orders.Service
}

func NewPublicHandler(pool *pgxpool.Pool, ordersSvc *orders.Service) *PublicHandler {
	return &PublicHandler{pool: pool, orders: ordersSvc}
}

func (h *PublicHandler) ListCategories(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT c.id, c.name, c.slug, c.description, c.image_url, c.display_order,
		       COUNT(p.id) AS product_count
		FROM categories c
		LEFT JOIN products p ON p.category_id = c.id AND p.status = 'published' AND p.is_active = TRUE
		WHERE c.is_active = TRUE
		GROUP BY c.id
		ORDER BY c.display_order ASC, c.name ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Impossible de charger les catégories")
		return
	}
	defer rows.Close()

	type catDTO struct {
		ID           string `json:"id"`
		Name         string `json:"name"`
		Slug         string `json:"slug"`
		Description  string `json:"description"`
		ImageURL     string `json:"image_url"`
		DisplayOrder int    `json:"display_order"`
		ProductCount int64  `json:"product_count"`
	}
	out := make([]catDTO, 0)
	for rows.Next() {
		var c catDTO
		if err := rows.Scan(&c.ID, &c.Name, &c.Slug, &c.Description, &c.ImageURL, &c.DisplayOrder, &c.ProductCount); err == nil {
			out = append(out, c)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *PublicHandler) GetCategoryBySlug(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	var id, name, desc, imageURL string
	var displayOrder int
	err := h.pool.QueryRow(r.Context(), `
		SELECT id, name, description, image_url, display_order
		FROM categories WHERE slug = $1 AND is_active = TRUE
	`, slug).Scan(&id, &name, &desc, &imageURL, &displayOrder)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Catégorie introuvable")
		return
	}
	response.JSON(w, r, http.StatusOK, map[string]any{
		"id":            id,
		"name":          name,
		"slug":          slug,
		"description":   desc,
		"image_url":     imageURL,
		"display_order": displayOrder,
	}, "")
}

func (h *PublicHandler) ListBanners(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, title, subtitle, image_url, target_url, display_order
		FROM banners WHERE is_active = TRUE ORDER BY display_order ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Impossible de charger les bannières")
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
	}
	out := make([]bannerDTO, 0)
	for rows.Next() {
		var b bannerDTO
		if err := rows.Scan(&b.ID, &b.Title, &b.Subtitle, &b.ImageURL, &b.TargetURL, &b.DisplayOrder); err == nil {
			out = append(out, b)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *PublicHandler) GetStoreSettings(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT setting_key, setting_value FROM store_settings
		WHERE setting_key IN ('store_name', 'store_tagline', 'phone', 'whatsapp', 'email', 'address', 'currency', 'delivery_policy', 'return_policy')
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Impossible de charger les paramètres")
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

func applyActivePromo(basePrice int64, compareAt *int64, promoName, discountType *string, discountVal *int64) (int64, *int64, *string) {
	if promoName == nil || discountType == nil || discountVal == nil || basePrice <= 0 {
		return basePrice, compareAt, nil
	}
	discounted := basePrice
	if *discountType == "fixed_xof" {
		discounted = basePrice - *discountVal
	} else {
		discounted = (basePrice*(100-*discountVal) + 50) / 100
	}
	if discounted < 0 {
		discounted = 0
	}
	orig := basePrice
	return discounted, &orig, promoName
}

func (h *PublicHandler) ListProducts(w http.ResponseWriter, r *http.Request) {
	limit := 24
	if qLimit, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && qLimit > 0 && qLimit <= 48 {
		limit = qLimit
	}
	page := 1
	if qPage, err := strconv.Atoi(r.URL.Query().Get("page")); err == nil && qPage > 0 {
		page = qPage
	}
	offset := (page - 1) * limit
	categorySlug := strings.TrimSpace(r.URL.Query().Get("category"))
	search := strings.TrimSpace(r.URL.Query().Get("q"))
	inStockOnly := r.URL.Query().Get("in_stock") == "true"
	featuredOnly := r.URL.Query().Get("featured") == "true"
	promoOnly := r.URL.Query().Get("promo") == "true"

	orderBy := "p.is_featured DESC, p.created_at DESC"
	switch r.URL.Query().Get("sort") {
	case "price_asc":
		orderBy = "p.sale_price_xof ASC"
	case "price_desc":
		orderBy = "p.sale_price_xof DESC"
	case "popular":
		orderBy = "p.is_featured DESC, available_stock DESC"
	}

	var total int64
	_ = h.pool.QueryRow(r.Context(), `
		SELECT COUNT(*)
		FROM products p
		JOIN categories c ON c.id = p.category_id
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		WHERE p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
		  AND ($1 = '' OR c.slug = $1)
		  AND ($2 = '' OR p.name ILIKE '%' || $2 || '%' OR p.sku ILIKE '%' || $2 || '%')
		  AND ($3 = FALSE OR (COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) > 0)
		  AND ($4 = FALSE OR p.is_featured = TRUE)
		  AND ($5 = FALSE OR (
		    (p.compare_at_price_xof IS NOT NULL AND p.compare_at_price_xof > p.sale_price_xof)
		    OR EXISTS (
		      SELECT 1 FROM promotions pr
		      WHERE pr.product_id = p.id AND pr.is_active = TRUE
		        AND pr.start_date <= NOW() AND pr.end_date >= NOW()
		    )
		  ))
	`, categorySlug, search, inStockOnly, featuredOnly, promoOnly).Scan(&total)

	rows, err := h.pool.Query(r.Context(), `
		SELECT p.id, p.category_id, c.name, c.slug, p.sku, p.slug, p.name, p.short_description,
		       p.sale_price_xof, p.compare_at_price_xof, p.is_featured,
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock,
		       (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url,
		       pr.name, pr.discount_type, pr.discount_value
		FROM products p
		JOIN categories c ON c.id = p.category_id
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		LEFT JOIN LATERAL (
			SELECT name, discount_type, discount_value
			FROM promotions
			WHERE product_id = p.id AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			ORDER BY created_at DESC
			LIMIT 1
		) pr ON TRUE
		WHERE p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
		  AND ($1 = '' OR c.slug = $1)
		  AND ($2 = '' OR p.name ILIKE '%' || $2 || '%' OR p.sku ILIKE '%' || $2 || '%')
		  AND ($3 = FALSE OR (COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0)) > 0)
		  AND ($4 = FALSE OR p.is_featured = TRUE)
		  AND ($5 = FALSE OR (
		    (p.compare_at_price_xof IS NOT NULL AND p.compare_at_price_xof > p.sale_price_xof)
		    OR pr.name IS NOT NULL
		  ))
		ORDER BY `+orderBy+`
		LIMIT $6 OFFSET $7
	`, categorySlug, search, inStockOnly, featuredOnly, promoOnly, limit, offset)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Impossible de charger le catalogue")
		return
	}
	defer rows.Close()

	type prodDTO struct {
		ID             string  `json:"id"`
		CategoryID     string  `json:"category_id"`
		CategoryName   string  `json:"category_name"`
		CategorySlug   string  `json:"category_slug"`
		SKU            string  `json:"sku"`
		Slug           string  `json:"slug"`
		Name           string  `json:"name"`
		ShortDesc      string  `json:"short_description"`
		SalePriceXOF   int64   `json:"sale_price_xof"`
		CompareAtXOF   *int64  `json:"compare_at_price_xof"`
		PromoLabel     *string `json:"promo_label"`
		IsFeatured     bool    `json:"is_featured"`
		AvailableStock int     `json:"available_stock"`
		ImageURL       *string `json:"image_url"`
	}
	items := make([]prodDTO, 0)
	for rows.Next() {
		var p prodDTO
		var promoName, discountType *string
		var discountVal *int64
		if err := rows.Scan(&p.ID, &p.CategoryID, &p.CategoryName, &p.CategorySlug, &p.SKU, &p.Slug, &p.Name, &p.ShortDesc, &p.SalePriceXOF, &p.CompareAtXOF, &p.IsFeatured, &p.AvailableStock, &p.ImageURL, &promoName, &discountType, &discountVal); err == nil {
			p.SalePriceXOF, p.CompareAtXOF, p.PromoLabel = applyActivePromo(p.SalePriceXOF, p.CompareAtXOF, promoName, discountType, discountVal)
			items = append(items, p)
		}
	}
	totalPages := int((total + int64(limit) - 1) / int64(limit))
	if totalPages < 1 {
		totalPages = 1
	}
	response.JSON(w, r, http.StatusOK, map[string]any{
		"items": items,
		"pagination": map[string]any{
			"page":        page,
			"limit":       limit,
			"total":       total,
			"total_pages": totalPages,
		},
	}, "")
}

func (h *PublicHandler) SearchProducts(w http.ResponseWriter, r *http.Request) {
	q := strings.TrimSpace(r.URL.Query().Get("q"))
	if q == "" {
		response.JSON(w, r, http.StatusOK, []any{}, "")
		return
	}
	rows, err := h.pool.Query(r.Context(), `
		SELECT p.id, p.slug, p.sku, p.name, p.short_description, p.sale_price_xof, p.compare_at_price_xof,
		       c.name, c.slug,
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0) AS available_stock,
		       (SELECT image_url FROM product_images pi WHERE pi.product_id = p.id ORDER BY pi.display_order ASC LIMIT 1) AS image_url
		FROM products p
		JOIN categories c ON c.id = p.category_id
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		WHERE p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
		  AND (p.name ILIKE '%' || $1 || '%' OR p.short_description ILIKE '%' || $1 || '%' OR p.sku ILIKE '%' || $1 || '%' OR c.name ILIKE '%' || $1 || '%')
		ORDER BY p.is_featured DESC, p.name ASC
		LIMIT 24
	`, q)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur recherche")
		return
	}
	defer rows.Close()

	type hitDTO struct {
		ID             string  `json:"id"`
		Slug           string  `json:"slug"`
		SKU            string  `json:"sku"`
		Name           string  `json:"name"`
		ShortDesc      string  `json:"short_description"`
		SalePriceXOF   int64   `json:"sale_price_xof"`
		CompareAtXOF   *int64  `json:"compare_at_price_xof"`
		CategoryName   string  `json:"category_name"`
		CategorySlug   string  `json:"category_slug"`
		AvailableStock int     `json:"available_stock"`
		ImageURL       *string `json:"image_url"`
	}
	out := make([]hitDTO, 0)
	for rows.Next() {
		var it hitDTO
		if err := rows.Scan(&it.ID, &it.Slug, &it.SKU, &it.Name, &it.ShortDesc, &it.SalePriceXOF, &it.CompareAtXOF, &it.CategoryName, &it.CategorySlug, &it.AvailableStock, &it.ImageURL); err == nil {
			out = append(out, it)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *PublicHandler) GetProductBySlug(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	var id, catID, catName, catSlug, sku, name, shortDesc, desc, seoTitle, seoDesc string
	var salePrice int64
	var compareAt *int64
	var promoName, discountType *string
	var discountVal *int64
	var avail int
	err := h.pool.QueryRow(r.Context(), `
		SELECT p.id, p.category_id, c.name, c.slug, p.sku, p.name, p.short_description, p.description,
		       p.sale_price_xof, p.compare_at_price_xof, p.seo_title, p.seo_description,
		       GREATEST(COALESCE(i.quantity_on_hand, 0) - COALESCE(i.quantity_reserved, 0), 0),
		       pr.name, pr.discount_type, pr.discount_value
		FROM products p
		JOIN categories c ON c.id = p.category_id
		LEFT JOIN inventory i ON i.product_id = p.id AND i.variant_id IS NULL
		LEFT JOIN LATERAL (
			SELECT name, discount_type, discount_value
			FROM promotions
			WHERE product_id = p.id AND is_active = TRUE AND start_date <= NOW() AND end_date >= NOW()
			ORDER BY created_at DESC
			LIMIT 1
		) pr ON TRUE
		WHERE p.slug = $1 AND p.status = 'published' AND p.is_active = TRUE AND p.sale_price_xof > 0
	`, slug).Scan(&id, &catID, &catName, &catSlug, &sku, &name, &shortDesc, &desc, &salePrice, &compareAt, &seoTitle, &seoDesc, &avail, &promoName, &discountType, &discountVal)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Produit introuvable")
		return
	}
	var promoLabel *string
	salePrice, compareAt, promoLabel = applyActivePromo(salePrice, compareAt, promoName, discountType, discountVal)

	type imgDTO struct {
		ID           string `json:"id"`
		ImageURL     string `json:"image_url"`
		AltText      string `json:"alt_text"`
		DisplayOrder int    `json:"display_order"`
	}
	images := make([]imgDTO, 0)
	if imgRows, err := h.pool.Query(r.Context(), `SELECT id, image_url, alt_text, display_order FROM product_images WHERE product_id = $1 ORDER BY display_order ASC`, id); err == nil {
		defer imgRows.Close()
		for imgRows.Next() {
			var im imgDTO
			if err := imgRows.Scan(&im.ID, &im.ImageURL, &im.AltText, &im.DisplayOrder); err == nil {
				images = append(images, im)
			}
		}
	}

	type varDTO struct {
		ID           string `json:"id"`
		SKU          string `json:"sku"`
		Name         string `json:"name"`
		Attributes   string `json:"attributes"`
		SalePriceXOF *int64 `json:"sale_price_xof"`
	}
	variants := make([]varDTO, 0)
	if varRows, err := h.pool.Query(r.Context(), `SELECT id, sku, name, attributes::text, sale_price_xof FROM product_variants WHERE product_id = $1 AND is_active = TRUE`, id); err == nil {
		defer varRows.Close()
		for varRows.Next() {
			var v varDTO
			if err := varRows.Scan(&v.ID, &v.SKU, &v.Name, &v.Attributes, &v.SalePriceXOF); err == nil {
				variants = append(variants, v)
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"id":                   id,
		"category_id":          catID,
		"category_name":        catName,
		"category_slug":        catSlug,
		"sku":                  sku,
		"slug":                 slug,
		"name":                 name,
		"short_description":    shortDesc,
		"description":          desc,
		"sale_price_xof":       salePrice,
		"compare_at_price_xof": compareAt,
		"promo_label":          promoLabel,
		"seo_title":            seoTitle,
		"seo_description":      seoDesc,
		"available_stock":      avail,
		"images":               images,
		"variants":             variants,
	}, "")
}

func (h *PublicHandler) ListDeliveryZones(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, instructions
		FROM delivery_zones WHERE is_active = TRUE ORDER BY city ASC, commune ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Impossible de charger les zones")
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
	}
	out := make([]zoneDTO, 0)
	for rows.Next() {
		var z zoneDTO
		if err := rows.Scan(&z.ID, &z.City, &z.Commune, &z.Neighborhood, &z.DeliveryFeeXOF, &z.EstimatedDelivery, &z.Instructions); err == nil {
			out = append(out, z)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

func (h *PublicHandler) CreateOrder(w http.ResponseWriter, r *http.Request) {
	var in orders.CreateOrderInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_JSON", "Format JSON invalide")
		return
	}
	idemKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if cust, ok := CustomerFromContext(r.Context()); ok {
		custID := cust.CustomerID
		accID := cust.ID
		in.AuthenticatedCustomerID = &custID
		in.AuthenticatedAccountID = &accID
		if idemKey != "" {
			idemKey = cust.ID.String() + ":" + idemKey
		}
	}
	res, err := h.orders.CreateOrder(r.Context(), idemKey, in)
	if err != nil {
		switch {
		case errors.Is(err, orders.ErrInsufficientStock), errors.Is(err, orders.ErrIdempotencyConflict):
			response.Error(w, r, http.StatusConflict, "ORDER_CONFLICT", err.Error())
		default:
			response.Error(w, r, http.StatusBadRequest, "ORDER_ERROR", err.Error())
		}
		return
	}
	response.JSON(w, r, http.StatusCreated, res, "Commande enregistrée en paiement à la livraison")
}

func (h *PublicHandler) TrackOrder(w http.ResponseWriter, r *http.Request) {
	orderNum := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("order_number")))
	phone := orders.NormalizePhone(strings.TrimSpace(r.URL.Query().Get("phone")))
	if orderNum == "" || phone == "" {
		response.Error(w, r, http.StatusBadRequest, "MISSING_PARAMS", "Numéro de commande et téléphone requis")
		return
	}

	var id, city, commune, status, payMethod, payStatus string
	var subtotal, fee, total int64
	err := h.pool.QueryRow(r.Context(), `
		SELECT id, delivery_city, delivery_commune, subtotal_xof, delivery_fee_xof, total_xof, status, payment_method, payment_status
		FROM orders WHERE order_number = $1 AND customer_phone = $2
	`, orderNum, phone).Scan(&id, &city, &commune, &subtotal, &fee, &total, &status, &payMethod, &payStatus)
	if err != nil {
		response.Error(w, r, http.StatusNotFound, "ORDER_NOT_FOUND", "Aucune commande ne correspond à ces informations.")
		return
	}

	type trackItem struct {
		Name      string `json:"product_name_snapshot"`
		Qty       int    `json:"quantity"`
		UnitPrice int64  `json:"unit_price_xof"`
		TotalXOF  int64  `json:"total_xof"`
	}
	items := make([]trackItem, 0)
	if itemRows, err := h.pool.Query(r.Context(), `SELECT product_name_snapshot, quantity, unit_price_xof, total_xof FROM order_items WHERE order_id = $1`, id); err == nil {
		defer itemRows.Close()
		for itemRows.Next() {
			var it trackItem
			if err := itemRows.Scan(&it.Name, &it.Qty, &it.UnitPrice, &it.TotalXOF); err == nil {
				items = append(items, it)
			}
		}
	}

	type histItem struct {
		NewStatus string `json:"new_status"`
		Reason    string `json:"reason"`
		CreatedAt string `json:"created_at"`
	}
	history := make([]histItem, 0)
	if histRows, err := h.pool.Query(r.Context(), `SELECT new_status, reason, created_at::text FROM order_status_history WHERE order_id = $1 ORDER BY created_at ASC`, id); err == nil {
		defer histRows.Close()
		for histRows.Next() {
			var hs histItem
			if err := histRows.Scan(&hs.NewStatus, &hs.Reason, &hs.CreatedAt); err == nil {
				history = append(history, hs)
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"order_number":     orderNum,
		"delivery_city":    city,
		"delivery_commune": commune,
		"subtotal_xof":     subtotal,
		"delivery_fee_xof": fee,
		"total_xof":        total,
		"status":           status,
		"payment_method":   payMethod,
		"payment_status":   payStatus,
		"items":            items,
		"history":          history,
	}, "")
}
