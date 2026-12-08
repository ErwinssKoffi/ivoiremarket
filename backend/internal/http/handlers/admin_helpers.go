package handlers

import (
	"errors"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/ivoiremarche/marketplace/backend/internal/http/middleware"
)

// actorID retourne l'identifiant du profil admin authentifié (UUID nul si absent).
func actorID(r *http.Request) uuid.UUID {
	user, ok := middleware.UserFromContext(r.Context())
	if !ok || user == nil {
		return uuid.Nil
	}
	return user.ID
}

// isUniqueViolation détecte une violation d'unicité PostgreSQL (23505 : SKU, slug, email…).
func isUniqueViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}

// isFKViolation détecte une violation de clé étrangère PostgreSQL (23503).
func isFKViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23503"
}

// isCheckViolation détecte une violation de contrainte CHECK PostgreSQL (23514).
func isCheckViolation(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23514"
}

// validEmailFormat vérifie un format d'email minimal côté serveur.
func validEmailFormat(email string) bool {
	email = strings.TrimSpace(email)
	if len(email) < 5 || len(email) > 254 {
		return false
	}
	at := strings.Index(email, "@")
	return at > 0 && at < len(email)-1 && strings.Contains(email[at:], ".")
}

// validateStrongPassword impose la politique de mot de passe des comptes administrateur.
// (server/auth.ts) : 12+ caractères, majuscule, minuscule et chiffre.
func validateStrongPassword(password string) string {
	if len(password) < 12 {
		return "Le mot de passe doit contenir au moins 12 caractères."
	}
	var hasUpper, hasLower, hasDigit bool
	for _, r := range password {
		switch {
		case r >= 'A' && r <= 'Z':
			hasUpper = true
		case r >= 'a' && r <= 'z':
			hasLower = true
		case r >= '0' && r <= '9':
			hasDigit = true
		}
	}
	if !hasUpper || !hasLower || !hasDigit {
		return "Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre."
	}
	return ""
}

// validPlatform vérifie que la plateforme fournisseur est autorisée par le schéma.
func validPlatform(platform string) bool {
	switch platform {
	case "Alibaba", "AliExpress", "1688", "Autre":
		return true
	default:
		return false
	}
}

// validAllocationMethod vérifie la méthode de répartition des coûts d'approche.
func validAllocationMethod(method string) bool {
	switch method {
	case "value", "quantity", "weight":
		return true
	default:
		return false
	}
}
