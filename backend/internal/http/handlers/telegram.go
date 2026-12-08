package handlers

import (
	"log/slog"
	"net/http"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/telegram"
)

type TelegramHandler struct {
	service *telegram.Service
	logger  *slog.Logger
}

func NewTelegramHandler(service *telegram.Service, logger *slog.Logger) *TelegramHandler {
	if logger == nil {
		logger = slog.Default()
	}
	return &TelegramHandler{service: service, logger: logger}
}

func (h *TelegramHandler) CreateLinkCode(w http.ResponseWriter, r *http.Request) {
	if h.service == nil {
		response.Error(w, r, http.StatusServiceUnavailable, "TELEGRAM_UNAVAILABLE", "La liaison Telegram est momentanément indisponible.")
		return
	}
	account, ok := CustomerFromContext(r.Context())
	if !ok {
		response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Authentification requise.")
		return
	}
	linkURL, err := h.service.CreateLinkURL(r.Context(), account.ID)
	if err != nil {
		h.logger.Error("création du lien Telegram impossible", "account_id", account.ID, "err", err)
		response.Error(w, r, http.StatusServiceUnavailable, "TELEGRAM_UNAVAILABLE", "La liaison Telegram est momentanément indisponible.")
		return
	}
	response.JSON(w, r, http.StatusCreated, map[string]any{
		"url":                linkURL,
		"expires_in_seconds": 600,
	}, "Lien Telegram à usage unique créé")
}
