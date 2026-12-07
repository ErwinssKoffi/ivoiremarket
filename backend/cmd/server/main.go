package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/app"
	"github.com/ivoiremarche/marketplace/backend/internal/config"
	"github.com/ivoiremarche/marketplace/backend/internal/db"
	"github.com/ivoiremarche/marketplace/backend/internal/handlers"
	httpapi "github.com/ivoiremarche/marketplace/backend/internal/http"
	"github.com/ivoiremarche/marketplace/backend/internal/http/middleware"
	"github.com/ivoiremarche/marketplace/backend/internal/services"
)

func main() {
	cfg := config.Load()
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	if err := cfg.Validate(); err != nil {
		logger.Error("configuration invalide", "err", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Connexion PostgreSQL / Supabase via pgxpool alimentée par les variables d'environnement
	var pool *pgxpool.Pool
	pool, err := app.NewSupabasePool(ctx, cfg, logger)
	if err != nil {
		logger.Error("échec connexion Supabase via pgxpool", "err", err)
		os.Exit(1)
	}
	if pool != nil {
		defer pool.Close()
	} else {
		logger.Warn("DATABASE_URL absent : serveur Chi démarré en mode dégradé sans pool PostgreSQL")
	}

	// Câblage des couches internal/{db,services,handlers} & routeur Chi
	store := db.NewStore(pool)
	commerceSvc := services.NewCommerceService(store)
	serverHandlers := handlers.NewServerHandler(pool, commerceSvc)

	rootRouter := chi.NewRouter()
	rootRouter.Use(chimw.RequestID)
	rootRouter.Use(chimw.RealIP)
	rootRouter.Use(middleware.JSONRecoverer(logger))
	rootRouter.Use(middleware.SecurityHeaders())
	rootRouter.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "Idempotency-Key"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	rootRouter.Get("/health", serverHandlers.Health)
	rootRouter.Get("/ready", serverHandlers.Ready)
	rootRouter.Mount("/", httpapi.NewRouter(cfg, logger, pool))

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           rootRouter,
		ReadTimeout:       cfg.ReadTimeout,
		ReadHeaderTimeout: cfg.ReadTimeout,
		WriteTimeout:      cfg.WriteTimeout,
	}

	go func() {
		logger.Info("démarrage serveur Chi IvoireMarché", "port", cfg.Port, "env", cfg.AppEnv)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("erreur serveur HTTP", "err", err)
			os.Exit(1)
		}
	}()

	<-ctx.Done()
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	_ = srv.Shutdown(shutdownCtx)
	logger.Info("arrêt propre du serveur terminé")
}
