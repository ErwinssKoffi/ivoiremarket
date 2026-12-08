package telegram

import (
	"context"
	"errors"
	"time"
)

func (s *Service) RunRetentionCleanup(ctx context.Context) {
	if s.pool == nil || s.cfg.TelegramBotToken == "" {
		return
	}
	ticker := time.NewTicker(24 * time.Hour)
	defer ticker.Stop()

	for {
		if err := s.pruneExpiredData(ctx); err != nil {
			s.logger.Error("nettoyage des données Telegram échoué", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) pruneExpiredData(ctx context.Context) error {
	if s.pool == nil {
		return errors.New("base de données indisponible pour le nettoyage Telegram")
	}
	if _, err := s.pool.Exec(ctx, `
		DELETE FROM telegram_messages WHERE created_at < NOW() - INTERVAL '90 days'
	`); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `
		DELETE FROM telegram_support_requests WHERE created_at < NOW() - INTERVAL '90 days'
	`); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `
		DELETE FROM telegram_link_codes
		WHERE expires_at < NOW() OR consumed_at < NOW() - INTERVAL '90 days'
	`); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `
		DELETE FROM telegram_updates
		WHERE created_at < NOW() - INTERVAL '7 days' AND status = 'processed'
	`); err != nil {
		return err
	}
	if _, err := s.pool.Exec(ctx, `
		UPDATE telegram_conversations
		SET state = 'idle', state_data = '{}'::jsonb, mode = 'assistant', updated_at = NOW()
		WHERE (state <> 'idle' OR mode <> 'assistant')
		  AND updated_at < NOW() - INTERVAL '90 days'
	`); err != nil {
		return err
	}
	return nil
}
