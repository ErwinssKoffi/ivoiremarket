package cart

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère la validation côté serveur des paniers et calculs de sous-totaux.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
