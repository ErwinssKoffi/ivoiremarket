package handlers

import (
	"context"
	"crypto/hmac"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
)

const (
	CustomerSessionCookie = "im_customer_session"
	customerSessionTTL    = 7 * 24 * time.Hour
	customerLockoutWindow = 15 * time.Minute
	customerMaxFailures   = 5
	pbkdf2Iterations      = 210_000
	pbkdf2KeyLen          = 32
)

type customerCtxKeyType string

const customerCtxKey customerCtxKeyType = "ivoiremarche_customer"

type CustomerAccount struct {
	ID              uuid.UUID  `json:"id"`
	CustomerID      uuid.UUID  `json:"customer_id"`
	FirstName       string     `json:"first_name"`
	LastName        string     `json:"last_name"`
	FullName        string     `json:"full_name"`
	Email           string     `json:"email"`
	Phone           string     `json:"phone"`
	DefaultZoneID   *uuid.UUID `json:"default_zone_id"`
	DefaultAddress  string     `json:"default_address"`
	DefaultLandmark string     `json:"default_landmark"`
	CreatedAt       string     `json:"created_at"`
}

type customerTokenPayload struct {
	Sub string `json:"sub"`
	Typ string `json:"typ"`
	Iat int64  `json:"iat"`
	Exp int64  `json:"exp"`
	Jti string `json:"jti"`
}

type lockoutEntry struct {
	count       int
	lockedUntil time.Time
	windowStart time.Time
}

type CustomerAuthHandler struct {
	pool      *pgxpool.Pool
	secret    []byte
	isProd    bool
	dummyHash string

	mu       sync.Mutex
	revoked  map[string]time.Time
	failures map[string]*lockoutEntry
}

func NewCustomerAuthHandler(pool *pgxpool.Pool, secret string, isProd bool) *CustomerAuthHandler {
	sec := []byte(strings.TrimSpace(secret))
	if len(sec) == 0 {
		buf := make([]byte, 32)
		_, _ = rand.Read(buf)
		sec = buf
	}
	dummySeed := make([]byte, 24)
	_, _ = rand.Read(dummySeed)
	dummyHash, _ := hashCustomerPassword(hex.EncodeToString(dummySeed))

	return &CustomerAuthHandler{
		pool:      pool,
		secret:    sec,
		isProd:    isProd,
		dummyHash: dummyHash,
		revoked:   make(map[string]time.Time),
		failures:  make(map[string]*lockoutEntry),
	}
}

func CustomerFromContext(ctx context.Context) (*CustomerAccount, bool) {
	c, ok := ctx.Value(customerCtxKey).(*CustomerAccount)
	return c, ok && c != nil
}

func validateCustomerPassword(password string) string {
	if len(password) < 8 {
		return "Le mot de passe doit contenir au moins 8 caractères."
	}
	if len(password) > 128 {
		return "Le mot de passe ne doit pas dépasser 128 caractères."
	}
	hasLetter := false
	hasDigit := false
	for _, r := range password {
		if unicode.IsLetter(r) {
			hasLetter = true
		}
		if unicode.IsDigit(r) {
			hasDigit = true
		}
	}
	if !hasLetter || !hasDigit {
		return "Le mot de passe doit contenir au moins une lettre et un chiffre."
	}
	return ""
}

func hashCustomerPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	dk, err := pbkdf2.Key(sha256.New, password, salt, pbkdf2Iterations, pbkdf2KeyLen)
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("pbkdf2_sha256$%d$%s$%s", pbkdf2Iterations, hex.EncodeToString(salt), hex.EncodeToString(dk)), nil
}

func verifyCustomerPassword(password, stored string) bool {
	parts := strings.Split(stored, "$")
	if len(parts) != 4 || parts[0] != "pbkdf2_sha256" {
		return false
	}
	iter, err := strconv.Atoi(parts[1])
	if err != nil || iter < 10_000 || iter > 2_000_000 {
		return false
	}
	salt, err := hex.DecodeString(parts[2])
	if err != nil || len(salt) == 0 {
		return false
	}
	expected, err := hex.DecodeString(parts[3])
	if err != nil || len(expected) == 0 {
		return false
	}
	actual, err := pbkdf2.Key(sha256.New, password, salt, iter, len(expected))
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(actual, expected) == 1
}

