package handlers

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
)

func TestCustomerPasswordHashAndPolicy(t *testing.T) {
	if validateCustomerPassword("short1") == "" {
		t.Fatal("mot de passe trop court doit être rejeté")
	}
	if validateCustomerPassword("abcdefgh") == "" {
		t.Fatal("mot de passe sans chiffre doit être rejeté")
	}
	if validateCustomerPassword("12345678") == "" {
		t.Fatal("mot de passe sans lettre doit être rejeté")
	}
	if msg := validateCustomerPassword("Ivoire2026"); msg != "" {
		t.Fatalf("mot de passe valide rejeté: %s", msg)
	}

	h := NewCustomerAuthHandler(nil, "test-secret-key-32-bytes-minimum", false)
	hash, err := hashCustomerPassword("Ivoire2026")
	if err != nil {
		t.Fatalf("hashCustomerPassword: %v", err)
	}
	if !h.verifyPasswordConstantTime("Ivoire2026", hash) {
		t.Fatal("le bon mot de passe doit être validé")
	}
	if h.verifyPasswordConstantTime("Mauvais2026", hash) {
		t.Fatal("un mauvais mot de passe doit être rejeté")
	}
	if h.verifyPasswordConstantTime("Ivoire2026", "") {
		t.Fatal("un hash vide doit être rejeté")
	}
}

func TestCustomerTokenTypingAndRevocation(t *testing.T) {
	secret := "super-secret-customer-signing-key"
	h := NewCustomerAuthHandler(nil, secret, false)
	accID := uuid.New()

	tok, err := h.signToken(accID)
	if err != nil {
		t.Fatalf("signToken: %v", err)
	}
	payload, ok := h.verifyToken(tok)
	if !ok || payload.Sub != accID.String() {
		t.Fatalf("jeton client valide refusé: %+v", payload)
	}

	// Un jeton signé avec le même secret mais typ="admin" doit être refusé
	adminRaw, _ := json.Marshal(customerTokenPayload{
		Sub: accID.String(),
		Typ: "admin",
		Iat: time.Now().UnixMilli(),
		Exp: time.Now().Add(time.Hour).UnixMilli(),
		Jti: uuid.NewString(),
	})
	enc := base64.RawURLEncoding.EncodeToString(adminRaw)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(enc))
	adminTok := enc + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if _, ok := h.verifyToken(adminTok); ok {
		t.Fatal("un jeton typ=admin ne doit jamais être accepté comme jeton client")
	}

	// Révocation au logout
	h.revokeJTI(payload.Jti, payload.Exp)
	if _, ok := h.verifyToken(tok); ok {
		t.Fatal("un jeton révoqué doit être refusé")
	}
}

func TestCustomerLockoutAndCSRF(t *testing.T) {
	h := NewCustomerAuthHandler(nil, "lockout-test-secret", false)
	key := "customer:aya@exemple.ci"
	for i := 0; i < customerMaxFailures; i++ {
		h.recordFailure(key)
	}
	if locked, _ := h.checkLockout(key); !locked {
		t.Fatal("le compte doit être verrouillé après 5 échecs")
	}
	h.clearFailures(key)
	if locked, _ := h.checkLockout(key); locked {
		t.Fatal("le verrou doit être levé après succès")
	}

	postNoHeader := httptest.NewRequest(http.MethodPost, "/api/v1/orders", nil)
	if validateCookieCSRF(postNoHeader) {
		t.Fatal("POST cookie sans X-Requested-With doit échouer CSRF")
	}
	postWithHeader := httptest.NewRequest(http.MethodPost, "https://ivoiremarche.ci/api/v1/orders", nil)
	postWithHeader.Header.Set("X-Requested-With", "XMLHttpRequest")
	postWithHeader.Header.Set("Origin", "https://ivoiremarche.ci")
	if !validateCookieCSRF(postWithHeader) {
		t.Fatal("POST cookie avec X-Requested-With et Origin valide doit passer CSRF")
	}
	postBadOrigin := httptest.NewRequest(http.MethodPost, "https://ivoiremarche.ci/api/v1/orders", nil)
	postBadOrigin.Header.Set("X-Requested-With", "XMLHttpRequest")
	postBadOrigin.Header.Set("Origin", "https://evil.example")
	if validateCookieCSRF(postBadOrigin) {
		t.Fatal("POST cookie avec Origin différent doit échouer CSRF")
	}
}

func TestIsValidCIPhone(t *testing.T) {
	for _, valid := range []string{"07 01 02 03 04", "+2250501020304", "00225 01 44 55 66 77", "27 22 44 55 66"} {
		if !orders.IsValidCIPhone(valid) {
			t.Fatalf("devrait accepter %q", valid)
		}
	}
	for _, invalid := range []string{"", "07010203", "0901020304", "+33612345678"} {
		if orders.IsValidCIPhone(invalid) {
			t.Fatalf("devrait rejeter %q", invalid)
		}
	}
}
