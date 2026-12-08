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
	CustomerSessionSecret  string
	TelegramBotToken       string
	TelegramBotUsername    string
	TelegramWebhookSecret  string
	TelegramSupportChatID  int64
	TelegramSupportUserIDs []int64
	GeminiAPIKey           string
	TelegramConfigError    string
	CORSAllowedOrigins     []string
	RateLimitEnabled       bool
	RateLimitRequests      int
	LogLevel               string
	LogFormat              string
	ReadTimeout            time.Duration
	WriteTimeout           time.Duration
	ShutdownTimeout        time.Duration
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
	supabaseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("SUPABASE_URL")), "/")
	jwksURL := strings.TrimSpace(os.Getenv("SUPABASE_JWKS_URL"))
	if jwksURL == "" && supabaseURL != "" {
		jwksURL = supabaseURL + "/auth/v1/.well-known/jwks.json"
	}
	supportChatID, supportChatIDErr := parseOptionalInt64("TELEGRAM_SUPPORT_CHAT_ID")
	supportUserIDs, supportUserIDsErr := parseInt64List(os.Getenv("TELEGRAM_SUPPORT_USER_IDS"))
	telegramConfigError := errors.Join(supportChatIDErr, supportUserIDsErr)

	return Config{
		AppEnv:                 getEnv("APP_ENV", "development"),
		Port:                   getEnv("APP_PORT", "8080"),
		AppPublicURL:           getEnv("APP_PUBLIC_URL", "http://localhost:3000"),
		APIPublicURL:           getEnv("API_PUBLIC_URL", "http://localhost:8080"),
		DatabaseURL:            strings.TrimSpace(os.Getenv("DATABASE_URL")),
		DatabaseSSLMode:        getEnv("DATABASE_SSL_MODE", "require"),
		DBMaxConns:             int32(maxConns),
		DBMinConns:             int32(minConns),
		DBMaxConnLifetime:      30 * time.Minute,
		DBMaxConnIdleTime:      5 * time.Minute,
		DBHealthCheckPeriod:    30 * time.Second,
		DBSimpleProtocol:       getEnv("DB_SIMPLE_PROTOCOL", "false") == "true",
		SupabaseURL:            supabaseURL,
		SupabaseJWKSURL:        jwksURL,
		SupabaseStorageBucket:  getEnv("SUPABASE_STORAGE_BUCKET", "product-images"),
		SupabaseServiceRoleKey: strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY")),
		CustomerSessionSecret:  getEnv("CUSTOMER_SESSION_SECRET", strings.TrimSpace(os.Getenv("SESSION_SECRET"))),
		TelegramBotToken:       strings.TrimSpace(os.Getenv("TELEGRAM_BOT_TOKEN")),
		TelegramBotUsername:    strings.TrimPrefix(strings.TrimSpace(os.Getenv("TELEGRAM_BOT_USERNAME")), "@"),
		TelegramWebhookSecret:  strings.TrimSpace(os.Getenv("TELEGRAM_WEBHOOK_SECRET")),
		TelegramSupportChatID:  supportChatID,
		TelegramSupportUserIDs: supportUserIDs,
		GeminiAPIKey:           strings.TrimSpace(os.Getenv("GEMINI_API_KEY")),
		TelegramConfigError:    errorString(telegramConfigError),
		CORSAllowedOrigins:     origins,
		RateLimitEnabled:       getEnv("RATE_LIMIT_ENABLED", "true") == "true",
		RateLimitRequests:      rateReqs,
		LogLevel:               strings.ToLower(getEnv("LOG_LEVEL", "info")),
		LogFormat:              strings.ToLower(getEnv("LOG_FORMAT", "json")),
		ReadTimeout:            15 * time.Second,
		WriteTimeout:           30 * time.Second,
		ShutdownTimeout:        15 * time.Second,
	}
}

func (c Config) Validate() error {
	if c.DBMaxConns < 1 {
		return errors.New("DB_MAX_CONNS doit être supérieur ou égal à 1")
	}
	if c.DBMinConns < 0 {
		return errors.New("DB_MIN_CONNS ne peut pas être négatif")
	}
	if c.DatabaseURL == "" {
		return errors.New("DATABASE_URL est obligatoire pour démarrer l'API")
	}
	if c.TelegramConfigError != "" {
		return errors.New(c.TelegramConfigError)
	}
	if c.TelegramBotToken != "" {
		if c.TelegramBotUsername == "" {
			return errors.New("TELEGRAM_BOT_USERNAME est obligatoire si Telegram est activé")
		}
		if !isTelegramUsername(c.TelegramBotUsername) {
			return errors.New("TELEGRAM_BOT_USERNAME doit être un nom de bot Telegram valide (5 à 32 lettres, chiffres ou _)")
		}
		if c.TelegramWebhookSecret == "" {
			return errors.New("TELEGRAM_WEBHOOK_SECRET est obligatoire si Telegram est activé")
		}
		if len(c.TelegramWebhookSecret) < 32 || len(c.TelegramWebhookSecret) > 256 || !isTelegramSecret(c.TelegramWebhookSecret) {
			return errors.New("TELEGRAM_WEBHOOK_SECRET doit contenir entre 32 et 256 caractères alphanumériques, _ ou -")
		}
		if c.TelegramSupportChatID == 0 {
			return errors.New("TELEGRAM_SUPPORT_CHAT_ID est obligatoire si Telegram est activé")
		}
		if len(c.TelegramSupportUserIDs) == 0 {
			return errors.New("TELEGRAM_SUPPORT_USER_IDS doit autoriser au moins un opérateur de support")
		}
		if c.GeminiAPIKey == "" {
			return errors.New("GEMINI_API_KEY est obligatoire si l'assistant Telegram est activé")
		}
	}
	if (c.AppEnv == "production" || c.AppEnv == "staging") && len(c.CustomerSessionSecret) < 32 {
		return errors.New("CUSTOMER_SESSION_SECRET doit contenir au moins 32 caractères en staging/production")
	}
	return nil
}

func parseOptionalInt64(key string) (int64, error) {
	raw := strings.TrimSpace(os.Getenv(key))
	if raw == "" {
		return 0, nil
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil {
		return 0, errors.New(key + " doit être un entier")
	}
	if value == 0 {
		return 0, errors.New(key + " ne peut pas être zéro")
	}
	return value, nil
}

func parseInt64List(raw string) ([]int64, error) {
	ids := make([]int64, 0)
	for _, entry := range strings.Split(raw, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		id, err := strconv.ParseInt(entry, 10, 64)
		if err != nil || id <= 0 {
			return nil, errors.New("TELEGRAM_SUPPORT_USER_IDS doit être une liste d'identifiants Telegram séparés par des virgules")
		}
		ids = append(ids, id)
	}
	return ids, nil
}

func errorString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func isTelegramSecret(value string) bool {
	for _, r := range value {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			continue
		}
		return false
	}
	return true
}

func isTelegramUsername(value string) bool {
	if len(value) < 5 || len(value) > 32 {
		return false
	}
	for i, r := range value {
		isLetter := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z')
		if i == 0 && !isLetter {
			return false
		}
		if !isLetter && (r < '0' || r > '9') && r != '_' {
			return false
		}
	}
	return true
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
