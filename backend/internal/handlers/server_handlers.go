package handlers

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/services"
)

// ServerHandler regroupe les handlers HTTP de base connectés au routeur Chi et au pool Supabase.
type ServerHandler struct {
	pool    *pgxpool.Pool
	service *services.CommerceService
}

func NewServerHandler(pool *pgxpool.Pool, service *services.CommerceService) *ServerHandler {
	return &ServerHandler{
		pool:    pool,
		service: service,
	}
}

func (h *ServerHandler) Health(w http.ResponseWriter, r *http.Request) {
	response.JSON(w, r, http.StatusOK, map[string]string{
		"status":  "ok",
		"service": "ivoiremarche-server",
	}, "Service opérationnel")
}

func (h *ServerHandler) Ready(w http.ResponseWriter, r *http.Request) {
	if h.pool == nil {
		response.Error(w, r, http.StatusServiceUnavailable, "DB_UNCONFIGURED", "Connexion pgxpool non initialisée")
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := h.pool.Ping(ctx); err != nil {
		response.Error(w, r, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Base de données inaccessible")
		return
	}
	stat := h.pool.Stat()
	response.JSON(w, r, http.StatusOK, map[string]any{
		"status":      "ready",
		"database":    "connected",
		"total_conns": stat.TotalConns(),
	}, "Dépendances prêtes")
}
