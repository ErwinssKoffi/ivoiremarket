package app

import (
	"context"
	"errors"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/config"
	httpapi "github.com/ivoiremarche/marketplace/backend/internal/http"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
	"github.com/ivoiremarche/marketplace/backend/internal/telegram"
)

// Application encapsule les dépendances principales du serveur HTTP Go.
type Application struct {
	Config   config.Config
	Logger   *slog.Logger
	Pool     *pgxpool.Pool
	Server   *http.Server
	Telegram *telegram.Service
}

func New(ctx context.Context, cfg config.Config, logger *slog.Logger) (*Application, error) {
	if err := cfg.Validate(); err != nil {
		return nil, err
	}

	pool, err := NewSupabasePool(ctx, cfg, logger)
	if err != nil {
		return nil, err
	}
	if pool == nil {
		logger.Warn("DATABASE_URL non renseigné : API démarrée sans pool PostgreSQL actif (/ready renverra 503)")
	}

	telegramService := telegram.NewService(pool, cfg, orders.NewService(pool), logger)
	router := httpapi.NewRouter(cfg, logger, pool, telegramService)

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           router,
		ReadTimeout:       cfg.ReadTimeout,
		ReadHeaderTimeout: cfg.ReadTimeout,
		WriteTimeout:      cfg.WriteTimeout,
	}

	return &Application{
		Config:   cfg,
		Logger:   logger,
		Pool:     pool,
		Server:   srv,
		Telegram: telegramService,
	}, nil
}

func (a *Application) Run(ctx context.Context) error {
	if a.Telegram != nil {
		go a.Telegram.RunRetentionCleanup(ctx)
	}
	errCh := make(chan error, 1)

	go func() {
		a.Logger.Info("démarrage API Go IvoireMarché",
			"port", a.Config.Port,
			"env", a.Config.AppEnv,
		)
		if err := a.Server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
			return
		}
		errCh <- nil
	}()

	select {
	case err := <-errCh:
		if a.Pool != nil {
			a.Pool.Close()
		}
		return err
	case <-ctx.Done():
		a.Logger.Info("signal d'arrêt reçu, fermeture gracieuse en cours")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), a.Config.ShutdownTimeout)
		defer cancel()

		shutdownErr := a.Server.Shutdown(shutdownCtx)
		if a.Pool != nil {
			a.Pool.Close()
		}
		a.Logger.Info("arrêt propre du serveur terminé")
		return shutdownErr
	}
}
