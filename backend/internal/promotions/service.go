package promotions

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère les campagnes promotionnelles et la validation serveur des prix réduits.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
