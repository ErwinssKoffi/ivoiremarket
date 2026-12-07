package services

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/ivoiremarche/marketplace/backend/internal/db"
	"github.com/ivoiremarche/marketplace/backend/internal/models"
)

var (
	ErrCollectionAlreadyPaid = errors.New("encaissement déjà enregistré pour cette commande")
	ErrOrderNotDelivered     = errors.New("la commande doit être livrée avant confirmation finale d'encaissement")
)

// CommerceService orchestre les règles métier sur les produits en brouillon, commandes COD et encaissements séparés.
type CommerceService struct {
	store *db.Store
}

func NewCommerceService(store *db.Store) *CommerceService {
	return &CommerceService{store: store}
}

// CreateDraftProduct crée un produit strictement en statut 'draft' avec un stock initial égal à zéro.
func (s *CommerceService) CreateDraftProduct(
	ctx context.Context,
	categoryID uuid.UUID,
	sku, slug, name, shortDesc, desc string,
	suggestedPriceXOF int64,
) (*models.Product, error) {
	var created models.Product
	err := s.store.ExecTx(ctx, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			INSERT INTO products (
				category_id, sku, slug, name, short_description, description,
				stock_quantity, suggested_sale_price_xof, status
			) VALUES ($1, $2, $3, $4, $5, $6, 0, $7, 'draft')
			RETURNING id, category_id, sku, slug, name, short_description, description,
				stock_quantity, sale_price_xof, suggested_sale_price_xof, status, is_featured, is_active, created_at, updated_at
		`, categoryID, sku, slug, name, shortDesc, desc, suggestedPriceXOF).Scan(
			&created.ID, &created.CategoryID, &created.SKU, &created.Slug, &created.Name,
			&created.ShortDescription, &created.Description, &created.StockQuantity,
			&created.SalePriceXOF, &created.SuggestedSalePriceXOF, &created.Status,
			&created.IsFeatured, &created.IsActive, &created.CreatedAt, &created.UpdatedAt,
		)
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO inventory (product_id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold)
			VALUES ($1, NULL, 0, 0, 5)
		`, created.ID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

// RecordCollection enregistre un encaissement réel dans `collections`, indépendamment de la livraison.
func (s *CommerceService) RecordCollection(
	ctx context.Context,
	orderID uuid.UUID,
	collectedBy string,
	verifiedBy uuid.UUID,
	notes string,
) (*models.Collection, error) {
	var col models.Collection
	err := s.store.ExecTx(ctx, func(tx pgx.Tx) error {
		var orderStatus, paymentStatus string
		var totalXOF int64
		err := tx.QueryRow(ctx, `
			SELECT status, payment_status, total_xof
			FROM orders
			WHERE id = $1
			FOR UPDATE
		`, orderID).Scan(&orderStatus, &paymentStatus, &totalXOF)
		if err != nil {
			return err
		}
		if paymentStatus == "paid" {
			return ErrCollectionAlreadyPaid
		}
		if orderStatus != string(models.OrderDelivered) {
			return ErrOrderNotDelivered
		}

		err = tx.QueryRow(ctx, `
			INSERT INTO collections (
				order_id, method, expected_amount_xof, collected_amount_xof,
				status, collected_by, verified_by_user_id, collected_at, notes
			) VALUES ($1, 'cash_on_delivery', $2, $2, 'collected', $3, $4, NOW(), $5)
			RETURNING id, order_id, method, expected_amount_xof, collected_amount_xof,
				status, collected_by, verified_by_user_id, collected_at, notes, created_at, updated_at
		`, orderID, totalXOF, collectedBy, verifiedBy, notes).Scan(
			&col.ID, &col.OrderID, &col.Method, &col.ExpectedAmountXOF, &col.CollectedAmountXOF,
			&col.Status, &col.CollectedBy, &col.VerifiedByUserID, &col.CollectedAt,
			&col.Notes, &col.CreatedAt, &col.UpdatedAt,
		)
		if err != nil {
			return err
		}

		_, err = tx.Exec(ctx, `
			UPDATE orders SET payment_status = 'paid', updated_at = NOW() WHERE id = $1
		`, orderID)
		return err
	})
	if err != nil {
		return nil, err
	}
	return &col, nil
}
