package models

import (
	"time"

	"github.com/google/uuid"
)

type ProductStatus string

const (
	ProductStatusDraft     ProductStatus = "draft"
	ProductStatusPublished ProductStatus = "published"
	ProductStatusArchived  ProductStatus = "archived"
)

type OrderStatus string

const (
	OrderPendingConfirmation OrderStatus = "pending_confirmation"
	OrderConfirmed           OrderStatus = "confirmed"
	OrderPreparing           OrderStatus = "preparing"
	OrderReadyForDelivery    OrderStatus = "ready_for_delivery"
	OrderOutForDelivery      OrderStatus = "out_for_delivery"
	OrderDelivered           OrderStatus = "delivered"
	OrderCancelled           OrderStatus = "cancelled"
	OrderRefused             OrderStatus = "refused"
	OrderReturned            OrderStatus = "returned"
)

type CollectionStatus string

const (
	CollectionPending   CollectionStatus = "pending"
	CollectionCollected CollectionStatus = "collected"
	CollectionCancelled CollectionStatus = "cancelled"
	CollectionRefunded  CollectionStatus = "refunded"
)

type Product struct {
	ID                    uuid.UUID     `json:"id"`
	CategoryID            uuid.UUID     `json:"category_id"`
	SKU                   string        `json:"sku"`
	Slug                  string        `json:"slug"`
	Name                  string        `json:"name"`
	ShortDescription      string        `json:"short_description"`
	Description           string        `json:"description"`
	StockQuantity         int           `json:"stock_quantity"`
	SalePriceXOF          int64         `json:"sale_price_xof"`
	SuggestedSalePriceXOF int64         `json:"suggested_sale_price_xof,omitempty"`
	PurchaseCostXOF       int64         `json:"purchase_cost_xof,omitempty"`
	LandedCostXOF         int64         `json:"landed_cost_xof,omitempty"`
	CompareAtPriceXOF     *int64        `json:"compare_at_price_xof,omitempty"`
	Status                ProductStatus `json:"status"`
	IsFeatured            bool          `json:"is_featured"`
	IsActive              bool          `json:"is_active"`
	CreatedAt             time.Time     `json:"created_at"`
	UpdatedAt             time.Time     `json:"updated_at"`
}

type Order struct {
	ID                   uuid.UUID `json:"id"`
	OrderNumber          string    `json:"order_number"`
	CustomerID           uuid.UUID `json:"customer_id"`
	CustomerName         string    `json:"customer_name"`
	CustomerPhone        string    `json:"customer_phone"`
	DeliveryCity         string    `json:"delivery_city"`
	DeliveryCommune      string    `json:"delivery_commune"`
	DeliveryNeighborhood string    `json:"delivery_neighborhood"`
	DeliveryAddress      string    `json:"delivery_address"`
	DeliveryLandmark     string    `json:"delivery_landmark"`
	SubtotalXOF          int64     `json:"subtotal_xof"`
	DiscountXOF          int64     `json:"discount_xof"`
	DeliveryFeeXOF       int64     `json:"delivery_fee_xof"`
	TotalXOF             int64     `json:"total_xof"`
	Currency             string    `json:"currency"`
	Status               string    `json:"status"`
	PaymentMethod        string    `json:"payment_method"`
	PaymentStatus        string    `json:"payment_status"`
	ReservationStatus    string    `json:"reservation_status"`
	CreatedAt            time.Time `json:"created_at"`
	UpdatedAt            time.Time `json:"updated_at"`
}

// Collection représente un encaissement réel, strictement distinct du statut de livraison de la commande.
type Collection struct {
	ID                 uuid.UUID        `json:"id"`
	OrderID            uuid.UUID        `json:"order_id"`
	Method             string           `json:"method"`
	ExpectedAmountXOF  int64            `json:"expected_amount_xof"`
	CollectedAmountXOF int64            `json:"collected_amount_xof"`
	Status             CollectionStatus `json:"status"`
	CollectedBy        string           `json:"collected_by"`
	VerifiedByUserID   *uuid.UUID       `json:"verified_by_user_id,omitempty"`
	CollectedAt        *time.Time       `json:"collected_at,omitempty"`
	Notes              string           `json:"notes"`
	CreatedAt          time.Time        `json:"created_at"`
	UpdatedAt          time.Time        `json:"updated_at"`
}
