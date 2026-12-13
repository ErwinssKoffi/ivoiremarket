package auth

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

type JWKSVerifier struct {
	jwksURL string
	issuer  string
	mu      sync.RWMutex
	keys    map[string]crypto.PublicKey
	expiry  time.Time
	client  *http.Client
}

type jwksPayload struct {
	Keys []struct {
		Kid string `json:"kid"`
		Kty string `json:"kty"`
		Alg string `json:"alg"`
		N   string `json:"n"`
		E   string `json:"e"`
		X   string `json:"x"`
		Y   string `json:"y"`
		Crv string `json:"crv"`
	} `json:"keys"`
}

func NewJWKSVerifier(jwksURL, issuer string) *JWKSVerifier {
	return &JWKSVerifier{
		jwksURL: jwksURL,
		issuer:  issuer,
		keys:    make(map[string]crypto.PublicKey),
		client:  &http.Client{Timeout: 5 * time.Second},
	}
}

func (v *JWKSVerifier) VerifyToken(ctx context.Context, rawToken string) (jwt.MapClaims, error) {
	token, err := jwt.Parse(rawToken, func(t *jwt.Token) (any, error) {
		switch t.Method.(type) {
		case *jwt.SigningMethodRSA, *jwt.SigningMethodECDSA:
		default:
			return nil, errors.New("méthode de signature JWT invalide")
		}
		kid, _ := t.Header["kid"].(string)
		return v.getKey(ctx, kid)
	}, jwt.WithIssuer(v.issuer), jwt.WithAudience("authenticated"), jwt.WithExpirationRequired())
	if err != nil || !token.Valid {
		return nil, errors.New("jeton d'authentification invalide ou expiré")
	}
	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return nil, errors.New("claims JWT invalides")
	}
	return claims, nil
}

func (v *JWKSVerifier) getKey(ctx context.Context, kid string) (crypto.PublicKey, error) {
	v.mu.RLock()
	if time.Now().Before(v.expiry) {
		if k, ok := v.keys[kid]; ok {
			v.mu.RUnlock()
			return k, nil
		}
	}
	v.mu.RUnlock()

	if err := v.refresh(ctx); err != nil {
		return nil, err
	}

	v.mu.RLock()
	defer v.mu.RUnlock()
	k, ok := v.keys[kid]
	if !ok {
		return nil, errors.New("clé JWKS introuvable")
	}
	return k, nil
}

func (v *JWKSVerifier) refresh(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, v.jwksURL, nil)
	if err != nil {
		return err
	}
	resp, err := v.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	var payload jwksPayload
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return err
	}

	fresh := make(map[string]crypto.PublicKey)
	for _, k := range payload.Keys {
		switch strings.ToUpper(k.Kty) {
		case "RSA":
			nb, err1 := base64.RawURLEncoding.DecodeString(k.N)
			eb, err2 := base64.RawURLEncoding.DecodeString(k.E)
			if err1 != nil || err2 != nil {
				continue
			}
			e := 0
			for _, b := range eb {
				e = e<<8 + int(b)
			}
			fresh[k.Kid] = &rsa.PublicKey{
				N: new(big.Int).SetBytes(nb),
				E: e,
			}
		case "EC":
			var curve elliptic.Curve
			switch k.Crv {
			case "P-256":
				curve = elliptic.P256()
			case "P-384":
				curve = elliptic.P384()
			case "P-521":
				curve = elliptic.P521()
			default:
				continue
			}
			xb, err1 := base64.RawURLEncoding.DecodeString(k.X)
			yb, err2 := base64.RawURLEncoding.DecodeString(k.Y)
			if err1 != nil || err2 != nil {
				continue
			}
			fresh[k.Kid] = &ecdsa.PublicKey{
				Curve: curve,
				X:     new(big.Int).SetBytes(xb),
				Y:     new(big.Int).SetBytes(yb),
			}
		}
	}

	v.mu.Lock()
	v.keys = fresh
	v.expiry = time.Now().Add(15 * time.Minute)
	v.mu.Unlock()
	return nil
}
