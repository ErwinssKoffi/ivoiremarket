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
	t.Setenv("CUSTOMER_SESSION_SECRET", "test-secret-with-more-than-32-characters")
	cfg := config.Load()
	if err := cfg.Validate(); err == nil {
		t.Fatalf("Validate() doit échouer en production sans DATABASE_URL")
	}
}

func TestConfigValidationRequiresDatabaseURLInDevelopment(t *testing.T) {
	t.Setenv("APP_ENV", "development")
	t.Setenv("DATABASE_URL", "")
	cfg := config.Load()
	if err := cfg.Validate(); err == nil {
		t.Fatal("Validate() doit échouer sans DATABASE_URL")
	}
}

func TestConfigValidationRequiresStableCustomerSecretInProduction(t *testing.T) {
	t.Setenv("APP_ENV", "production")
	t.Setenv("DATABASE_URL", "postgres://localhost/test")
	t.Setenv("CUSTOMER_SESSION_SECRET", "short")
	cfg := config.Load()
	if err := cfg.Validate(); err == nil {
		t.Fatal("Validate() doit échouer avec un secret client trop court")
	}
}

func TestSupabaseJWKSURLDefaultsFromSupabaseURL(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co/")
	t.Setenv("SUPABASE_JWKS_URL", "")
	cfg := config.Load()
	if cfg.SupabaseJWKSURL != "https://example.supabase.co/auth/v1/.well-known/jwks.json" {
		t.Fatalf("JWKS URL inattendue: %q", cfg.SupabaseJWKSURL)
	}
}

// Registered admin endpoints must go through authentication, even without a database.
func TestAdminRoutesRequireAuthenticationConfiguration(t *testing.T) {
	router := httpapi.NewRouter(config.Load(), testLogger(), nil)
	for _, tc := range []struct{ method, path string }{
		{"POST", "/api/v1/admin/products"}, {"GET", "/api/v1/admin/products/abc"},
		{"PUT", "/api/v1/admin/products/abc"}, {"DELETE", "/api/v1/admin/products/abc"},
		{"POST", "/api/v1/admin/products/abc/variants"}, {"DELETE", "/api/v1/admin/products/abc/variants/def"},
		{"GET", "/api/v1/admin/categories"}, {"POST", "/api/v1/admin/categories"},
		{"PUT", "/api/v1/admin/categories/abc"}, {"DELETE", "/api/v1/admin/categories/abc"},
		{"POST", "/api/v1/admin/media"}, {"DELETE", "/api/v1/admin/media"},
		{"PUT", "/api/v1/admin/suppliers/abc"}, {"GET", "/api/v1/admin/purchases"},
		{"GET", "/api/v1/admin/customers"}, {"GET", "/api/v1/admin/customers/abc"},
		{"GET", "/api/v1/admin/reports/sales"}, {"GET", "/api/v1/admin/reports/products"},
		{"GET", "/api/v1/admin/delivery-zones"}, {"POST", "/api/v1/admin/delivery-zones"}, {"PUT", "/api/v1/admin/delivery-zones/abc"},
		{"GET", "/api/v1/admin/promotions"}, {"POST", "/api/v1/admin/promotions"}, {"DELETE", "/api/v1/admin/promotions/abc"},
		{"GET", "/api/v1/admin/banners"}, {"POST", "/api/v1/admin/banners"}, {"PUT", "/api/v1/admin/banners/abc"}, {"DELETE", "/api/v1/admin/banners/abc"},
		{"POST", "/api/v1/admin/users"},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
			if rec.Code != http.StatusServiceUnavailable {
				t.Fatalf("expected auth unavailable (503), got %d", rec.Code)
			}
		})
	}
}

func TestCustomerProtectedRoutesRequireAuth(t *testing.T) {
	router := httpapi.NewRouter(config.Load(), testLogger(), nil)
	for _, tc := range []struct{ method, path string }{
		{http.MethodPost, "/api/v1/orders"},
		{http.MethodGet, "/api/v1/auth/me"},
		{http.MethodPatch, "/api/v1/auth/me"},
		{http.MethodGet, "/api/v1/auth/orders"},
	} {
		t.Run(tc.method+" "+tc.path, func(t *testing.T) {
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, httptest.NewRequest(tc.method, tc.path, nil))
			if rec.Code != http.StatusUnauthorized {
				t.Fatalf("attendu 401 CUSTOMER_AUTH_REQUIRED, reçu %d", rec.Code)
			}
			var env response.Envelope
			if err := json.NewDecoder(rec.Body).Decode(&env); err != nil {
				t.Fatalf("JSON invalide: %v", err)
			}
			if env.Code != "CUSTOMER_AUTH_REQUIRED" {
				t.Fatalf("code attendu CUSTOMER_AUTH_REQUIRED, reçu %q", env.Code)
			}
		})
	}
}
