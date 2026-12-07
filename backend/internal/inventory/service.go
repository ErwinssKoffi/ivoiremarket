package inventory

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère les niveaux de stock, réservations et mouvements de stock.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
