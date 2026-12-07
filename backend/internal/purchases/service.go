package purchases

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AllocationMethod string

const (
	AllocateByValue    AllocationMethod = "value"
	AllocateByQuantity AllocationMethod = "quantity"
	AllocateByWeight   AllocationMethod = "weight"
)

var ErrAlreadyReceived = errors.New("cet approvisionnement a déjà été réceptionné")
var ErrPurchaseNotFound = errors.New("approvisionnement introuvable")

type LandedCostItem struct {
	ItemID            uuid.UUID
	ProductID         string
	QuantityReceived  int64
	PurchaseUnitXOF   int64
	UnitWeightKg      float64
	LandedUnitCostXOF int64
}

type CommonImportCosts struct {
	TransportXOF int64
	InsuranceXOF int64
	CustomsXOF   int64
	ForwarderXOF int64
	OtherXOF     int64
}

// ComputeLandedCosts répartit les coûts communs d'importation (Chine -> Abidjan)
// en entiers XOF sans perte de centimes via répartition proportionnelle exacte.
func ComputeLandedCosts(items []LandedCostItem, common CommonImportCosts, method AllocationMethod) ([]LandedCostItem, error) {
	if len(items) == 0 {
		return nil, errors.New("aucune ligne d'approvisionnement")
	}

	totalCommon := common.TransportXOF + common.InsuranceXOF + common.CustomsXOF + common.ForwarderXOF + common.OtherXOF
	weights := make([]int64, len(items))
	var sumWeights int64

	for i, it := range items {
		if it.QuantityReceived <= 0 {
			return nil, errors.New("la quantité reçue doit être strictement positive")
		}
		switch method {
		case AllocateByQuantity:
			weights[i] = it.QuantityReceived
		case AllocateByWeight:
			w := int64(it.UnitWeightKg * 1000)
			if w <= 0 {
				w = 500
			}
			weights[i] = w * it.QuantityReceived
		default: // value
			v := it.PurchaseUnitXOF * it.QuantityReceived
			if v <= 0 {
				v = it.QuantityReceived
			}
			weights[i] = v
		}
		sumWeights += weights[i]
	}

	if sumWeights <= 0 {
		return nil, errors.New("base de répartition nulle")
	}

	out := make([]LandedCostItem, len(items))
	var allocatedSoFar int64
	for i, it := range items {
		out[i] = it
		var share int64
		if i == len(items)-1 {
			share = totalCommon - allocatedSoFar
		} else {
			share = (totalCommon * weights[i]) / sumWeights
			allocatedSoFar += share
		}
		lineTotal := (it.PurchaseUnitXOF * it.QuantityReceived) + share
		out[i].LandedUnitCostXOF = lineTotal / it.QuantityReceived
	}
	return out, nil
}

type Service struct {
	pool *pgxpool.Pool
}

func NewService(pool *pgxpool.Pool) *Service {
	return &Service{pool: pool}
}

// ReceivePurchaseOrder valide la réception en base, calcule le coût rendu Abidjan et crédite les stocks atomiquement.
func (s *Service) ReceivePurchaseOrder(ctx context.Context, poID, actorUserID uuid.UUID, overrides map[uuid.UUID]int64) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var reference, status, method string
	var common CommonImportCosts
	err = tx.QueryRow(ctx,
		`SELECT reference, status, allocation_method, transport_cost_xof, insurance_cost_xof, customs_cost_xof, forwarder_cost_xof, other_costs_xof
		 FROM purchase_orders WHERE id = $1 FOR UPDATE`,
		poID,
	).Scan(&reference, &status, &method, &common.TransportXOF, &common.InsuranceXOF, &common.CustomsXOF, &common.ForwarderXOF, &common.OtherXOF)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrPurchaseNotFound
		}
		return err
	}
	if status == "received" {
		return ErrAlreadyReceived
	}

	rows, err := tx.Query(ctx,
		`SELECT id, product_id, quantity_ordered, purchase_unit_price, unit_weight_kg
		 FROM purchase_order_items WHERE purchase_order_id = $1`,
		poID,
	)
	if err != nil {
		return err
	}

	var items []LandedCostItem
	for rows.Next() {
		var itemID, prodID uuid.UUID
		var qtyOrdered, unitPrice int64
		var weight float64
		if err := rows.Scan(&itemID, &prodID, &qtyOrdered, &unitPrice, &weight); err != nil {
			rows.Close()
			return err
		}
		qtyRec := qtyOrdered
		if ov, ok := overrides[itemID]; ok && ov > 0 {
			qtyRec = ov
		}
		items = append(items, LandedCostItem{
			ItemID:           itemID,
			ProductID:        prodID.String(),
			QuantityReceived: qtyRec,
			PurchaseUnitXOF:  unitPrice,
			UnitWeightKg:     weight,
		})
	}
	rows.Close()

	computed, err := ComputeLandedCosts(items, common, AllocationMethod(method))
	if err != nil {
		return err
	}

	for _, it := range computed {
		prodUUID, err := uuid.Parse(it.ProductID)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx,
			`UPDATE purchase_order_items SET quantity_received = $1, landed_unit_cost_xof = $2 WHERE id = $3`,
			it.QuantityReceived, it.LandedUnitCostXOF, it.ItemID,
		); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx,
			`UPDATE products SET purchase_cost_xof = $1, landed_cost_xof = $2, updated_at = NOW() WHERE id = $3`,
			it.PurchaseUnitXOF, it.LandedUnitCostXOF, prodUUID,
		); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx,
			`UPDATE inventory SET quantity_on_hand = quantity_on_hand + $1, updated_at = NOW() WHERE product_id = $2 AND variant_id IS NULL`,
			it.QuantityReceived, prodUUID,
		); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx,
			`INSERT INTO stock_movements (product_id, movement_type, quantity, reference_type, reference_id, reason, actor_user_id)
			 VALUES ($1, 'purchase_receipt', $2, 'purchase_order', $3, $4, $5)`,
			prodUUID, it.QuantityReceived, poID.String(), "Réception approvisionnement "+reference, actorUserID,
		); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(ctx, `UPDATE purchase_orders SET status = 'received', received_at = NOW() WHERE id = $1`, poID); err != nil {
		return err
	}

	return tx.Commit(ctx)
}
