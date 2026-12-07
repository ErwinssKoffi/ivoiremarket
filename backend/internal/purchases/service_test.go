package purchases

import (
	"testing"

	"github.com/google/uuid"
)

func TestComputeLandedCostsByValueIntegerXOF(t *testing.T) {
	items := []LandedCostItem{
		{ItemID: uuid.New(), ProductID: "p1", QuantityReceived: 10, PurchaseUnitXOF: 1000, UnitWeightKg: 0.5},
		{ItemID: uuid.New(), ProductID: "p2", QuantityReceived: 5, PurchaseUnitXOF: 2000, UnitWeightKg: 1.0},
	}
	common := CommonImportCosts{TransportXOF: 3000, CustomsXOF: 1000}
	out, err := ComputeLandedCosts(items, common, AllocateByValue)
	if err != nil {
		t.Fatal(err)
	}
	// Valeurs : 10*1000=10000 et 5*2000=10000 -> parts égales de 4000.
	// Coûts rendus unitaires : (10000+2000)/10=1200 et (10000+2000)/5=2400.
	if out[0].LandedUnitCostXOF != 1200 {
		t.Fatalf("coût rendu ligne 1 attendu 1200, reçu %d", out[0].LandedUnitCostXOF)
	}
	if out[1].LandedUnitCostXOF != 2400 {
		t.Fatalf("coût rendu ligne 2 attendu 2400, reçu %d", out[1].LandedUnitCostXOF)
	}
}

func TestComputeLandedCostsRemainderGoesToLastLine(t *testing.T) {
	items := []LandedCostItem{
		{ItemID: uuid.New(), ProductID: "p1", QuantityReceived: 1, PurchaseUnitXOF: 100, UnitWeightKg: 0.5},
		{ItemID: uuid.New(), ProductID: "p2", QuantityReceived: 1, PurchaseUnitXOF: 100, UnitWeightKg: 0.5},
		{ItemID: uuid.New(), ProductID: "p3", QuantityReceived: 1, PurchaseUnitXOF: 100, UnitWeightKg: 0.5},
	}
	// 100 FCFA répartis en 3 parts égales : 33 + 33 + 34 (reste sur la dernière ligne).
	out, err := ComputeLandedCosts(items, CommonImportCosts{TransportXOF: 100}, AllocateByQuantity)
	if err != nil {
		t.Fatal(err)
	}
	if out[0].LandedUnitCostXOF != 133 || out[1].LandedUnitCostXOF != 133 || out[2].LandedUnitCostXOF != 134 {
		t.Fatalf("répartition entière incorrecte: %d, %d, %d", out[0].LandedUnitCostXOF, out[1].LandedUnitCostXOF, out[2].LandedUnitCostXOF)
	}
}

func TestComputeLandedCostsRejectsInvalidInput(t *testing.T) {
	if _, err := ComputeLandedCosts(nil, CommonImportCosts{}, AllocateByValue); err == nil {
		t.Fatal("aucune ligne doit être rejetée")
	}
	bad := []LandedCostItem{{ItemID: uuid.New(), ProductID: "p1", QuantityReceived: 0, PurchaseUnitXOF: 100}}
	if _, err := ComputeLandedCosts(bad, CommonImportCosts{}, AllocateByValue); err == nil {
		t.Fatal("quantité reçue nulle doit être rejetée")
	}
}
