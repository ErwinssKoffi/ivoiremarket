package customers

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère les fiches clients, numéros de téléphone normalisés et historique d'achats.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
