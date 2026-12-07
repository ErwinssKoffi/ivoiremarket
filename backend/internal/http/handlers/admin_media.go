package handlers

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/storage"
)

// UploadMedia téléverse une image vers Supabase Storage (multipart/form-data).
// Champs : file (obligatoire), bucket (product-images | category-images | banner-images),
// prefix (dossier optionnel, ex: "products"). Aucun stockage local n'est utilisé.
func (h *AdminHandler) UploadMedia(w http.ResponseWriter, r *http.Request) {
	if h.storage == nil || !h.storage.Configured() {
		response.Error(w, r, http.StatusServiceUnavailable, "STORAGE_UNCONFIGURED",
			"Stockage Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)")
		return
	}

	// Plafond multipart : plus grand bucket (8 MiB) + marge d'en-têtes.
	r.Body = http.MaxBytesReader(w, r.Body, 9<<20)
	if err := r.ParseMultipartForm(9 << 20); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Formulaire multipart invalide ou trop volumineux")
		return
	}

	defer r.MultipartForm.RemoveAll()

	bucket := strings.TrimSpace(r.FormValue("bucket"))
	if bucket == "" {
		bucket = h.storage.DefaultBucket
	}
	if bucket == "" {
		bucket = "product-images"
	}
	prefix := strings.TrimSpace(r.FormValue("prefix"))

	file, _, err := r.FormFile("file")
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Champ fichier 'file' requis")
		return
	}
	defer file.Close()

	// Lecture bornée : on refuse dès que la taille dépasse la limite du bucket.
	limit := storage.MaxBytes(bucket)
	if limit <= 0 {
		response.Error(w, r, http.StatusBadRequest, "INVALID_BUCKET", "Bucket de stockage invalide")
		return
	}
	data, err := io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Lecture du fichier impossible")
		return
	}

	detectedMIME := storage.SniffContentType(data)
	if err := storage.Validate(bucket, detectedMIME, int64(len(data))); err != nil {
		switch {
		case errors.Is(err, storage.ErrInvalidBucket):
			response.Error(w, r, http.StatusBadRequest, "INVALID_BUCKET", "Bucket de stockage invalide")
		case errors.Is(err, storage.ErrTooLarge):
			response.Error(w, r, http.StatusRequestEntityTooLarge, "FILE_TOO_LARGE", "Fichier trop volumineux pour ce bucket")
		case errors.Is(err, storage.ErrEmptyFile):
			response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Fichier vide")
		default:
			response.Error(w, r, http.StatusUnsupportedMediaType, "INVALID_FILE_TYPE", "Type de fichier non autorisé (JPEG, PNG ou WebP uniquement)")
		}
		return
	}

	objectPath, err := storage.BuildObjectPath(prefix, detectedMIME)
	if err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Préfixe de dossier invalide")
		return
	}

	publicURL, err := h.storage.Upload(r.Context(), bucket, objectPath, detectedMIME, data)
	if err != nil {
		if errors.Is(err, storage.ErrNotConfigured) {
			response.Error(w, r, http.StatusServiceUnavailable, "STORAGE_UNCONFIGURED", "Stockage Supabase non configuré")
			return
		}
		response.Error(w, r, http.StatusBadGateway, "STORAGE_UPSTREAM_ERROR", "Échec de l'envoi vers Supabase Storage")
		return
	}

	h.logAudit(r.Context(), actorID(r), "UPLOAD_MEDIA", "storage_objects", bucket+"/"+objectPath,
		map[string]any{"bucket": bucket, "path": objectPath, "url": publicURL, "content_type": detectedMIME, "size": len(data)}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{
		"url":          publicURL,
		"bucket":       bucket,
		"path":         objectPath,
		"content_type": detectedMIME,
		"size":         len(data),
	}, "Image téléversée")
}

// DeleteMedia supprime un objet de Supabase Storage.
// Corps JSON : {"bucket": "...", "path": "dossier/fichier.jpg"} (query params acceptés en repli).
func (h *AdminHandler) DeleteMedia(w http.ResponseWriter, r *http.Request) {
	if h.storage == nil || !h.storage.Configured() {
		response.Error(w, r, http.StatusServiceUnavailable, "STORAGE_UNCONFIGURED",
			"Stockage Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)")
		return
	}

	var body struct {
		Bucket string `json:"bucket"`
		Path   string `json:"path"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	bucket := strings.TrimSpace(body.Bucket)
	if bucket == "" {
		bucket = strings.TrimSpace(r.URL.Query().Get("bucket"))
	}
	if bucket == "" {
		bucket = h.storage.DefaultBucket
	}
	objectPath := strings.TrimSpace(body.Path)
	if objectPath == "" {
		objectPath = strings.TrimSpace(r.URL.Query().Get("path"))
	}

	if !storage.IsAllowedBucket(bucket) {
		response.Error(w, r, http.StatusBadRequest, "INVALID_BUCKET", "Bucket de stockage invalide")
		return
	}
	if err := storage.ValidateObjectPath(objectPath); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Chemin d'objet invalide")
		return
	}

	if err := h.storage.Delete(r.Context(), bucket, objectPath); err != nil {
		if errors.Is(err, storage.ErrNotConfigured) {
			response.Error(w, r, http.StatusServiceUnavailable, "STORAGE_UNCONFIGURED", "Stockage Supabase non configuré")
			return
		}
		response.Error(w, r, http.StatusBadGateway, "STORAGE_UPSTREAM_ERROR", "Échec de la suppression dans Supabase Storage")
		return
	}

	h.logAudit(r.Context(), actorID(r), "DELETE_MEDIA", "storage_objects", bucket+"/"+objectPath,
		map[string]string{"bucket": bucket, "path": objectPath}, r.RemoteAddr)
	response.JSON(w, r, http.StatusOK, nil, "Image supprimée du stockage")
}
