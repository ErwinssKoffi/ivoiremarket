package telegram

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ivoiremarche/marketplace/backend/internal/config"
)

func TestWebhookRejectsInvalidSecretBeforeDecodingBody(t *testing.T) {
	service := &Service{cfg: config.Config{TelegramBotToken: "test-token"}}
	handler := NewWebhookHandler(service, "expected-secret", nil)
	request := httptest.NewRequest(http.MethodPost, "/webhooks/telegram", strings.NewReader("not-json"))
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusUnauthorized)
	}
}

func TestWebhookRejectsTrailingJSON(t *testing.T) {
	service := &Service{cfg: config.Config{TelegramBotToken: "test-token"}}
	handler := NewWebhookHandler(service, "expected-secret", nil)
	request := httptest.NewRequest(http.MethodPost, "/webhooks/telegram", strings.NewReader(`{"update_id":1} {}`))
	request.Header.Set("X-Telegram-Bot-Api-Secret-Token", "expected-secret")
	response := httptest.NewRecorder()

	handler.ServeHTTP(response, request)

	if response.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusBadRequest)
	}
}

func TestParseCommand(t *testing.T) {
	tests := []struct {
		input, command, args string
	}{
		{input: "/help", command: "/help"},
		{input: "/start@IvoireMarcheBot abc", command: "/start", args: "abc"},
		{input: "/commander produit 2", command: "/commander", args: "produit 2"},
		{input: "bonjour"},
	}

	for _, tt := range tests {
		command, args := parseCommand(tt.input)
		if command != tt.command || args != tt.args {
			t.Errorf("parseCommand(%q) = (%q, %q), want (%q, %q)", tt.input, command, args, tt.command, tt.args)
		}
	}
}

func TestRedactTelegramToken(t *testing.T) {
	baseURL := "https://api.telegram.org/bot123456:secret"
	message := "Post " + baseURL + "/sendMessage: network error"
	redacted := redactTelegramToken(message, baseURL)
	if strings.Contains(redacted, "123456:secret") {
		t.Fatalf("token leaked in error: %q", redacted)
	}
	if !strings.Contains(redacted, "[REDACTED]") {
		t.Fatalf("redacted token marker missing: %q", redacted)
	}
}

func TestGeminiSystemInstructionOmitsRole(t *testing.T) {
	encoded, err := json.Marshal(geminiRequest{
		SystemInstruction: geminiSystemInstruction{Parts: []geminiPart{{Text: "instruction"}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(encoded, []byte(`"systemInstruction":{"role"`)) {
		t.Fatalf("systemInstruction unexpectedly contains role: %s", encoded)
	}
	if !bytes.Contains(encoded, []byte(`"systemInstruction":{"parts"`)) {
		t.Fatalf("systemInstruction parts missing: %s", encoded)
	}
}
