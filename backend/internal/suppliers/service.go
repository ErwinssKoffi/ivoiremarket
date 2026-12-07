package suppliers

import "github.com/jackc/pgx/v5/pgxpool"

// Service gère les fournisseurs internationaux (Alibaba, 1688, AliExpress) et locaux.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}
