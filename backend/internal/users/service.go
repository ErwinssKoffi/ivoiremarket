package users

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

var (
	ErrNotConfigured = errors.New("Supabase Auth Admin non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)")
	ErrUserExists    = errors.New("un utilisateur avec cet email existe déjà")
	ErrInvalidInput  = errors.New("données utilisateur invalides")
	ErrUpstream      = errors.New("erreur de l'API Admin Supabase Auth")
)

// Client appelle l'API Admin Supabase Auth avec la clé service-role.
// La clé service-role ne quitte jamais le serveur : elle n'est ni journalisée,
// ni renvoyée dans les réponses HTTP.
type Client struct {
	SupabaseURL    string
	ServiceRoleKey string
	HTTPClient     *http.Client
}

func NewClient(supabaseURL, serviceRoleKey string) *Client {
	return &Client{
		SupabaseURL:    strings.TrimRight(strings.TrimSpace(supabaseURL), "/"),
		ServiceRoleKey: strings.TrimSpace(serviceRoleKey),
		HTTPClient:     &http.Client{Timeout: 15 * time.Second},
	}
}

// Configured indique si le client peut appeler l'API Admin Supabase Auth.
func (c *Client) Configured() bool {
	return c != nil && c.SupabaseURL != "" && c.ServiceRoleKey != ""
}

func (c *Client) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return http.DefaultClient
}

type createUserResponse struct {
	ID    string `json:"id"`
	Email string `json:"email"`
}

// CreateUser crée un utilisateur via l'API Admin Supabase Auth
// (POST /auth/v1/admin/users, email confirmé immédiatement) et retourne
// l'identifiant auth_user_id à stocker dans user_profiles.
func (c *Client) CreateUser(ctx context.Context, email, password, fullName string) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	email = strings.TrimSpace(strings.ToLower(email))
	if email == "" || !strings.Contains(email, "@") || strings.TrimSpace(password) == "" {
		return "", ErrInvalidInput
	}

	payload, err := json.Marshal(map[string]any{
		"email":         email,
		"password":      password,
		"email_confirm": true,
		"user_metadata": map[string]string{"full_name": strings.TrimSpace(fullName)},
	})
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}

	url := c.SupabaseURL + "/auth/v1/admin/users"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	req.Header.Set("apikey", c.ServiceRoleKey)
	req.Header.Set("Authorization", "Bearer "+c.ServiceRoleKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))

	if resp.StatusCode == http.StatusConflict || resp.StatusCode == http.StatusUnprocessableEntity {
		return "", ErrUserExists
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("%w: statut %d (%s)", ErrUpstream, resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var out createUserResponse
	if err := json.Unmarshal(body, &out); err != nil || strings.TrimSpace(out.ID) == "" {
		return "", fmt.Errorf("%w: réponse illisible de l'API Auth", ErrUpstream)
	}
	return out.ID, nil
}

// InviteUser envoie une invitation par email via l'API Admin Supabase Auth
// (POST /auth/v1/invite). L'utilisateur ne reçoit un auth_user_id qu'après
// création de l’invitation ; son identifiant permet d’attribuer un rôle local.
func (c *Client) InviteUser(ctx context.Context, email, fullName string) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	email = strings.TrimSpace(strings.ToLower(email))
	if email == "" || !strings.Contains(email, "@") {
		return "", ErrInvalidInput
	}

	payload, err := json.Marshal(map[string]any{
		"email": email,
		"data":  map[string]string{"full_name": strings.TrimSpace(fullName)},
	})
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}

	url := c.SupabaseURL + "/auth/v1/invite"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	req.Header.Set("apikey", c.ServiceRoleKey)
	req.Header.Set("Authorization", "Bearer "+c.ServiceRoleKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))
	if resp.StatusCode == http.StatusConflict || resp.StatusCode == http.StatusUnprocessableEntity {
		return "", ErrUserExists
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("%w: statut %d (%s)", ErrUpstream, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var out createUserResponse
	if err := json.Unmarshal(body, &out); err != nil || strings.TrimSpace(out.ID) == "" {
		return "", fmt.Errorf("%w: réponse d'invitation illisible", ErrUpstream)
	}
	return out.ID, nil
}
