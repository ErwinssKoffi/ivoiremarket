package products

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère le catalogue produits, les variantes, les images et la publication.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