func (h *CustomerAuthHandler) verifyPasswordConstantTime(password, stored string) bool {
	if !strings.HasPrefix(stored, "pbkdf2_sha256$") {
		_ = verifyCustomerPassword(password, h.dummyHash)
		return false
	}
	return verifyCustomerPassword(password, stored)
}

func (h *CustomerAuthHandler) signToken(accountID uuid.UUID) (string, error) {
	now := time.Now()
	payloadBytes, err := json.Marshal(customerTokenPayload{
		Sub: accountID.String(),
		Typ: "customer",
		Iat: now.UnixMilli(),
		Exp: now.Add(customerSessionTTL).UnixMilli(),
		Jti: uuid.NewString(),
	})
	if err != nil {
		return "", err
	}
	enc := base64.RawURLEncoding.EncodeToString(payloadBytes)
	mac := hmac.New(sha256.New, h.secret)
	_, _ = mac.Write([]byte(enc))
	sig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	return enc + "." + sig, nil
}

func (h *CustomerAuthHandler) verifyToken(token string) (*customerTokenPayload, bool) {
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return nil, false
	}
	enc, sig := parts[0], parts[1]
	mac := hmac.New(sha256.New, h.secret)
	_, _ = mac.Write([]byte(enc))
	expectedSig := base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
	if subtle.ConstantTimeCompare([]byte(sig), []byte(expectedSig)) != 1 {
		return nil, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(enc)
	if err != nil {
		return nil, false
	}
	var p customerTokenPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, false
	}
	if p.Typ != "customer" || p.Sub == "" || p.Jti == "" || time.Now().UnixMilli() > p.Exp {
		return nil, false
	}
	h.mu.Lock()
	_, isRevoked := h.revoked[p.Jti]
	h.mu.Unlock()
	if isRevoked {
		return nil, false
	}
	return &p, true
}

func (h *CustomerAuthHandler) revokeJTI(jti string, expMilli int64) {
	now := time.Now()
	h.mu.Lock()
	for k, exp := range h.revoked {
		if now.After(exp) {
			delete(h.revoked, k)
		}
	}
	h.revoked[jti] = time.UnixMilli(expMilli)
	h.mu.Unlock()
}

func (h *CustomerAuthHandler) checkLockout(key string) (bool, int) {
	now := time.Now()
	h.mu.Lock()
	defer h.mu.Unlock()
	entry, ok := h.failures[key]
	if !ok {
		return false, 0
	}
	if entry.lockedUntil.After(now) {
		return true, int(time.Until(entry.lockedUntil).Seconds()) + 1
	}
	if now.Sub(entry.windowStart) > customerLockoutWindow {
		delete(h.failures, key)
	}
	return false, 0
}

func (h *CustomerAuthHandler) recordFailure(key string) {
	now := time.Now()
	h.mu.Lock()
	defer h.mu.Unlock()
	entry, ok := h.failures[key]
	if !ok || now.Sub(entry.windowStart) > customerLockoutWindow {
		h.failures[key] = &lockoutEntry{count: 1, windowStart: now}
		return
	}
	entry.count++
	if entry.count >= customerMaxFailures {
		entry.lockedUntil = now.Add(customerLockoutWindow)
	}
}

func (h *CustomerAuthHandler) clearFailures(key string) {
	h.mu.Lock()
	delete(h.failures, key)
	h.mu.Unlock()
}

