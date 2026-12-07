package orders

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/ivoiremarche/marketplace/backend/internal/purchases"
)

func openTestPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("TEST_DATABASE_URL non défini : tests d'intégration PostgreSQL ignorés")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("connexion PostgreSQL échouée: %v", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		t.Fatalf("ping PostgreSQL échoué: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

type pgFixture struct {
	actorID    uuid.UUID
	categoryID uuid.UUID
	productID  uuid.UUID
	zoneID     uuid.UUID
	supplierID uuid.UUID
}

func seedIntegrationFixture(t *testing.T, pool *pgxpool.Pool, initialStock int) pgFixture {
	t.Helper()
	ctx := context.Background()
	suffix := uuid.NewString()[:8]

	f := pgFixture{
		actorID:    uuid.New(),
		categoryID: uuid.New(),
		productID:  uuid.New(),
		zoneID:     uuid.New(),
		supplierID: uuid.New(),
	}

	if _, err := pool.Exec(ctx,
		`INSERT INTO user_profiles (id, auth_user_id, full_name, email, is_active) VALUES ($1, $2, $3, $4, TRUE)`,
		f.actorID, uuid.New(), "Test Owner "+suffix, fmt.Sprintf("owner-%s@test.ivoiremarche.ci", suffix),
	); err != nil {
		t.Fatalf("seed user_profiles: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO user_roles (user_id, role) VALUES ($1, 'owner')`, f.actorID,
	); err != nil {
		t.Fatalf("seed user_roles: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO categories (id, name, slug, is_active) VALUES ($1, $2, $3, TRUE)`,
		f.categoryID, "Cat Test "+suffix, "cat-test-"+suffix,
	); err != nil {
		t.Fatalf("seed categories: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO products (id, category_id, sku, slug, name, sale_price_xof, landed_cost_xof, status, is_active)
		 VALUES ($1, $2, $3, $4, $5, 15000, 8500, 'published', TRUE)`,
		f.productID, f.categoryID, "SKU-IT-"+suffix, "prod-it-"+suffix, "Produit Intégration "+suffix,
	); err != nil {
		t.Fatalf("seed products: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
		 VALUES ($1, NULL, $2, 0, 2)`,
		f.productID, initialStock,
	); err != nil {
		t.Fatalf("seed inventory: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO delivery_zones (id, city, commune, neighborhood, delivery_fee_xof, estimated_delivery, is_active)
		 VALUES ($1, 'Abidjan', 'Cocody', 'Angré Test', 1500, '24h', TRUE)`,
		f.zoneID,
	); err != nil {
		t.Fatalf("seed delivery_zones: %v", err)
	}
	if _, err := pool.Exec(ctx,
		`INSERT INTO suppliers (id, company_name, country, platform) VALUES ($1, $2, 'Chine', 'Alibaba')`,
		f.supplierID, "Shenzhen Test "+suffix,
	); err != nil {
		t.Fatalf("seed suppliers: %v", err)
	}

	t.Cleanup(func() {
		c := context.Background()
		_, _ = pool.Exec(c, `DELETE FROM stock_movements WHERE product_id = $1`, f.productID)
		_, _ = pool.Exec(c, `DELETE FROM stock_reservations WHERE product_id = $1`, f.productID)
		_, _ = pool.Exec(c, `DELETE FROM orders WHERE id IN (SELECT order_id FROM order_items WHERE product_id = $1)`, f.productID)
		_, _ = pool.Exec(c, `DELETE FROM purchase_orders WHERE supplier_id = $1`, f.supplierID)
		_, _ = pool.Exec(c, `DELETE FROM products WHERE id = $1`, f.productID)
		_, _ = pool.Exec(c, `DELETE FROM categories WHERE id = $1`, f.categoryID)
		_, _ = pool.Exec(c, `DELETE FROM delivery_zones WHERE id = $1`, f.zoneID)
		_, _ = pool.Exec(c, `DELETE FROM suppliers WHERE id = $1`, f.supplierID)
		_, _ = pool.Exec(c, `DELETE FROM user_profiles WHERE id = $1`, f.actorID)
	})

	return f
}

// TestPGConcurrentConfirmAndReserve vérifie qu'avec SELECT ... FOR UPDATE sur PostgreSQL réel,
// 12 confirmations simultanées pour 1 unité sur un stock de 5 ne produisent aucune survente.
func TestPGConcurrentConfirmAndReserve(t *testing.T) {
	pool := openTestPool(t)
	fix := seedIntegrationFixture(t, pool, 5)
	svc := NewService(pool)
	ctx := context.Background()

	const totalOrders = 12
	orderIDs := make([]uuid.UUID, 0, totalOrders)
	for i := 0; i < totalOrders; i++ {
		res, err := svc.CreateOrder(ctx, "", CreateOrderInput{
			FirstName:     "Client",
			LastName:      fmt.Sprintf("Test%d", i),
			CustomerPhone: fmt.Sprintf("07010203%02d", i),
			ZoneID:        fix.zoneID,
			Address:       "Cocody Angré 8e tranche",
			Landmark:      "Pharmacie des Jardins",
			Items:         []OrderItemInput{{ProductID: fix.productID, Quantity: 1}},
		})
		if err != nil {
			t.Fatalf("création commande %d échouée: %v", i, err)
		}
		orderIDs = append(orderIDs, res.ID)
	}

	var successes, outOfStock, otherErr atomic.Int32
	start := make(chan struct{})
	var wg sync.WaitGroup
	for _, oid := range orderIDs {
		wg.Add(1)
		go func(id uuid.UUID) {
			defer wg.Done()
			<-start
			err := svc.ConfirmAndReserve(ctx, id, fix.actorID)
			switch {
			case err == nil:
				successes.Add(1)
			case errors.Is(err, ErrInsufficientStock):
				outOfStock.Add(1)
			default:
				otherErr.Add(1)
				t.Errorf("erreur inattendue sur ConfirmAndReserve(%s): %v", id, err)
			}
		}(oid)
	}
	close(start)
	wg.Wait()

	if otherErr.Load() != 0 {
		t.Fatalf("erreurs inattendues: %d", otherErr.Load())
	}
	if successes.Load() != 5 {
		t.Fatalf("attendu exactement 5 confirmations, obtenu %d", successes.Load())
	}
	if outOfStock.Load() != totalOrders-5 {
		t.Fatalf("attendu %d refus ErrInsufficientStock, obtenu %d", totalOrders-5, outOfStock.Load())
	}

	var onHand, reserved int
	if err := pool.QueryRow(ctx,
		`SELECT quantity_on_hand, quantity_reserved FROM inventory WHERE product_id = $1 AND variant_id IS NULL`,
		fix.productID,
	).Scan(&onHand, &reserved); err != nil {
		t.Fatalf("lecture inventory: %v", err)
	}
	if onHand != 5 || reserved != 5 {
		t.Fatalf("invariant stock rompu: on_hand=%d reserved=%d (attendu 5/5)", onHand, reserved)
	}
}

// TestPGCreateOrderIdempotencyKey vérifie la réexécution idempotente et le rejet 409 sur payload différent.
func TestPGCreateOrderIdempotencyKey(t *testing.T) {
	pool := openTestPool(t)
	fix := seedIntegrationFixture(t, pool, 10)
	svc := NewService(pool)
	ctx := context.Background()

	idemKey := "idem-" + uuid.NewString()
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM idempotency_keys WHERE key = $1`, idemKey)
	})

	input := CreateOrderInput{
		FirstName:     "Awa",
		LastName:      "Koné",
		CustomerPhone: "05 44 55 66 77",
		ZoneID:        fix.zoneID,
		Address:       "Marcory Zone 4",
		Landmark:      "Carrefour Prima",
		Items:         []OrderItemInput{{ProductID: fix.productID, Quantity: 2}},
	}

	first, err := svc.CreateOrder(ctx, idemKey, input)
	if err != nil {
		t.Fatalf("premier CreateOrder échoué: %v", err)
	}
	if first.TotalXOF != 2*15000+1500 {
		t.Fatalf("total attendu 31500 FCFA, reçu %d", first.TotalXOF)
	}

	replay, err := svc.CreateOrder(ctx, idemKey, input)
	if err != nil {
		t.Fatalf("replay idempotent échoué: %v", err)
	}
	if replay.ID != first.ID || replay.OrderNumber != first.OrderNumber {
		t.Fatalf("replay a créé une commande distincte: %s vs %s", replay.OrderNumber, first.OrderNumber)
	}

	mutated := input
	mutated.Items = []OrderItemInput{{ProductID: fix.productID, Quantity: 3}}
	if _, err := svc.CreateOrder(ctx, idemKey, mutated); !errors.Is(err, ErrIdempotencyConflict) {
		t.Fatalf("payload différent doit renvoyer ErrIdempotencyConflict, reçu %v", err)
	}
}

// TestPGReceivePurchaseOrderLandedCost vérifie la réception transactionnelle d'un approvisionnement,
// la répartition entière des coûts d'approche FCFA et le blocage de la double réception.
func TestPGReceivePurchaseOrderLandedCost(t *testing.T) {
	pool := openTestPool(t)
	fix := seedIntegrationFixture(t, pool, 0)
	poSvc := purchases.NewService(pool)
	ctx := context.Background()

	poID := uuid.New()
	ref := "PO-IT-" + uuid.NewString()[:6]
	if _, err := pool.Exec(ctx, `
		INSERT INTO purchase_orders (
		  id, supplier_id, reference, status, allocation_method,
		  purchase_amount, transport_cost_xof, customs_cost_xof, total_cost_xof
		) VALUES ($1, $2, $3, 'ordered', 'value', 40000, 12000, 8000, 60000)`,
		poID, fix.supplierID, ref,
	); err != nil {
		t.Fatalf("insert purchase_order: %v", err)
	}
	if _, err := pool.Exec(ctx, `
		INSERT INTO purchase_order_items (purchase_order_id, product_id, quantity_ordered, purchase_unit_price, unit_weight_kg)
		VALUES ($1, $2, 10, 4000, 0.5)`,
		poID, fix.productID,
	); err != nil {
		t.Fatalf("insert purchase_order_items: %v", err)
	}

	if err := poSvc.ReceivePurchaseOrder(ctx, poID, fix.actorID, nil); err != nil {
		t.Fatalf("ReceivePurchaseOrder échoué: %v", err)
	}
	if err := poSvc.ReceivePurchaseOrder(ctx, poID, fix.actorID, nil); !errors.Is(err, purchases.ErrAlreadyReceived) {
		t.Fatalf("double réception doit renvoyer ErrAlreadyReceived, reçu %v", err)
	}

	var landedCost int64
	var onHand int
	if err := pool.QueryRow(ctx, `SELECT landed_cost_xof FROM products WHERE id = $1`, fix.productID).Scan(&landedCost); err != nil {
		t.Fatalf("lecture landed_cost_xof: %v", err)
	}
	if landedCost != 6000 {
		t.Fatalf("coût rendu attendu 6000 FCFA ((40000+20000)/10), obtenu %d", landedCost)
	}
	if err := pool.QueryRow(ctx, `SELECT quantity_on_hand FROM inventory WHERE product_id = $1 AND variant_id IS NULL`, fix.productID).Scan(&onHand); err != nil {
		t.Fatalf("lecture inventory: %v", err)
	}
	if onHand != 10 {
		t.Fatalf("stock attendu 10 après réception, obtenu %d", onHand)
	}
}
