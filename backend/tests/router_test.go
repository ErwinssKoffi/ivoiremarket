package tests

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/ivoiremarche/marketplace/backend/internal/config"
	httpapi "github.com/ivoiremarche/marketplace/backend/internal/http"
	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

func testLogger() *slog.Logger {
	return slog.New(slog.NewTextHandler(io.Discard, nil))
}

func TestHealthAndReadyEndpoints(t *testing.T) {
	cfg := config.Load()
	router := httpapi.NewRouter(cfg, testLogger(), nil)

	req := httptest.NewRequest(http.MethodGet, "/health", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("attendu 200 sur /health, reçu %d", rec.Code)
	}
	if rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("en-tête de sécurité X-Content-Type-Options manquant")
	}

	var env response.Envelope
	if err := json.NewDecoder(rec.Body).Decode(&env); err != nil {
		t.Fatalf("réponse JSON invalide sur /health: %v", err)
	}
	if !env.Success {
		t.Fatalf("attendu success=true sur /health")
	}

	readyReq := httptest.NewRequest(http.MethodGet, "/ready", nil)
	readyRec := httptest.NewRecorder()
	router.ServeHTTP(readyRec, readyReq)
	if readyRec.Code != http.StatusServiceUnavailable {
		t.Fatalf("attendu 503 sur /ready sans pool DB, reçu %d", readyRec.Code)
	}
}

func TestUniformNotFoundJSON(t *testing.T) {
	cfg := config.Load()
	router := httpapi.NewRouter(cfg, testLogger(), nil)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/route-inexistante", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("attendu 404, reçu %d", rec.Code)
	}
	var env response.Envelope
	if err := json.NewDecoder(rec.Body).Decode(&env); err != nil {
		t.Fatalf("404 non-JSON: %v", err)
	}
	if env.Success || env.Code != "NOT_FOUND" {
		t.Fatalf("enveloppe 404 incorrecte: %+v", env)
	}
}

func TestConfigValidationProductionRequiresDatabaseURL(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("DATABASE_URL", "")
	cfg := config.Load()
	if err := cfg.Validate(); err == nil {
		t.Fatalf("Validate() doit échouer en production sans DATABASE_URL")
	}
}
