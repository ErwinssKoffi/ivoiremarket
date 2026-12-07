package categories

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère les catégories dynamiques de la marketplace.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
