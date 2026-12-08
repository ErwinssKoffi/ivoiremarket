package config

import "testing"

func TestIsTelegramUsername(t *testing.T) {
	tests := []struct {
		name     string
		username string
		valid    bool
	}{
		{name: "valid", username: "IvoireBot_1", valid: true},
		{name: "minimum length", username: "Abcde", valid: true},
		{name: "too short", username: "Abcd", valid: false},
		{name: "starts with digit", username: "1IvoireBot", valid: false},
		{name: "contains at sign", username: "@IvoireBot", valid: false},
		{name: "contains space", username: "Ivoire Bot", valid: false},
		{name: "too long", username: "IvoireMarchéBot123456789012345", valid: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := isTelegramUsername(tt.username); got != tt.valid {
				t.Fatalf("isTelegramUsername(%q) = %t, want %t", tt.username, got, tt.valid)
			}
		})
	}
}

func TestParseInt64ListRequiresPositiveIDs(t *testing.T) {
	if _, err := parseInt64List("12, 34"); err != nil {
		t.Fatalf("positive IDs rejected: %v", err)
	}
	for _, invalid := range []string{"0", "-12", "1,nope"} {
		if _, err := parseInt64List(invalid); err == nil {
			t.Errorf("parseInt64List(%q) accepted invalid ID", invalid)
		}
	}
}
