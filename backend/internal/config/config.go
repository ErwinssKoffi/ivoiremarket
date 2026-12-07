package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	AppEnv                string
	Port                  string
	AppPublicURL          string
	APIPublicURL          string
	DatabaseURL           string
	DatabaseSSLMode       string
	DBMaxConns            int32
	DBMinConns            int32
	DBMaxConnLifetime     time.Duration
	DBMaxConnIdleTime     time.Duration
	DBHealthCheckPeriod   time.Duration
	DBSimpleProtocol      bool
	SupabaseURL           string
	SupabaseJWKSURL       string
	SupabaseStorageBucket string
	// SupabaseServiceRoleKey : clé serveur uniquement (jamais exposée au client).
	// Utilisée pour l'API Admin Supabase Auth (création d'utilisateurs) et
	// l'upload/suppression Supabase Storage. Ne jamais la journaliser.
	SupabaseServiceRoleKey string
	// CustomerSessionSecret : secret HMAC-SHA256 pour signer les sessions client (/api/v1/auth/*).
	CustomerSessionSecret string
	CORSAllowedOrigins    []string
	RateLimitEnabled      bool
	RateLimitRequests     int
	LogLevel              string
	LogFormat             string
	ReadTimeout           time.Duration
	WriteTimeout          time.Duration
	ShutdownTimeout       time.Duration
}

func Load() Config {
	maxConns := getEnvInt("DB_MAX_CONNS", 15)
	minConns := getEnvInt("DB_MIN_CONNS", 2)
	if minConns > maxConns {
		minConns = maxConns
	}

	rateReqs := getEnvInt("RATE_LIMIT_REQUESTS", 120)
	rawOrigins := strings.Split(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:3000"), ",")
	origins := make([]string, 0, len(rawOrigins))
	for _, o := range rawOrigins {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			origins = append(origins, trimmed)
		}
	}
	if len(origins) == 0 {
		origins = []string{"http://localhost:3000"}
	}

	return Config{
		AppEnv:                getEnv("APP_ENV", "development"),
		Port:                  getEnv("APP_PORT", "8080"),
		AppPublicURL:          getEnv("APP_PUBLIC_URL", "http://localhost:3000"),
		APIPublicURL:          getEnv("API_PUBLIC_URL", "http://localhost:8080"),
		DatabaseURL:           strings.TrimSpace(os.Getenv("DATABASE_URL")),
		DatabaseSSLMode:       getEnv("DATABASE_SSL_MODE", "require"),
		DBMaxConns:            int32(maxConns),
		DBMinConns:            int32(minConns),
		DBMaxConnLifetime:     30 * time.Minute,
		DBMaxConnIdleTime:     5 * time.Minute,
		DBHealthCheckPeriod:   30 * time.Second,
		DBSimpleProtocol:      getEnv("DB_SIMPLE_PROTOCOL", "false") == "true",
		SupabaseURL:           strings.TrimSpace(os.Getenv("SUPABASE_URL")),
		SupabaseJWKSURL:       strings.TrimSpace(os.Getenv("SUPABASE_JWKS_URL")),
		SupabaseStorageBucket: getEnv("SUPABASE_STORAGE_BUCKET", "product-images"),
		SupabaseServiceRoleKey: strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY")),
		CustomerSessionSecret:  getEnv("CUSTOMER_SESSION_SECRET", strings.TrimSpace(os.Getenv("SESSION_SECRET"))),
		CORSAllowedOrigins:     origins,
		RateLimitEnabled:      getEnv("RATE_LIMIT_ENABLED", "true") == "true",
		RateLimitRequests:     rateReqs,
		LogLevel:              strings.ToLower(getEnv("LOG_LEVEL", "info")),
		LogFormat:             strings.ToLower(getEnv("LOG_FORMAT", "json")),
		ReadTimeout:           15 * time.Second,
		WriteTimeout:          30 * time.Second,
		ShutdownTimeout:       15 * time.Second,
	}
}

func (c Config) Validate() error {
	if c.DBMaxConns < 1 {
		return errors.New("DB_MAX_CONNS doit être supérieur ou égal à 1")
	}
	if c.DBMinConns < 0 {
		return errors.New("DB_MIN_CONNS ne peut pas être négatif")
	}
	if (c.AppEnv == "production" || c.AppEnv == "staging") && c.DatabaseURL == "" {
		return errors.New("DATABASE_URL est obligatoire en environnement staging/production")
	}
	return nil
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvInt(key string, fallback int) int {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return fallback
	}
	parsed, err := strconv.Atoi(raw)
	if err != nil {
		return fallback
	}
	return parsed
}
