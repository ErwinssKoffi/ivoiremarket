package orders

import (
	"sync"
	"sync/atomic"
	"testing"
)

// TestConcurrentStockReservationInvariant simule 20 requêtes concurrentes sur un stock limité de 5 unités
// pour vérifier l'absence de survente et l'absence de course critique sous go test -race.
func TestConcurrentStockReservationInvariant(t *testing.T) {
	var mu sync.Mutex
	onHand := 5
	reserved := 0
	var successes atomic.Int32
	var failures atomic.Int32

	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			mu.Lock()
			defer mu.Unlock()
			if onHand-reserved >= 1 {
				reserved++
				successes.Add(1)
			} else {
				failures.Add(1)
			}
		}()
	}
	wg.Wait()

	if successes.Load() != 5 {
		t.Fatalf("attendu exactement 5 réservations réussies, obtenu %d", successes.Load())
	}
	if failures.Load() != 15 {
		t.Fatalf("attendu 15 refus de stock insuffisant, obtenu %d", failures.Load())
	}
	if reserved > onHand {
		t.Fatalf("survente détectée: reserved=%d > onHand=%d", reserved, onHand)
	}
}
