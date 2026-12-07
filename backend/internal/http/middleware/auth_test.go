package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"

	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
)

func okHandler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		response.JSON(w, r, http.StatusOK, map[string]string{"ok": "true"}, "")
	})
}

func requestWithRoles(roles ...string) *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/test", nil)
	user := &AuthUser{
		ID:       uuid.New(),
		Email:    "collab@ivoiremarche.ci",
		FullName: "Collaborateur Test",
		Roles:    roles,
	}
	return req.WithContext(context.WithValue(req.Context(), UserContextKey, user))
}

func TestRequireRolesMatrix(t *testing.T) {
	cases := []struct {
		name       string
		userRoles  []string
		allowed    []string
		wantStatus int
		wantCode   string
	}{
		{
			name:       "unauthenticated rejected with 401",
			userRoles:  nil,
			allowed:    []string{"admin"},
			wantStatus: http.StatusUnauthorized,
			wantCode:   "UNAUTHORIZED",
		},
		{
			name:       "owner bypasses any role restriction",
			userRoles:  []string{"owner"},
			allowed:    []string{"inventory_manager"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "owner allowed on owner-only route",
			userRoles:  []string{"owner"},
			allowed:    []string{"owner"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "admin forbidden on owner-only route",
			userRoles:  []string{"admin"},
			allowed:    []string{"owner"},
			wantStatus: http.StatusForbidden,
			wantCode:   "INSUFFICIENT_ROLE",
		},
		{
			name:       "manager allowed on product publish",
			userRoles:  []string{"manager"},
			allowed:    []string{"admin", "manager"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "manager forbidden on product delete (admin only)",
			userRoles:  []string{"manager"},
			allowed:    []string{"admin"},
			wantStatus: http.StatusForbidden,
			wantCode:   "INSUFFICIENT_ROLE",
		},
		{
			name:       "inventory_manager allowed on purchases",
			userRoles:  []string{"inventory_manager"},
			allowed:    []string{"admin", "manager", "inventory_manager"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "inventory_manager forbidden on order confirmation",
			userRoles:  []string{"inventory_manager"},
			allowed:    []string{"admin", "manager", "order_manager"},
			wantStatus: http.StatusForbidden,
			wantCode:   "INSUFFICIENT_ROLE",
		},
		{
			name:       "order_manager allowed on order confirmation",
			userRoles:  []string{"order_manager"},
			allowed:    []string{"admin", "manager", "order_manager"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "order_manager forbidden on courier assignment",
			userRoles:  []string{"order_manager"},
			allowed:    []string{"admin", "manager", "delivery_manager"},
			wantStatus: http.StatusForbidden,
			wantCode:   "INSUFFICIENT_ROLE",
		},
		{
			name:       "delivery_manager allowed on delivery payment collection",
			userRoles:  []string{"delivery_manager"},
			allowed:    []string{"admin", "manager", "order_manager", "delivery_manager"},
			wantStatus: http.StatusOK,
		},
		{
			name:       "delivery_manager forbidden on catalog mutation",
			userRoles:  []string{"delivery_manager"},
			allowed:    []string{"admin", "manager"},
			wantStatus: http.StatusForbidden,
			wantCode:   "INSUFFICIENT_ROLE",
		},
		{
			name:       "multi-role user passes if at least one role matches",
			userRoles:  []string{"delivery_manager", "inventory_manager"},
			allowed:    []string{"inventory_manager"},
			wantStatus: http.StatusOK,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			handler := RequireRoles(tc.allowed...)(okHandler())
			var req *http.Request
			if tc.userRoles == nil {
				req = httptest.NewRequest(http.MethodPost, "/api/v1/admin/test", nil)
			} else {
				req = requestWithRoles(tc.userRoles...)
			}
			rec := httptest.NewRecorder()
			handler.ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("attendu HTTP %d, reçu %d (body=%s)", tc.wantStatus, rec.Code, rec.Body.String())
			}
			if tc.wantCode != "" {
				var env response.Envelope
				if err := json.NewDecoder(rec.Body).Decode(&env); err != nil {
					t.Fatalf("réponse JSON invalide: %v", err)
				}
				if env.Code != tc.wantCode {
					t.Fatalf("code attendu %q, reçu %q", tc.wantCode, env.Code)
				}
			}
		})
	}
}
