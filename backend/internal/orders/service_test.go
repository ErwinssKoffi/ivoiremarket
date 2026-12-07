package orders

import (
	"testing"

	"github.com/google/uuid"
	"github.com/ivoiremarche/marketplace/backend/internal/purchases"
)

func TestOrderStatusTransitions(t *testing.T) {
	if !CanTransition("pending_confirmation", "confirmed") {
		t.Fatal("pending_confirmation -> confirmed doit être autorisé")
	}
	if CanTransition("pending_confirmation", "delivered") {
		t.Fatal("pending_confirmation -> delivered ne doit pas être autorisé directement")
	}
	if CanTransition("cancelled", "confirmed") {
		t.Fatal("une commande annulée ne doit pas pouvoir être reconfirmée")
	}
	if !CanTransition("out_for_delivery", "delivered") {
		t.Fatal("out_for_delivery -> delivered doit être autorisé")
	}
}

func TestRequestHashDeterminism(t *testing.T) {
	in := CreateOrderInput{
		CustomerName:  "Kouamé Jean",
		CustomerPhone: "+2250701020304",
		ZoneID:        uuid.MustParse("11111111-1111-1111-1111-111111111111"),
		Address:       "Cocody Angré 8e tranche",
		Items: []OrderItemInput{
			{ProductID: uuid.MustParse("22222222-2222-2222-2222-222222222222"), Quantity: 2},
		},
	}
	h1, err := RequestHash(in)
	if err != nil {
		t.Fatal(err)
	}
	h2, err := RequestHash(in)
	if err != nil {
		t.Fatal(err)
	}
	if h1 != h2 {
		t.Fatalf("hash non déterministe: %s != %s", h1, h2)
	}
}

func TestLandedCostAllocation(t *testing.T) {
	items := []purchases.LandedCostItem{
		{ProductID: "p1", QuantityReceived: 100, PurchaseUnitXOF: 4000, UnitWeightKg: 0.4},
		{ProductID: "p2", QuantityReceived: 50, PurchaseUnitXOF: 8000, UnitWeightKg: 0.8},
	}
	common := purchases.CommonImportCosts{
		TransportXOF: 120000,
		CustomsXOF:   80000,
	}
	res, err := purchases.ComputeLandedCosts(items, common, purchases.AllocateByValue)
	if err != nil {
		t.Fatal(err)
	}
	// Total valeur = 400k + 400k = 800k -> 50% / 50% sur 200k communs = 100k chacun
	if res[0].LandedUnitCostXOF != 5000 {
		t.Fatalf("coût rendu p1 attendu 5000, obtenu %d", res[0].LandedUnitCostXOF)
	}
	if res[1].LandedUnitCostXOF != 10000 {
		t.Fatalf("coût rendu p2 attendu 10000, obtenu %d", res[1].LandedUnitCostXOF)
	}
}

func TestNormalizePhoneAndCustomerName(t *testing.T) {
	if got := NormalizePhone("07 01 02 03 04"); got != "+2250701020304" {
		t.Fatalf("attendu +2250701020304, obtenu %s", got)
	}
	if got := NormalizePhone("00225 05 00 11 22 33"); got != "+2250500112233" {
		t.Fatalf("attendu +2250500112233, obtenu %s", got)
	}
	in := CreateOrderInput{FirstName: "Konan", LastName: "Yao"}
	if got := in.ResolvedCustomerName(); got != "Konan Yao" {
		t.Fatalf("attendu Konan Yao, obtenu %s", got)
	}
}
