package analytics

import "github.com/jackc/pgx/v5/pgxpool"

// Service calcule les indicateurs commerciaux, taux de livraison et marges réelles.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