func (h *CustomerAuthHandler) isSecureRequest(r *http.Request) bool {
	return h.isProd || r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (h *CustomerAuthHandler) setSessionCookie(w http.ResponseWriter, r *http.Request, token string) {
	http.SetCookie(w, &http.Cookie{
		Name:     CustomerSessionCookie,
		Value:    token,
		Path:     "/api/v1",
		MaxAge:   int(customerSessionTTL.Seconds()),
		HttpOnly: true,
		Secure:   h.isSecureRequest(r),
		SameSite: http.SameSiteStrictMode,
	})
}

func (h *CustomerAuthHandler) clearSessionCookie(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{
		Name:     CustomerSessionCookie,
		Value:    "",
		Path:     "/api/v1",
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   h.isSecureRequest(r),
		SameSite: http.SameSiteStrictMode,
	})
}

func setNoStoreHeaders(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
	w.Header().Set("Pragma", "no-cache")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
}

func extractCustomerToken(r *http.Request) (token string, usingCookie bool) {
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(authHeader, "Bearer ") {
		if t := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer ")); t != "" {
			return t, false
		}
	}
	if c, err := r.Cookie(CustomerSessionCookie); err == nil && strings.TrimSpace(c.Value) != "" {
		return strings.TrimSpace(c.Value), true
	}
	return "", false
}

func validateCookieCSRF(r *http.Request) bool {
	switch r.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return true
	}
	if r.Header.Get("X-Requested-With") != "XMLHttpRequest" {
		return false
	}
	if origin := strings.TrimSpace(r.Header.Get("Origin")); origin != "" && r.Host != "" {
		u, err := url.Parse(origin)
		if err != nil || !strings.EqualFold(u.Host, r.Host) {
			return false
		}
	}
	return true
}

func (h *CustomerAuthHandler) loadAccountByID(ctx context.Context, accountID uuid.UUID) (*CustomerAccount, error) {
	if h.pool == nil {
		return nil, errors.New("base de données non configurée")
	}
	var acc CustomerAccount
	var active bool
	var createdAt time.Time
	err := h.pool.QueryRow(ctx, `
		SELECT id, customer_id, first_name, last_name, email, phone_normalized,
		       default_zone_id, default_address, default_landmark, is_active, created_at
		FROM customer_accounts WHERE id = $1
	`, accountID).Scan(
		&acc.ID, &acc.CustomerID, &acc.FirstName, &acc.LastName, &acc.Email, &acc.Phone,
		&acc.DefaultZoneID, &acc.DefaultAddress, &acc.DefaultLandmark, &active, &createdAt,
	)
	if err != nil {
		return nil, err
	}
	if !active {
		return nil, pgx.ErrNoRows
	}
	acc.FullName = strings.TrimSpace(acc.FirstName + " " + acc.LastName)
	acc.CreatedAt = createdAt.UTC().Format(time.RFC3339)
	return &acc, nil
}

