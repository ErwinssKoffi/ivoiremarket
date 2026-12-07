package users

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCreateUserSendsAdminRequest(t *testing.T) {
	var gotPath, gotAuth, gotAPIKey string
	var payload map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		gotAuth = r.Header.Get("Authorization")
		gotAPIKey = r.Header.Get("apikey")
		body, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(body, &payload)
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"id":"11111111-1111-1111-1111-111111111111","email":"collab@example.com"}`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "service-role-secret")
	id, err := c.CreateUser(context.Background(), "Collab@Example.com", "MotDePasse123!", "Awa Diallo")
	if err != nil {
		t.Fatalf("CreateUser mock échoué: %v", err)
	}
	if id != "11111111-1111-1111-1111-111111111111" {
		t.Fatalf("id inattendu: %q", id)
	}
	if gotPath != "/auth/v1/admin/users" {
		t.Fatalf("chemin inattendu: %q", gotPath)
	}
	if gotAuth != "Bearer service-role-secret" || gotAPIKey != "service-role-secret" {
		t.Fatalf("en-têtes service-role incorrects: %q / %q", gotAuth, gotAPIKey)
	}
	if payload["email"] != "collab@example.com" {
		t.Fatalf("email doit être normalisé en minuscules: %v", payload["email"])
	}
	if payload["email_confirm"] != true {
		t.Fatalf("email_confirm doit être true: %v", payload["email_confirm"])
	}
	if _, ok := payload["password"]; !ok {
		t.Fatal("le mot de passe doit être transmis à l'API Admin")
	}
}

func TestCreateUserMapsConflictToErrUserExists(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusConflict)
		_, _ = w.Write([]byte(`{"msg":"User already registered"}`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "key")
	if _, err := c.CreateUser(context.Background(), "a@b.com", "MotDePasse123!", "Test"); !errors.Is(err, ErrUserExists) {
		t.Fatalf("409 doit donner ErrUserExists, reçu %v", err)
	}
}

func TestCreateUserValidatesInputLocally(t *testing.T) {
	c := NewClient("https://example.supabase.co", "key")
	if _, err := c.CreateUser(context.Background(), "pas-un-email", "MotDePasse123!", "Test"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("email invalide doit donner ErrInvalidInput, reçu %v", err)
	}
	if _, err := c.CreateUser(context.Background(), "a@b.com", "", "Test"); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("mot de passe vide doit donner ErrInvalidInput, reçu %v", err)
	}
}

func TestNotConfigured(t *testing.T) {
	c := NewClient("", "")
	if c.Configured() {
		t.Fatal("client sans URL/clé ne doit pas être configuré")
	}
	if _, err := c.CreateUser(context.Background(), "a@b.com", "MotDePasse123!", "Test"); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("doit donner ErrNotConfigured, reçu %v", err)
	}
	if _, err := c.InviteUser(context.Background(), "a@b.com", "Test"); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("invite doit donner ErrNotConfigured, reçu %v", err)
	}
}

func TestInviteUserSendsInviteRequest(t *testing.T) {
	var gotPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"11111111-1111-1111-1111-111111111111"}`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "key")
	if _, err := c.InviteUser(context.Background(), "invite@example.com", "Test"); err != nil {
		t.Fatalf("InviteUser mock échoué: %v", err)
	}
	if gotPath != "/auth/v1/invite" {
		t.Fatalf("chemin inattendu: %q", gotPath)
	}
	if !strings.Contains(gotPath, "invite") {
		t.Fatalf("chemin invite inattendu: %q", gotPath)
	}
}
