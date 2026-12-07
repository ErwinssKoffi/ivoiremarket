package handlers

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

type categoryInput struct {
	Name         string `json:"name"`
	Slug         string `json:"slug"`
	Description  string `json:"description"`
	ImageURL     string `json:"image_url"`
	DisplayOrder int    `json:"display_order"`
	IsActive     *bool  `json:"is_active"`
}

func decodeCategoryInput(w http.ResponseWriter, r *http.Request, requireSlug bool) (*categoryInput, bool) {
	var body categoryInput
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données catégorie invalides")
		return nil, false
	}
	body.Name = strings.TrimSpace(body.Name)
	body.Slug = strings.TrimSpace(body.Slug)
	if body.Name == "" || (requireSlug && body.Slug == "") {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Nom et slug requis")
		return nil, false
	}
	return &body, true
}

// ListAdminCategories liste les catégories avec leur nombre de produits (parité Express).
func (h *AdminHandler) ListAdminCategories(w http.ResponseWriter, r *http.Request) {
	rows, err := h.pool.Query(r.Context(), `
		SELECT c.id, c.parent_id, c.name, c.slug, c.description, c.image_url, c.display_order, c.is_active,
		       COUNT(p.id) AS product_count
		FROM categories c
		LEFT JOIN products p ON p.category_id = c.id
		GROUP BY c.id
		ORDER BY c.display_order ASC, c.name ASC
	`)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur lecture catégories")
		return
	}
	defer rows.Close()

	type catDTO struct {
		ID           string  `json:"id"`
		ParentID     *string `json:"parent_id"`
		Name         string  `json:"name"`
		Slug         string  `json:"slug"`
		Description  string  `json:"description"`
		ImageURL     string  `json:"image_url"`
		DisplayOrder int     `json:"display_order"`
		IsActive     bool    `json:"is_active"`
		ProductCount int64   `json:"product_count"`
	}
	out := make([]catDTO, 0)
	for rows.Next() {
		var c catDTO
		if err := rows.Scan(&c.ID, &c.ParentID, &c.Name, &c.Slug, &c.Description, &c.ImageURL, &c.DisplayOrder, &c.IsActive, &c.ProductCount); err == nil {
			out = append(out, c)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}

// CreateCategory crée une catégorie (parité Express POST /admin/categories).
func (h *AdminHandler) CreateCategory(w http.ResponseWriter, r *http.Request) {
	body, ok := decodeCategoryInput(w, r, true)
	if !ok {
		return
	}
	id := uuid.New()
	_, err := h.pool.Exec(r.Context(),
		`INSERT INTO categories (id, name, slug, description, image_url, display_order, is_active)
		 VALUES ($1, $2, $3, $4, $5, $6, TRUE)`,
		id, body.Name, body.Slug, body.Description, body.ImageURL, body.DisplayOrder,
	)
	if err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "CATEGORY_DUPLICATE", "Ce slug catégorie est déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création catégorie")
		return
	}
	h.logAudit(r.Context(), actorID(r), "CREATE_CATEGORY", "categories", id.String(),
		map[string]string{"name": body.Name, "slug": body.Slug}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": id}, "")
}

// UpdateCategory modifie une catégorie (parité Express PUT /admin/categories/{id}).
func (h *AdminHandler) UpdateCategory(w http.ResponseWriter, r *http.Request) {
	catID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}
	body, ok := decodeCategoryInput(w, r, false)
	if !ok {
		return
	}
	// En mise à jour, slug vide = conserver l'existant (le frontend envoie toujours le slug).
	slug := body.Slug
	if slug == "" {
		if err := h.pool.QueryRow(r.Context(), `SELECT slug FROM categories WHERE id = $1`, catID).Scan(&slug); err != nil {
			response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Catégorie introuvable")
			return
		}
	}
	isActive := true
	if body.IsActive != nil {
		isActive = *body.IsActive
	}
	tag, err := h.pool.Exec(r.Context(),
		`UPDATE categories SET name = $2, slug = $3, description = $4, image_url = $5,
		 display_order = $6, is_active = $7, updated_at = NOW() WHERE id = $1`,
		catID, body.Name, slug, body.Description, body.ImageURL, body.DisplayOrder, isActive,
	)
	if err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "CATEGORY_DUPLICATE", "Ce slug catégorie est déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur mise à jour catégorie")
		return
	}
	if tag.RowsAffected() == 0 {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Catégorie introuvable")
		return
	}
	h.logAudit(r.Context(), actorID(r), "UPDATE_CATEGORY", "categories", catID.String(),
		map[string]string{"name": body.Name, "slug": slug}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Catégorie mise à jour")
}

// DeleteCategory supprime une catégorie sans produits rattachés (409 sinon, parité Express).
func (h *AdminHandler) DeleteCategory(w http.ResponseWriter, r *http.Request) {
	catID, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_ID", "Identifiant invalide")
		return
	}

	var exists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM categories WHERE id = $1)`, catID).Scan(&exists); err != nil || !exists {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Catégorie introuvable")
		return
	}
	var count int64
	_ = h.pool.QueryRow(r.Context(), `SELECT COUNT(*) FROM products WHERE category_id = $1`, catID).Scan(&count)
	if count > 0 {
		response.Error(w, r, http.StatusConflict, "CATEGORY_IN_USE",
			"Impossible de supprimer cette catégorie : produits rattachés")
		return
	}
	if _, err := h.pool.Exec(r.Context(), `DELETE FROM categories WHERE id = $1`, catID); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur suppression catégorie")
		return
	}
	h.logAudit(r.Context(), actorID(r), "DELETE_CATEGORY", "categories", catID.String(), nil, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Catégorie supprimée")
}