// RequireCustomerAuth protège les routes client et POST /api/v1/orders.
func (h *CustomerAuthHandler) RequireCustomerAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		setNoStoreHeaders(w)
		token, usingCookie := extractCustomerToken(r)
		if token == "" {
			response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Veuillez vous connecter ou créer un compte client avant de continuer.")
			return
		}
		if usingCookie && !validateCookieCSRF(r) {
			response.Error(w, r, http.StatusForbidden, "CSRF_VALIDATION_FAILED", "Requête refusée par la protection CSRF.")
			return
		}
		payload, ok := h.verifyToken(token)
		if !ok {
			if usingCookie {
				h.clearSessionCookie(w, r)
			}
			response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Votre session client a expiré. Veuillez vous reconnecter.")
			return
		}
		accountID, err := uuid.Parse(payload.Sub)
		if err != nil {
			response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Session client invalide.")
			return
		}
		if h.pool == nil {
			response.Error(w, r, http.StatusServiceUnavailable, "DB_UNCONFIGURED", "Base de données non configurée")
			return
		}
		acc, err := h.loadAccountByID(r.Context(), accountID)
		if err != nil {
			if usingCookie {
				h.clearSessionCookie(w, r)
			}
			response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Compte client introuvable ou désactivé.")
			return
		}
		ctx := context.WithValue(r.Context(), customerCtxKey, acc)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func (h *CustomerAuthHandler) Register(w http.ResponseWriter, r *http.Request) {
	setNoStoreHeaders(w)
	if h.pool == nil {
		response.Error(w, r, http.StatusServiceUnavailable, "DB_UNCONFIGURED", "Base de données non configurée")
		return
	}
	var body struct {
		FirstName       string  `json:"first_name"`
		LastName        string  `json:"last_name"`
		Email           string  `json:"email"`
		Phone           string  `json:"phone"`
		Password        string  `json:"password"`
		DefaultZoneID   *string `json:"default_zone_id"`
		DefaultAddress  string  `json:"default_address"`
		DefaultLandmark string  `json:"default_landmark"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_JSON", "Format JSON invalide")
		return
	}
	firstName := strings.TrimSpace(body.FirstName)
	lastName := strings.TrimSpace(body.LastName)
	emailNorm := strings.ToLower(strings.TrimSpace(body.Email))
	if len([]rune(firstName)) < 2 || len([]rune(firstName)) > 80 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Veuillez saisir votre prénom (2 caractères min.).")
		return
	}
	if len([]rune(lastName)) < 2 || len([]rune(lastName)) > 80 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Veuillez saisir votre nom (2 caractères min.).")
		return
	}
	if addr, err := mail.ParseAddress(emailNorm); err != nil || !strings.EqualFold(addr.Address, emailNorm) || len(emailNorm) > 160 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Adresse e-mail invalide.")
		return
	}
	if !orders.IsValidCIPhone(body.Phone) {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Numéro ivoirien invalide : 10 chiffres (01, 05, 07, 21, 25, 27) ou +225 requis.")
		return
	}
	if pwdErr := validateCustomerPassword(body.Password); pwdErr != "" {
		response.Error(w, r, http.StatusBadRequest, "WEAK_PASSWORD", pwdErr)
		return
	}

	phoneNorm := orders.NormalizePhone(body.Phone)
	fullName := strings.TrimSpace(firstName + " " + lastName)

	var zoneID *uuid.UUID
	zoneCity := "Abidjan"
	zoneNeighborhood := ""
	if body.DefaultZoneID != nil && strings.TrimSpace(*body.DefaultZoneID) != "" {
		parsedZone, err := uuid.Parse(strings.TrimSpace(*body.DefaultZoneID))
		if err != nil {
			response.Error(w, r, http.StatusBadRequest, "INVALID_ZONE", "Zone de livraison sélectionnée invalide.")
			return
		}
		if err := h.pool.QueryRow(r.Context(), `SELECT city, neighborhood FROM delivery_zones WHERE id = $1 AND is_active = TRUE`, parsedZone).Scan(&zoneCity, &zoneNeighborhood); err != nil {
			response.Error(w, r, http.StatusBadRequest, "INVALID_ZONE", "Zone de livraison sélectionnée invalide.")
			return
		}
		zoneID = &parsedZone
	}

	passwordHash, err := hashCustomerPassword(body.Password)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "REGISTER_ERROR", "Erreur lors de la sécurisation du mot de passe.")
		return
	}

	tx, err := h.pool.BeginTx(r.Context(), pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "REGISTER_ERROR", "Impossible de créer le compte client.")
		return
	}
	defer tx.Rollback(r.Context())

	var exists bool
	_ = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM customer_accounts WHERE email = $1)`, emailNorm).Scan(&exists)
	if exists {
		response.Error(w, r, http.StatusConflict, "EMAIL_ALREADY_USED", "Un compte client existe déjà avec cette adresse e-mail.")
		return
	}
	_ = tx.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM customer_accounts WHERE phone_normalized = $1)`, phoneNorm).Scan(&exists)
	if exists {
		response.Error(w, r, http.StatusConflict, "PHONE_ALREADY_USED", "Un compte client existe déjà avec ce numéro de téléphone.")
		return
	}

	var customerID uuid.UUID
	err = tx.QueryRow(r.Context(), `
		INSERT INTO customers (full_name, phone_normalized, city, neighborhood)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (phone_normalized) DO UPDATE
		SET full_name = EXCLUDED.full_name,
		    city = CASE WHEN EXCLUDED.city <> '' THEN EXCLUDED.city ELSE customers.city END,
		    neighborhood = CASE WHEN EXCLUDED.neighborhood <> '' THEN EXCLUDED.neighborhood ELSE customers.neighborhood END,
		    updated_at = NOW()
		RETURNING id
	`, fullName, phoneNorm, zoneCity, zoneNeighborhood).Scan(&customerID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "REGISTER_ERROR", "Impossible de créer la fiche client.")
		return
	}

	var accountID uuid.UUID
	err = tx.QueryRow(r.Context(), `
		INSERT INTO customer_accounts (
			customer_id, first_name, last_name, email, phone_normalized,
			password_hash, default_zone_id, default_address, default_landmark,
			is_active, last_login_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, NOW())
		RETURNING id
	`, customerID, firstName, lastName, emailNorm, phoneNorm, passwordHash, zoneID, strings.TrimSpace(body.DefaultAddress), strings.TrimSpace(body.DefaultLandmark)).Scan(&accountID)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			response.Error(w, r, http.StatusConflict, "ACCOUNT_ALREADY_EXISTS", "Un compte client existe déjà avec cet e-mail ou ce numéro.")
			return
		}
		response.Error(w, r, http.StatusInternalServerError, "REGISTER_ERROR", "Impossible de créer le compte client.")
		return
	}

	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "REGISTER_ERROR", "Impossible de finaliser l'inscription.")
		return
	}

	acc, err := h.loadAccountByID(r.Context(), accountID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "ACCOUNT_CREATION_ERROR", "Impossible de charger le compte créé.")
		return
	}
	token, err := h.signToken(accountID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TOKEN_ERROR", "Impossible de créer la session.")
		return
	}
	h.setSessionCookie(w, r, token)
	response.JSON(w, r, http.StatusCreated, map[string]any{
		"token":    token,
		"customer": acc,
	}, "Compte client créé avec succès")
}

func (h *CustomerAuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	setNoStoreHeaders(w)
	if h.pool == nil {
		response.Error(w, r, http.StatusServiceUnavailable, "DB_UNCONFIGURED", "Base de données non configurée")
		return
	}
	var body struct {
		Identifier string `json:"identifier"`
		Email      string `json:"email"`
		Phone      string `json:"phone"`
		Password   string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_JSON", "Format JSON invalide")
		return
	}
	rawID := strings.TrimSpace(body.Identifier)
	if rawID == "" {
		rawID = strings.TrimSpace(body.Email)
	}
	if rawID == "" {
		rawID = strings.TrimSpace(body.Phone)
	}
	if len(rawID) < 3 || body.Password == "" {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Identifiant et mot de passe requis.")
		return
	}

	isEmail := strings.Contains(rawID, "@")
	lookup := strings.ToLower(rawID)
	if !isEmail {
		lookup = orders.NormalizePhone(rawID)
	}
	lockKey := "customer:" + lookup
	if locked, retrySec := h.checkLockout(lockKey); locked {
		w.Header().Set("Retry-After", strconv.Itoa(retrySec))
		mins := (retrySec + 59) / 60
		response.Error(w, r, http.StatusTooManyRequests, "ACCOUNT_LOCKED", fmt.Sprintf("Trop de tentatives échouées. Réessayez dans %d minute(s).", mins))
		return
	}

	query := `SELECT id, password_hash, is_active FROM customer_accounts WHERE phone_normalized = $1`
	if isEmail {
		query = `SELECT id, password_hash, is_active FROM customer_accounts WHERE email = $1`
	}
	var accountID uuid.UUID
	var storedHash string
	var active bool
	err := h.pool.QueryRow(r.Context(), query, lookup).Scan(&accountID, &storedHash, &active)
	valid := h.verifyPasswordConstantTime(body.Password, storedHash)
	if err != nil || !valid || !active {
		h.recordFailure(lockKey)
		response.Error(w, r, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Identifiant ou mot de passe incorrect.")
		return
	}

	h.clearFailures(lockKey)
	_, _ = h.pool.Exec(r.Context(), `UPDATE customer_accounts SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`, accountID)

	acc, err := h.loadAccountByID(r.Context(), accountID)
	if err != nil {
		response.Error(w, r, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Compte client indisponible.")
		return
	}
	token, err := h.signToken(accountID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "TOKEN_ERROR", "Impossible de créer la session.")
		return
	}
	h.setSessionCookie(w, r, token)
	response.JSON(w, r, http.StatusOK, map[string]any{
		"token":    token,
		"customer": acc,
	}, "Connexion réussie")
}

func (h *CustomerAuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	setNoStoreHeaders(w)
	if token, _ := extractCustomerToken(r); token != "" {
		if payload, ok := h.verifyToken(token); ok {
			h.revokeJTI(payload.Jti, payload.Exp)
		}
	}
	h.clearSessionCookie(w, r)
	response.JSON(w, r, http.StatusOK, map[string]bool{"logged_out": true}, "Déconnexion effectuée")
}

func (h *CustomerAuthHandler) Me(w http.ResponseWriter, r *http.Request) {
	acc, ok := CustomerFromContext(r.Context())
	if !ok {
		response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Authentification requise.")
		return
	}
	response.JSON(w, r, http.StatusOK, acc, "")
}

func (h *CustomerAuthHandler) UpdateMe(w http.ResponseWriter, r *http.Request) {
	acc, ok := CustomerFromContext(r.Context())
	if !ok {
		response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Authentification requise.")
		return
	}
	var body struct {
		FirstName       string  `json:"first_name"`
		LastName        string  `json:"last_name"`
		DefaultZoneID   *string `json:"default_zone_id"`
		DefaultAddress  string  `json:"default_address"`
		DefaultLandmark string  `json:"default_landmark"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, http.StatusBadRequest, "INVALID_JSON", "Format JSON invalide")
		return
	}
	firstName := strings.TrimSpace(body.FirstName)
	lastName := strings.TrimSpace(body.LastName)
	if len([]rune(firstName)) < 2 || len([]rune(lastName)) < 2 {
		response.Error(w, r, http.StatusBadRequest, "VALIDATION_ERROR", "Prénom et nom requis (2 caractères min.).")
		return
	}

	var zoneID *uuid.UUID
	var zoneCity, zoneNeighborhood string
	if body.DefaultZoneID != nil && strings.TrimSpace(*body.DefaultZoneID) != "" {
		parsedZone, err := uuid.Parse(strings.TrimSpace(*body.DefaultZoneID))
		if err != nil {
			response.Error(w, r, http.StatusBadRequest, "INVALID_ZONE", "Zone de livraison invalide.")
			return
		}
		if err := h.pool.QueryRow(r.Context(), `SELECT city, neighborhood FROM delivery_zones WHERE id = $1 AND is_active = TRUE`, parsedZone).Scan(&zoneCity, &zoneNeighborhood); err != nil {
			response.Error(w, r, http.StatusBadRequest, "INVALID_ZONE", "Zone de livraison invalide.")
			return
		}
		zoneID = &parsedZone
	}

	tx, err := h.pool.BeginTx(r.Context(), pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Erreur lors de la mise à jour.")
		return
	}
	defer tx.Rollback(r.Context())

	_, err = tx.Exec(r.Context(), `
		UPDATE customer_accounts
		SET first_name = $1, last_name = $2, default_zone_id = $3,
		    default_address = $4, default_landmark = $5, updated_at = NOW()
		WHERE id = $6
	`, firstName, lastName, zoneID, strings.TrimSpace(body.DefaultAddress), strings.TrimSpace(body.DefaultLandmark), acc.ID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Erreur lors de la mise à jour.")
		return
	}
	_, err = tx.Exec(r.Context(), `
		UPDATE customers
		SET full_name = $1,
		    city = CASE WHEN $2 <> '' THEN $2 ELSE city END,
		    neighborhood = CASE WHEN $3 <> '' THEN $3 ELSE neighborhood END,
		    updated_at = NOW()
		WHERE id = $4
	`, strings.TrimSpace(firstName+" "+lastName), zoneCity, zoneNeighborhood, acc.CustomerID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Erreur lors de la mise à jour.")
		return
	}
	if err := tx.Commit(r.Context()); err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Erreur lors de la mise à jour.")
		return
	}

	updated, err := h.loadAccountByID(r.Context(), acc.ID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "UPDATE_ERROR", "Profil mis à jour mais rechargement impossible.")
		return
	}
	response.JSON(w, r, http.StatusOK, updated, "Profil mis à jour")
}

