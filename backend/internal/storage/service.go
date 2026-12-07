package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"
)

// Buckets Supabase Storage autorisés (créés par supabase/migrations/00002).
var AllowedBuckets = []string{"product-images", "category-images", "banner-images"}

// Types MIME image autorisés (alignés sur allowed_mime_types des buckets).
var AllowedMIME = []string{"image/jpeg", "image/png", "image/webp"}

var (
	ErrNotConfigured  = errors.New("stockage Supabase non configuré (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY manquants)")
	ErrInvalidBucket  = errors.New("bucket de stockage invalide")
	ErrInvalidType    = errors.New("type de fichier non autorisé (JPEG, PNG ou WebP uniquement)")
	ErrTooLarge       = errors.New("fichier trop volumineux pour ce bucket")
	ErrInvalidPath    = errors.New("chemin d'objet invalide")
	ErrUpstream       = errors.New("erreur du service de stockage Supabase")
	ErrEmptyFile      = errors.New("fichier vide")
)

// MaxBytes retourne la taille maximale acceptée pour un bucket
// (alignée sur file_size_limit de supabase/migrations/00002).
func MaxBytes(bucket string) int64 {
	switch bucket {
	case "banner-images":
		return 8 * 1024 * 1024 // 8 MiB
	case "product-images", "category-images":
		return 5 * 1024 * 1024 // 5 MiB
	default:
		return 0
	}
}

// IsAllowedBucket indique si le bucket fait partie de la liste autorisée.
func IsAllowedBucket(bucket string) bool {
	for _, b := range AllowedBuckets {
		if b == bucket {
			return true
		}
	}
	return false
}

// IsAllowedMIME indique si le type MIME fait partie de la liste autorisée.
func IsAllowedMIME(mime string) bool {
	for _, m := range AllowedMIME {
		if m == mime {
			return true
		}
	}
	return false
}

// SniffContentType détecte le type réel du fichier à partir de ses octets
// (ne fait jamais confiance à l'en-tête Content-Type fourni par le client).
func SniffContentType(data []byte) string {
	if len(data) == 0 {
		return ""
	}
	return http.DetectContentType(data)
}

// ExtensionForMIME retourne l'extension canonique d'un type MIME autorisé.
func ExtensionForMIME(mime string) string {
	switch mime {
	case "image/jpeg":
		return ".jpg"
	case "image/png":
		return ".png"
	case "image/webp":
		return ".webp"
	default:
		return ""
	}
}

// Validate vérifie bucket, type détecté et taille avant tout envoi.
func Validate(bucket, detectedMIME string, size int64) error {
	if !IsAllowedBucket(bucket) {
		return ErrInvalidBucket
	}
	if size <= 0 {
		return ErrEmptyFile
	}
	if size > MaxBytes(bucket) {
		return ErrTooLarge
	}
	if !IsAllowedMIME(detectedMIME) {
		return ErrInvalidType
	}
	return nil
}

// SanitizePrefix nettoie un préfixe de dossier (ex: "products", "categories/hero").
// Les segments "." / ".." et les caractères dangereux sont rejetés.
func SanitizePrefix(prefix string) (string, error) {
	prefix = strings.Trim(strings.TrimSpace(prefix), "/")
	if prefix == "" {
		return "", nil
	}
	parts := strings.Split(prefix, "/")
	clean := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p == "" || p == "." || p == ".." {
			return "", ErrInvalidPath
		}
		for _, r := range p {
			if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_' || r == '.') {
				return "", ErrInvalidPath
			}
		}
		clean = append(clean, p)
	}
	return strings.Join(clean, "/"), nil
}

// BuildObjectPath génère un chemin d'objet unique et sûr :
// {prefix}/{uuid}{ext}. L'extension est dérivée du type détecté, jamais du nom de fichier.
func BuildObjectPath(prefix, detectedMIME string) (string, error) {
	ext := ExtensionForMIME(detectedMIME)
	if ext == "" {
		return "", ErrInvalidType
	}
	cleanPrefix, err := SanitizePrefix(prefix)
	if err != nil {
		return "", err
	}
	name := uuid.NewString() + ext
	if cleanPrefix == "" {
		return name, nil
	}
	return path.Join(cleanPrefix, name), nil
}

