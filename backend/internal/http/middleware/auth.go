package middleware

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"time"

	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/auth"
	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

type ctxKey string

const UserContextKey ctxKey = "auth_user"

type AuthUser struct {
	ID       uuid.UUID `json:"id"`
	Email    string    `json:"email"`
	FullName string    `json:"fullName"`
	Roles    []string  `json:"roles"`
}

func UserFromContext(ctx context.Context) (*AuthUser, bool) {
	u, ok := ctx.Value(UserContextKey).(*AuthUser)
	return u, ok && u != nil
}

func StructuredLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ww := chimw.NewWrapResponseWriter(w, r.ProtoMajor)
			start := time.Now()
			next.ServeHTTP(ww, r)
			logger.Info("http_request",
				"request_id", chimw.GetReqID(r.Context()),
				"method", r.Method,
				"path", r.URL.Path,
				"status", ww.Status(),
				"latency_ms", time.Since(start).Milliseconds(),
			)
		})
	}
}

func RequireAuth(verifier *auth.JWKSVerifier, pool *pgxpool.Pool) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if verifier == nil || pool == nil {
				response.Error(w, r, http.StatusServiceUnavailable, "AUTH_UNCONFIGURED", "Service d'authentification non configuré")
				return
			}
			header := strings.TrimSpace(r.Header.Get("Authorization"))
			if !strings.HasPrefix(header, "Bearer ") {
				response.Error(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Jeton Bearer requis")
				return
			}
			rawToken := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
			claims, err := verifier.VerifyToken(r.Context(), rawToken)
			if err != nil {
				response.Error(w, r, http.StatusUnauthorized, "INVALID_TOKEN", "Session invalide ou expirée")
				return
			}

			sub, _ := claims["sub"].(string)
			authUserID, err := uuid.Parse(sub)
			if err != nil {
				response.Error(w, r, http.StatusUnauthorized, "INVALID_SUBJECT", "Identifiant utilisateur invalide")
				return
			}

			var user AuthUser
			var isActive bool
			err = pool.QueryRow(r.Context(),
				`SELECT id, email, full_name, is_active FROM user_profiles WHERE auth_user_id = $1`,
				authUserID,
			).Scan(&user.ID, &user.Email, &user.FullName, &isActive)
			if err != nil || !isActive {
				response.Error(w, r, http.StatusForbidden, "FORBIDDEN", "Compte administrateur introuvable ou inactif")
				return
			}

			rows, err := pool.Query(r.Context(), `SELECT role FROM user_roles WHERE user_id = $1`, user.ID)
			if err != nil {
				response.Error(w, r, http.StatusInternalServerError, "ROLE_LOOKUP_ERROR", "Erreur de vérification des permissions")
				return
			}
			defer rows.Close()
			for rows.Next() {
				var role string
				if err := rows.Scan(&role); err == nil {
					user.Roles = append(user.Roles, role)
				}
			}
			if len(user.Roles) == 0 {
				response.Error(w, r, http.StatusForbidden, "NO_ROLES", "Aucun rôle attribué")
				return
			}

			ctx := context.WithValue(r.Context(), UserContextKey, &user)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireRoles(allowed ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			user, ok := UserFromContext(r.Context())
			if !ok {
				response.Error(w, r, http.StatusUnauthorized, "UNAUTHORIZED", "Authentification requise")
				return
			}
			for _, role := range user.Roles {
				if role == "owner" {
					next.ServeHTTP(w, r)
					return
				}
				for _, a := range allowed {
					if role == a {
						next.ServeHTTP(w, r)
						return
					}
				}
			}
			response.Error(w, r, http.StatusForbidden, "INSUFFICIENT_ROLE", "Autorisation insuffisante")
		})
	}
}

type rateEntry struct {
	count   int
	resetAt time.Time
}

func RateLimit(maxRequests int, window time.Duration) func(http.Handler) http.Handler {
	var mu sync.Mutex
	buckets := make(map[string]rateEntry)

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := r.RemoteAddr
			now := time.Now()
			mu.Lock()
			entry, exists := buckets[ip]
			if !exists || now.After(entry.resetAt) {
				buckets[ip] = rateEntry{count: 1, resetAt: now.Add(window)}
				mu.Unlock()
				next.ServeHTTP(w, r)
				return
			}
			if entry.count >= maxRequests {
				mu.Unlock()
				response.Error(w, r, http.StatusTooManyRequests, "RATE_LIMITED", "Trop de requêtes, veuillez patienter.")
				return
			}
			entry.count++
			buckets[ip] = entry
			mu.Unlock()
			next.ServeHTTP(w, r)
		})
	}
}
