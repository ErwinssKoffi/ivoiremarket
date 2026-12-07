package audit

import (
	"context"
	"encoding/json"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Service enregistre la piste d'audit immuable des actions administratives critiques.
type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

func (s *Service) Log(ctx context.Context, actorID uuid.UUID, action, entityType, entityID string, newValues any, ip string) {
	if s.pool == nil {
		return
	}
	payload, _ := json.Marshal(newValues)
	_, _ = s.pool.Exec(ctx,
		`INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, new_values, ip_address)
		 VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
		actorID, action, entityType, entityID, string(payload), ip,
	)
}
