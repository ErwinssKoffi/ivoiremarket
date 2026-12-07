package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// PNG minimal valide (signature + IHDR) pour http.DetectContentType.
var pngBytes = []byte{
	0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
	0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
	0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
	0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
	0x89,
}

func TestSniffContentType(t *testing.T) {
	if got := SniffContentType(pngBytes); got != "image/png" {
		t.Fatalf("PNG attendu image/png, reçu %q", got)
	}
	if got := SniffContentType([]byte("hello world, ceci n'est pas une image")); got == "image/png" || got == "image/jpeg" || got == "image/webp" {
		t.Fatalf("texte ne doit pas être détecté comme image, reçu %q", got)
	}
	if got := SniffContentType(nil); got != "" {
		t.Fatalf("nil doit donner une chaîne vide, reçu %q", got)
	}
}

func TestValidate(t *testing.T) {
	if err := Validate("product-images", "image/png", 1024); err != nil {
		t.Fatalf("PNG valide refusé: %v", err)
	}
	if err := Validate("bucket-inconnu", "image/png", 1024); !errors.Is(err, ErrInvalidBucket) {
		t.Fatalf("bucket inconnu doit donner ErrInvalidBucket, reçu %v", err)
	}
	if err := Validate("product-images", "application/pdf", 1024); !errors.Is(err, ErrInvalidType) {
		t.Fatalf("PDF doit donner ErrInvalidType, reçu %v", err)
	}
	if err := Validate("product-images", "image/png", 0); !errors.Is(err, ErrEmptyFile) {
		t.Fatalf("fichier vide doit donner ErrEmptyFile, reçu %v", err)
	}
	if err := Validate("product-images", "image/png", MaxBytes("product-images")+1); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("dépassement 5 MiB doit donner ErrTooLarge, reçu %v", err)
	}
	if err := Validate("banner-images", "image/webp", MaxBytes("banner-images")); err != nil {
		t.Fatalf("WebP à la limite 8 MiB doit passer: %v", err)
	}
}

func TestBuildObjectPath(t *testing.T) {
	p, err := BuildObjectPath("products", "image/jpeg")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(p, "products/") || !strings.HasSuffix(p, ".jpg") {
		t.Fatalf("chemin inattendu: %q", p)
	}
	if _, err := BuildObjectPath("../etc", "image/png"); !errors.Is(err, ErrInvalidPath) {
		t.Fatalf("traversal doit être rejeté, reçu %v", err)
	}
	if _, err := BuildObjectPath("products", "application/pdf"); !errors.Is(err, ErrInvalidType) {
		t.Fatalf("type invalide doit être rejeté, reçu %v", err)
	}
}

func TestValidateObjectPath(t *testing.T) {
	if err := ValidateObjectPath("products/abc.jpg"); err != nil {
		t.Fatalf("chemin valide refusé: %v", err)
	}
	for _, bad := range []string{"", "/absolu.jpg", "../secret.jpg", "a/../b.jpg", `a\b.jpg`, "a//b.jpg"} {
		if err := ValidateObjectPath(bad); !errors.Is(err, ErrInvalidPath) {
			t.Fatalf("chemin %q doit être rejeté, reçu %v", bad, err)
		}
	}
}

func TestUploadAndDeleteAgainstMockServer(t *testing.T) {
	var gotAuth, gotContentType, gotPath string
	var gotBody []byte
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotAuth = r.Header.Get("Authorization")
		gotContentType = r.Header.Get("Content-Type")
		gotPath = r.URL.Path
		gotBody, _ = readAll(r)
		if r.Method == http.MethodPost {
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"Key":"products/x.png"}`))
			return
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`[]`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "service-role-secret", "product-images")
	if !c.Configured() {
		t.Fatal("client mock doit être configuré")
	}

	url, err := c.Upload(context.Background(), "product-images", "products/x.png", "image/png", pngBytes)
	if err != nil {
		t.Fatalf("upload mock échoué: %v", err)
	}
	if url != srv.URL+"/storage/v1/object/public/product-images/products/x.png" {
		t.Fatalf("URL publique inattendue: %q", url)
	}
	if gotAuth != "Bearer service-role-secret" {
		t.Fatalf("en-tête Authorization incorrect: %q", gotAuth)
	}
	if gotContentType != "image/png" || gotPath != "/storage/v1/object/product-images/products/x.png" {
		t.Fatalf("requête inattendue: %s %s (%s)", gotPath, gotContentType, gotAuth)
	}
	if !bytes.Equal(gotBody, pngBytes) {
		t.Fatal("corps uploadé différent des octets source")
	}

	if err := c.Delete(context.Background(), "product-images", "products/x.png"); err != nil {
		t.Fatalf("delete mock échoué: %v", err)
	}
	var payload map[string][]string
	if err := json.Unmarshal(gotBody, &payload); err != nil || len(payload["prefixes"]) != 1 || payload["prefixes"][0] != "products/x.png" {
		t.Fatalf("corps DELETE inattendu: %s", string(gotBody))
	}
}

func TestUploadRefusesInvalidTypeBeforeNetwork(t *testing.T) {
	called := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "key", "product-images")
	if _, err := c.Upload(context.Background(), "product-images", "x.pdf", "application/pdf", []byte("%PDF")); !errors.Is(err, ErrInvalidType) {
		t.Fatalf("PDF doit être refusé localement, reçu %v", err)
	}
	if called {
		t.Fatal("aucun appel réseau ne doit avoir lieu pour un type invalide")
	}
}

func readAll(r *http.Request) ([]byte, error) {
	defer r.Body.Close()
	var buf bytes.Buffer
	_, err := buf.ReadFrom(r.Body)
	return buf.Bytes(), err
}
