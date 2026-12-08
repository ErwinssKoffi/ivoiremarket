package httpapi

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/auth"
	"github.com/ivoiremarche/marketplace/backend/internal/config"
	"github.com/ivoiremarche/marketplace/backend/internal/http/handlers"
	"github.com/ivoiremarche/marketplace/backend/internal/http/middleware"
	"github.com/ivoiremarche/marketplace/backend/internal/http/response"
	"github.com/ivoiremarche/marketplace/backend/internal/orders"
	"github.com/ivoiremarche/marketplace/backend/internal/purchases"
	"github.com/ivoiremarche/marketplace/backend/internal/storage"
	"github.com/ivoiremarche/marketplace/backend/internal/telegram"
	"github.com/ivoiremarche/marketplace/backend/internal/users"
)

func NewRouter(cfg config.Config, logger *slog.Logger, pool *pgxpool.Pool, telegramServices ...*telegram.Service) http.Handler {
	var telegramService *telegram.Service
	if len(telegramServices) > 0 {
		telegramService = telegramServices[0]
	}
	r := chi.NewRouter()
	r.Use(chimw.RequestID)
	r.Use(chimw.RealIP)
	r.Use(middleware.JSONRecoverer(logger))
	r.Use(middleware.SecurityHeaders())
	r.Use(chimw.Timeout(25 * time.Second))
	r.Use(middleware.StructuredLogger(logger))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSAllowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "Idempotency-Key", "X-Requested-With"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	if cfg.RateLimitEnabled && cfg.RateLimitRequests > 0 {
		r.Use(middleware.RateLimit(cfg.RateLimitRequests, time.Minute))
	}

	r.NotFound(middleware.NotFoundHandler())
	r.MethodNotAllowed(middleware.MethodNotAllowedHandler())

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		response.JSON(w, r, http.StatusOK, map[string]string{
			"status":  "ok",
			"service": "ivoiremarche-api",
			"env":     cfg.AppEnv,
		}, "Service opérationnel")
	})

	r.Get("/ready", func(w http.ResponseWriter, r *http.Request) {
		if pool == nil {
			response.Error(w, r, http.StatusServiceUnavailable, "DB_UNCONFIGURED", "Base de données non configurée")
			return
		}
		pingCtx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := pool.Ping(pingCtx); err != nil {
			response.Error(w, r, http.StatusServiceUnavailable, "DB_UNAVAILABLE", "Base de données inaccessible")
			return
		}
		stat := pool.Stat()
		response.JSON(w, r, http.StatusOK, map[string]any{
			"status":         "ready",
			"database":       "connected",
			"total_conns":    stat.TotalConns(),
			"idle_conns":     stat.IdleConns(),
			"acquired_conns": stat.AcquiredConns(),
		}, "Dépendances prêtes")
	})

	ordersSvc := orders.NewService(pool)
	purchasesSvc := purchases.NewService(pool)
	pub := handlers.NewPublicHandler(pool, ordersSvc)
	custAuth := handlers.NewCustomerAuthHandler(pool, cfg.CustomerSessionSecret, cfg.AppEnv == "production")
	telegramHandler := handlers.NewTelegramHandler(telegramService, logger)
	telegramWebhook := telegram.NewWebhookHandler(telegramService, cfg.TelegramWebhookSecret, logger)
	r.Post("/webhooks/telegram", telegramWebhook.ServeHTTP)
	storageClient := storage.NewClient(cfg.SupabaseURL, cfg.SupabaseServiceRoleKey, cfg.SupabaseStorageBucket)
	authAdminClient := users.NewClient(cfg.SupabaseURL, cfg.SupabaseServiceRoleKey)
	adm := handlers.NewAdminHandler(pool, ordersSvc, purchasesSvc, storageClient, authAdminClient)

	var verifier *auth.JWKSVerifier
	if cfg.SupabaseJWKSURL != "" && cfg.SupabaseURL != "" {
		verifier = auth.NewJWKSVerifier(cfg.SupabaseJWKSURL, cfg.SupabaseURL+"/auth/v1")
	}

	r.Route("/api/v1", func(v1 chi.Router) {
		v1.Get("/categories", pub.ListCategories)
		v1.Get("/categories/{slug}", pub.GetCategoryBySlug)
		v1.Get("/banners", pub.ListBanners)
		v1.Get("/store/settings", pub.GetStoreSettings)
		v1.Get("/products", pub.ListProducts)
		v1.Get("/products/{slug}", pub.GetProductBySlug)
		v1.Get("/search", pub.SearchProducts)
		v1.Get("/delivery/zones", pub.ListDeliveryZones)

		// Authentification client dédiée (isolée de l'admin)
		v1.Route("/auth", func(cr chi.Router) {
			cr.With(middleware.RateLimit(12, 10*time.Minute)).Post("/register", custAuth.Register)
			cr.With(middleware.RateLimit(15, 5*time.Minute)).Post("/login", custAuth.Login)
			cr.Post("/logout", custAuth.Logout)
			cr.With(custAuth.RequireCustomerAuth).Get("/me", custAuth.Me)
			cr.With(custAuth.RequireCustomerAuth).Patch("/me", custAuth.UpdateMe)
			cr.With(custAuth.RequireCustomerAuth).Get("/orders", custAuth.ListOrders)
			cr.With(custAuth.RequireCustomerAuth, middleware.RateLimit(5, 10*time.Minute)).Post("/telegram/link-code", telegramHandler.CreateLinkCode)
		})

		v1.With(custAuth.RequireCustomerAuth, middleware.RateLimit(20, time.Minute)).Post("/orders", pub.CreateOrder)
		v1.With(middleware.RateLimit(12, time.Minute)).Get("/orders/track", pub.TrackOrder)

		v1.Route("/admin", func(ar chi.Router) {
			ar.Use(middleware.RequireAuth(verifier, pool))
			ar.Get("/me", adm.Me)
			ar.Get("/dashboard", adm.Dashboard)

			// Produits & Variantes
			ar.Get("/products", adm.ListAdminProducts)
			ar.With(middleware.RequireRoles("admin", "manager")).Post("/products", adm.CreateProduct)
			ar.Get("/products/{id}", adm.GetProductByID)
			ar.With(middleware.RequireRoles("admin", "manager")).Put("/products/{id}", adm.UpdateProduct)
			ar.With(middleware.RequireRoles("admin")).Delete("/products/{id}", adm.DeleteProduct)
			ar.With(middleware.RequireRoles("admin", "manager")).Patch("/products/{id}/publish", adm.PublishProduct)
			ar.With(middleware.RequireRoles("admin", "manager")).Post("/products/{id}/variants", adm.CreateVariant)
			ar.With(middleware.RequireRoles("admin", "manager")).Delete("/products/{id}/variants/{variantId}", adm.DeleteVariant)

			// Catégories (409 si des produits sont rattachés)
			ar.Get("/categories", adm.ListAdminCategories)
			ar.With(middleware.RequireRoles("admin", "manager")).Post("/categories", adm.CreateCategory)
			ar.With(middleware.RequireRoles("admin", "manager")).Put("/categories/{id}", adm.UpdateCategory)
			ar.With(middleware.RequireRoles("admin", "manager")).Delete("/categories/{id}", adm.DeleteCategory)

			// Médias Supabase Storage (upload/suppression sécurisée, aucun stockage local)
			ar.With(middleware.RequireRoles("admin", "manager")).Post("/media", adm.UploadMedia)
			ar.With(middleware.RequireRoles("admin", "manager")).Delete("/media", adm.DeleteMedia)

			// Commandes & Livraisons
			ar.Get("/orders", adm.ListOrders)
			ar.Get("/orders/{id}", adm.GetOrderDetail)
			ar.With(middleware.RequireRoles("admin", "manager", "order_manager")).Post("/orders/{id}/confirm", adm.ConfirmOrder)
			ar.With(middleware.RequireRoles("admin", "manager", "order_manager")).Post("/orders/{id}/cancel", adm.CancelOrder)
			ar.With(middleware.RequireRoles("admin", "manager", "order_manager", "delivery_manager")).Patch("/orders/{id}/status", adm.UpdateOrderStatus)
			ar.With(middleware.RequireRoles("admin", "manager", "order_manager", "delivery_manager")).Post("/orders/{id}/collect-payment", adm.CollectPayment)

			ar.Get("/deliveries", adm.ListDeliveries)
			ar.With(middleware.RequireRoles("admin", "manager", "delivery_manager")).Post("/deliveries/assign", adm.AssignCourier)

			// Stocks & Approvisionnements
			ar.Get("/inventory", adm.GetInventory)
			ar.With(middleware.RequireRoles("admin", "manager", "inventory_manager")).Post("/inventory/movements", adm.CreateStockMovement)
			ar.Get("/suppliers", adm.ListSuppliers)
			ar.With(middleware.RequireRoles("admin", "manager", "inventory_manager")).Post("/suppliers", adm.CreateSupplier)
			ar.With(middleware.RequireRoles("admin", "manager", "inventory_manager")).Put("/suppliers/{id}", adm.UpdateSupplier)
			ar.Get("/purchases", adm.ListPurchases)
			ar.With(middleware.RequireRoles("admin", "manager", "inventory_manager")).Post("/purchases", adm.CreatePurchase)
			ar.With(middleware.RequireRoles("admin", "manager", "inventory_manager")).Post("/purchases/{id}/receive", adm.ReceivePurchase)

			// Clients & Rapports
			ar.Get("/customers", adm.ListCustomers)
			ar.Get("/customers/{id}", adm.GetCustomerByID)
			ar.Get("/reports/sales", adm.SalesReport)
			ar.Get("/reports/products", adm.ProductsReport)
			ar.Get("/reports/profitability", adm.ProfitabilityReport)

			// Zones de livraison, Promotions & Bannières
			ar.Get("/delivery-zones", adm.ListDeliveryZones)
			ar.With(middleware.RequireRoles("admin", "manager", "delivery_manager")).Post("/delivery-zones", adm.CreateDeliveryZone)
			ar.With(middleware.RequireRoles("admin", "manager", "delivery_manager")).Put("/delivery-zones/{id}", adm.UpdateDeliveryZone)
			ar.Get("/promotions", adm.ListPromotions)
			ar.With(middleware.RequireRoles("admin", "manager")).Post("/promotions", adm.CreatePromotion)
			ar.With(middleware.RequireRoles("admin", "manager")).Delete("/promotions/{id}", adm.DeletePromotion)
			ar.Get("/banners", adm.ListBanners)
			ar.With(middleware.RequireRoles("admin", "manager")).Post("/banners", adm.CreateBanner)
			ar.With(middleware.RequireRoles("admin", "manager")).Put("/banners/{id}", adm.UpdateBanner)
			ar.With(middleware.RequireRoles("admin", "manager")).Delete("/banners/{id}", adm.DeleteBanner)

			// RBAC, Paramètres & Audit
			ar.With(middleware.RequireRoles("owner", "admin")).Get("/users", adm.ListUsers)
			ar.With(middleware.RequireRoles("owner")).Post("/users", adm.CreateUser)
			ar.With(middleware.RequireRoles("owner")).Patch("/users/{id}/role", adm.UpdateUserRole)
			ar.Get("/settings", adm.GetSettings)
			ar.With(middleware.RequireRoles("owner", "admin")).Put("/settings", adm.UpdateSettings)
			ar.With(middleware.RequireRoles("owner", "admin")).Get("/audit-logs", adm.ListAuditLogs)
		})
	})

	return r
}
