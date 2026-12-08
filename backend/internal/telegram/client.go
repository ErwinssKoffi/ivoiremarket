package telegram

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type User struct {
	ID        int64  `json:"id"`
	IsBot     bool   `json:"is_bot"`
	FirstName string `json:"first_name"`
	Username  string `json:"username"`
}

type Chat struct {
	ID   int64  `json:"id"`
	Type string `json:"type"`
}

type Message struct {
	From *User  `json:"from"`
	Chat Chat   `json:"chat"`
	Text string `json:"text"`
}

type CallbackQuery struct {
	ID      string   `json:"id"`
	From    User     `json:"from"`
	Message *Message `json:"message"`
	Data    string   `json:"data"`
}

type Update struct {
	UpdateID      int64          `json:"update_id"`
	Message       *Message       `json:"message"`
	CallbackQuery *CallbackQuery `json:"callback_query"`
}

type InlineKeyboardButton struct {
	Text         string `json:"text"`
	CallbackData string `json:"callback_data"`
}

type InlineKeyboardMarkup struct {
	InlineKeyboard [][]InlineKeyboardButton `json:"inline_keyboard"`
}

type telegramResponse struct {
	OK          bool            `json:"ok"`
	Description string          `json:"description"`
	Result      json.RawMessage `json:"result"`
}

type BotAPI struct {
	baseURL string
	client  *http.Client
}

func NewBotAPI(token string) *BotAPI {
	return &BotAPI{
		baseURL: "https://api.telegram.org/bot" + token,
		client:  &http.Client{Timeout: 8 * time.Second},
	}
}

func (b *BotAPI) SendMessage(ctx context.Context, chatID int64, text string, markups ...*InlineKeyboardMarkup) error {
	payload := map[string]any{"chat_id": chatID, "text": text}
	if len(markups) > 0 && markups[0] != nil {
		payload["reply_markup"] = markups[0]
	}
	return b.call(ctx, "sendMessage", payload, nil)
}

func (b *BotAPI) AnswerCallback(ctx context.Context, callbackID string) error {
	return b.call(ctx, "answerCallbackQuery", map[string]string{"callback_query_id": callbackID}, nil)
}

func (b *BotAPI) call(ctx context.Context, method string, payload any, result any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("encoder la requête Telegram: %w", err)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, b.baseURL+"/"+method, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("construire la requête Telegram: %s", redactTelegramToken(err.Error(), b.baseURL))
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := b.client.Do(req)
	if err != nil {
		return fmt.Errorf("appeler Telegram %s: %s", method, redactTelegramToken(err.Error(), b.baseURL))
	}
	defer resp.Body.Close()

	responseBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return fmt.Errorf("lire la réponse Telegram %s: %w", method, err)
	}
	var envelope telegramResponse
	if err := json.Unmarshal(responseBody, &envelope); err != nil {
		return fmt.Errorf("décoder la réponse Telegram %s: %w", method, err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 || !envelope.OK {
		description := strings.TrimSpace(envelope.Description)
		if description == "" {
			description = fmt.Sprintf("HTTP %d", resp.StatusCode)
		}
		return fmt.Errorf("Telegram %s refusé: %s", method, description)
	}
	if result != nil && len(envelope.Result) > 0 {
		if err := json.Unmarshal(envelope.Result, result); err != nil {
			return fmt.Errorf("décoder le résultat Telegram %s: %w", method, err)
		}
	}
	return nil
}

func redactTelegramToken(message, baseURL string) string {
	return strings.ReplaceAll(message, baseURL, "https://api.telegram.org/bot[REDACTED]")
}
