package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/google/uuid"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/users"
)

// CreateUser crée un collaborateur via l'API Admin Supabase Auth (owner uniquement).
// Avec mot de passe : création immédiate + profil local + rôle.
// Sans mot de passe : invitation par email et attribution du rôle au profil local.
// Le mot de passe et la clé service-role ne sont jamais journalisés ni renvoyés.
func (h *AdminHandler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var body struct {
		FullName string `json:"full_name"`
		Email    string `json:"email"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Données utilisateur invalides")
		return
	}
	body.FullName = strings.TrimSpace(body.FullName)
	body.Email = strings.TrimSpace(strings.ToLower(body.Email))

	creatableRoles := map[string]bool{
		"admin": true, "manager": true, "inventory_manager": true,
		"order_manager": true, "delivery_manager": true,
	}
	if body.FullName == "" || !validEmailFormat(body.Email) || !creatableRoles[body.Role] {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Informations utilisateur ou rôle invalides")
		return
	}
	if body.Password != "" {
		if msg := validateStrongPassword(body.Password); msg != "" {
			response.Error(w, r, http.StatusBadRequest, "WEAK_PASSWORD", msg)
			return
		}
	}

	if h.authAdmin == nil || !h.authAdmin.Configured() {
		response.Error(w, r, http.StatusServiceUnavailable, "AUTH_UNCONFIGURED",
			"Création d'utilisateur non configurée (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)")
		return
	}

	var authUserID string
	var err error
	invited := body.Password == ""
	if invited {
		authUserID, err = h.authAdmin.InviteUser(r.Context(), body.Email, body.FullName)
	} else {
		authUserID, err = h.authAdmin.CreateUser(r.Context(), body.Email, body.Password, body.FullName)
	}
	if err != nil {
		switch {
		case errors.Is(err, users.ErrUserExists):
			response.Error(w, r, http.StatusConflict, "USER_EXISTS", "Cet email est déjà utilisé")
		case errors.Is(err, users.ErrInvalidInput):
			response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Email ou mot de passe invalide")
		default:
			response.Error(w, r, http.StatusBadGateway, "AUTH_UPSTREAM_ERROR", "Impossible de créer l'utilisateur dans Supabase Auth")
		}
		return
	}
	authUUID, err := uuid.Parse(authUserID)
	if err != nil {
		response.Error(w, r, http.StatusBadGateway, "AUTH_UPSTREAM_ERROR", "Réponse Auth illisible")
		return
	}

	profileID := uuid.New()
	tx, err := h.pool.Begin(r.Context())
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TX_ERROR", "Erreur transaction")
		return
	}
	defer tx.Rollback(r.Context())

	if _, err := tx.Exec(r.Context(),
		`INSERT INTO user_profiles (id, auth_user_id, full_name, email, is_active) VALUES ($1, $2, $3, $4, TRUE)`,
		profileID, authUUID, body.FullName, body.Email); err != nil {
		if isUniqueViolation(err) {
			response.Error(w, r, http.StatusConflict, "USER_EXISTS", "Cet email est déjà utilisé")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur création du profil")
		return
	}
	if _, err := tx.Exec(r.Context(),
		`INSERT INTO user_roles (user_id, role) VALUES ($1, $2)`, profileID, body.Role); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "DB_ERROR", "Erreur attribution du rôle")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "COMMIT_ERROR", "Erreur validation")
		return
	}

	h.logAudit(r.Context(), actorID(r), "CREATE_USER", "user_profiles", profileID.String(),
		map[string]string{"email": body.Email, "role": body.Role}, r.RemoteAddr)
	response.JSON(w, r, http.StatusCreated, map[string]any{"id": profileID, "auth_user_id": authUUID, "invited": invited}, "Collaborateur ajouté")
}
