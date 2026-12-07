package middleware

import (
	"log/slog"
	"net/http"
	"runtime/debug"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

// JSONRecoverer intercepte les paniques et retourne une réponse JSON uniforme sans fuite technique.
func JSONRecoverer(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if rec := recover(); rec != nil {
					if rec == http.ErrAbortHandler {
						panic(rec)
					}
					logger.Error("panic_recovered",
						"request_id", chimw.GetReqID(r.Context()),
						"method", r.Method,
						"path", r.URL.Path,
						"panic", rec,
						"stack", string(debug.Stack()),
					)
					response.Error(w, r, http.StatusInternalServerError, "INTERNAL_ERROR", "Erreur interne du serveur")
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}

// SecurityHeaders ajoute les en-têtes de sécurité HTTP standards à toutes les réponses API.
func SecurityHeaders() func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("X-Frame-Options", "DENY")
			w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
			next.ServeHTTP(w, r)
		})
	}
}

// NotFoundHandler uniformise les réponses 404 du routeur Chi en JSON.
func NotFoundHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		response.Error(w, r, http.StatusNotFound, "NOT_FOUND", "Ressource API introuvable")
	}
}

// MethodNotAllowedHandler uniformise les réponses 405 du routeur Chi en JSON.
func MethodNotAllowedHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		response.Error(w, r, http.StatusMethodNotAllowed, "METHOD_NOT_ALLOWED", "Méthode HTTP non autorisée")
	}
}
