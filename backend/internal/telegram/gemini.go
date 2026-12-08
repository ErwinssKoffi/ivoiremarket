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

type conversationMessage struct {
	Role    string
	Content string
}

type geminiPart struct {
	Text string `json:"text"`
}

type geminiContent struct {
	Role  string       `json:"role"`
	Parts []geminiPart `json:"parts"`
}

type geminiSystemInstruction struct {
	Parts []geminiPart `json:"parts"`
}

type geminiRequest struct {
	SystemInstruction geminiSystemInstruction `json:"systemInstruction"`
	Contents          []geminiContent         `json:"contents"`
	GenerationConfig  struct {
		Temperature     float64 `json:"temperature"`
		MaxOutputTokens int     `json:"maxOutputTokens"`
	} `json:"generationConfig"`
}

type geminiResponse struct {
	Candidates []struct {
		Content geminiContent `json:"content"`
	} `json:"candidates"`
}

func generateAnswer(ctx context.Context, apiKey, catalogContext string, history []conversationMessage) (string, error) {
	const apiURL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"

	body := geminiRequest{
		SystemInstruction: geminiSystemInstruction{Parts: []geminiPart{{Text: `Tu es l'assistant d'IvoireMarché, une boutique en Côte d'Ivoire.
Réponds en français, avec un ton chaleureux et concis.
Les prix sont en francs CFA (XOF) et le paiement se fait à la livraison.
Utilise uniquement les informations du contexte catalogue fourni; n'invente jamais un prix, un stock, un frais ou un délai.
Tu réponds aux questions mais tu n'exécutes aucune action métier, ne déclenches aucun outil et ne modifies jamais une commande.
Pour une commande, guide le client avec /catalog puis /commander. Pour suivre, utilise /orders. Pour demander une annulation ou parler à un humain, utilise les commandes correspondantes.
Si le contexte ne suffit pas, indique clairement que tu ne sais pas et propose le support humain.

Contexte catalogue et livraison :
` + catalogContext}}},
		Contents: make([]geminiContent, 0, len(history)),
	}
	body.GenerationConfig.Temperature = 0.3
	body.GenerationConfig.MaxOutputTokens = 512
	firstCustomerMessage := 0
	for firstCustomerMessage < len(history) && history[firstCustomerMessage].Role != "customer" {
		firstCustomerMessage++
	}
	if firstCustomerMessage == len(history) {
		return "", fmt.Errorf("aucune question client dans l'historique Telegram")
	}
	for _, message := range history[firstCustomerMessage:] {
		role := "user"
		if message.Role == "assistant" || message.Role == "support" {
			role = "model"
		}
		body.Contents = append(body.Contents, geminiContent{
			Role:  role,
			Parts: []geminiPart{{Text: message.Content}},
		})
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		return "", fmt.Errorf("encoder la requête Gemini: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, apiURL, bytes.NewReader(encoded))
	if err != nil {
		return "", fmt.Errorf("construire la requête Gemini: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-goog-api-key", apiKey)
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return "", fmt.Errorf("appeler le service Gemini: %w", err)
	}
	defer resp.Body.Close()
	responseBody, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return "", fmt.Errorf("lire la réponse Gemini: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("Gemini a répondu HTTP %d", resp.StatusCode)
	}
	var result geminiResponse
	if err := json.Unmarshal(responseBody, &result); err != nil {
		return "", fmt.Errorf("décoder la réponse Gemini: %w", err)
	}
	if len(result.Candidates) == 0 {
		return "", fmt.Errorf("Gemini n'a fourni aucune réponse")
	}
	var answer strings.Builder
	for _, part := range result.Candidates[0].Content.Parts {
		answer.WriteString(part.Text)
	}
	text := strings.TrimSpace(answer.String())
	if text == "" {
		return "", fmt.Errorf("Gemini a fourni une réponse vide")
	}
	return truncateRunes(text, 3800), nil
}