func (h *CustomerAuthHandler) ListOrders(w http.ResponseWriter, r *http.Request) {
	acc, ok := CustomerFromContext(r.Context())
	if !ok {
		response.Error(w, r, http.StatusUnauthorized, "CUSTOMER_AUTH_REQUIRED", "Authentification requise.")
		return
	}
	rows, err := h.pool.Query(r.Context(), `
		SELECT o.id, o.order_number, o.customer_name, o.customer_phone,
		       o.delivery_city, o.delivery_commune, o.delivery_neighborhood,
		       o.delivery_address, o.delivery_landmark,
		       o.subtotal_xof, o.delivery_fee_xof, o.total_xof,
		       o.status, o.payment_method, o.payment_status, o.created_at,
		       (SELECT COALESCE(SUM(oi.quantity), 0) FROM order_items oi WHERE oi.order_id = o.id) AS items_count
		FROM orders o
		WHERE o.customer_id = $1
		ORDER BY o.created_at DESC
		LIMIT 50
	`, acc.CustomerID)
	if err != nil {
		response.Error(w, r, http.StatusInternalServerError, "ORDERS_FETCH_ERROR", "Impossible de charger vos commandes.")
		return
	}
	defer rows.Close()

	type customerOrderDTO struct {
		ID                   string `json:"id"`
		OrderNumber          string `json:"order_number"`
		CustomerName         string `json:"customer_name"`
		CustomerPhone        string `json:"customer_phone"`
		DeliveryCity         string `json:"delivery_city"`
		DeliveryCommune      string `json:"delivery_commune"`
		DeliveryNeighborhood string `json:"delivery_neighborhood"`
		DeliveryAddress      string `json:"delivery_address"`
		DeliveryLandmark     string `json:"delivery_landmark"`
		SubtotalXOF          int64  `json:"subtotal_xof"`
		DeliveryFeeXOF       int64  `json:"delivery_fee_xof"`
		TotalXOF             int64  `json:"total_xof"`
		Status               string `json:"status"`
		PaymentMethod        string `json:"payment_method"`
		PaymentStatus        string `json:"payment_status"`
		ItemsCount           int64  `json:"items_count"`
		CreatedAt            string `json:"created_at"`
	}

	out := make([]customerOrderDTO, 0)
	for rows.Next() {
		var o customerOrderDTO
		var createdAt time.Time
		if err := rows.Scan(
			&o.ID, &o.OrderNumber, &o.CustomerName, &o.CustomerPhone,
			&o.DeliveryCity, &o.DeliveryCommune, &o.DeliveryNeighborhood,
			&o.DeliveryAddress, &o.DeliveryLandmark,
			&o.SubtotalXOF, &o.DeliveryFeeXOF, &o.TotalXOF,
			&o.Status, &o.PaymentMethod, &o.PaymentStatus, &createdAt, &o.ItemsCount,
		); err == nil {
			o.CreatedAt = createdAt.UTC().Format(time.RFC3339)
			out = append(out, o)
		}
	}
	response.JSON(w, r, http.StatusOK, out, "")
}