// ValidateObjectPath vérifie qu'un chemin de suppression reste dans le bucket
// (pas de "..", pas de chemin absolu, pas de backslash).
func ValidateObjectPath(objectPath string) error {
	objectPath = strings.TrimSpace(objectPath)
	if objectPath == "" || strings.HasPrefix(objectPath, "/") || strings.Contains(objectPath, "\\") {
		return ErrInvalidPath
	}
	for _, seg := range strings.Split(objectPath, "/") {
		if seg == "" || seg == "." || seg == ".." {
			return ErrInvalidPath
		}
		for _, r := range seg {
			if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_' || r == '.') {
				return ErrInvalidPath
			}
		}
	}
	return nil
}

// Client gère l'upload et la suppression sécurisée des médias vers Supabase Storage.
// Aucun fichier n'est jamais stocké sur le disque local du serveur.
type Client struct {
	SupabaseURL    string
	ServiceRoleKey string
	DefaultBucket  string
	HTTPClient     *http.Client
}

func NewClient(supabaseURL, serviceRoleKey, defaultBucket string) *Client {
	return &Client{
		SupabaseURL:    strings.TrimRight(strings.TrimSpace(supabaseURL), "/"),
		ServiceRoleKey: strings.TrimSpace(serviceRoleKey),
		DefaultBucket:  defaultBucket,
		HTTPClient:     &http.Client{Timeout: 30 * time.Second},
	}
}

// Configured indique si le client peut appeler Supabase Storage.
func (c *Client) Configured() bool {
	return c != nil && c.SupabaseURL != "" && c.ServiceRoleKey != ""
}

// PublicURL construit l'URL publique d'un objet dans un bucket public.
func (c *Client) PublicURL(bucket, objectPath string) string {
	return fmt.Sprintf("%s/storage/v1/object/public/%s/%s", c.SupabaseURL, bucket, objectPath)
}

func (c *Client) httpClient() *http.Client {
	if c.HTTPClient != nil {
		return c.HTTPClient
	}
	return http.DefaultClient
}

// Upload envoie les octets validés vers Supabase Storage et retourne l'URL publique.
// Le type MIME doit déjà avoir été détecté via SniffContentType ; Validate est
// ré-exécuté ici en défense de défense (défense en profondeur).
func (c *Client) Upload(ctx context.Context, bucket, objectPath, detectedMIME string, data []byte) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	if err := Validate(bucket, detectedMIME, int64(len(data))); err != nil {
		return "", err
	}
	if SniffContentType(data) != detectedMIME {
		return "", ErrInvalidType
	}
	if err := ValidateObjectPath(objectPath); err != nil {
		return "", err
	}

	url := fmt.Sprintf("%s/storage/v1/object/%s/%s", c.SupabaseURL, bucket, objectPath)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(data))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	req.Header.Set("apikey", c.ServiceRoleKey)
	req.Header.Set("Authorization", "Bearer "+c.ServiceRoleKey)
	req.Header.Set("Content-Type", detectedMIME)
	req.Header.Set("x-upsert", "false")
	req.ContentLength = int64(len(data))

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return "", fmt.Errorf("%w: statut %d (%s)", ErrUpstream, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return c.PublicURL(bucket, objectPath), nil
}

// Delete supprime un objet de Supabase Storage.
// L'API Storage attend {"prefixes": ["chemin/objet"]} en corps JSON.
func (c *Client) Delete(ctx context.Context, bucket, objectPath string) error {
	if !c.Configured() {
		return ErrNotConfigured
	}
	if !IsAllowedBucket(bucket) {
		return ErrInvalidBucket
	}
	if err := ValidateObjectPath(objectPath); err != nil {
		return err
	}

	payload, err := json.Marshal(map[string][]string{"prefixes": {objectPath}})
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	url := fmt.Sprintf("%s/storage/v1/object/%s", c.SupabaseURL, bucket)
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, url, bytes.NewReader(payload))
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	req.Header.Set("apikey", c.ServiceRoleKey)
	req.Header.Set("Authorization", "Bearer "+c.ServiceRoleKey)
	req.Header.Set("Content-Type", "application/json")

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("%w: statut %d (%s)", ErrUpstream, resp.StatusCode, strings.TrimSpace(string(body)))
	}
	return nil
}
