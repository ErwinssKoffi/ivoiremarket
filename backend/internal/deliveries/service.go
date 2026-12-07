package deliveries

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère les zones de livraison en Côte d'Ivoire et l'affectation des livreurs.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
