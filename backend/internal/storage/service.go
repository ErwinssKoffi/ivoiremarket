package storage

// Client gère l'upload et la suppression sécurisée des médias vers Supabase Storage.
type Client struct {
	SupabaseURL    string
	ServiceRoleKey string
	DefaultBucket  string
}

func NewClient(supabaseURL, serviceRoleKey, defaultBucket string) *Client {
	return &Client{
		SupabaseURL:    supabaseURL,
		ServiceRoleKey: serviceRoleKey,
		DefaultBucket:  defaultBucket,
	}
}
