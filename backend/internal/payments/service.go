package payments

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère l'enregistrement séparé des encaissements espèces à la livraison (COD).
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
