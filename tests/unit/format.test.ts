import test from 'node:test';
import assert from 'node:assert/strict';
import { formatXOF, ORDER_STATUS_META, PAYMENT_STATUS_META, PRODUCT_STATUS_META } from '../../src/utils/format.ts';

test('formatXOF formats integer FCFA amounts safely', () => {
  assert.match(formatXOF(15000), /15[\s\u00a0\u202f]000 FCFA/);
  assert.equal(formatXOF(0), '0 FCFA');
  assert.equal(formatXOF(Number.NaN), '0 FCFA');
  assert.match(formatXOF(12500.4), /12[\s\u00a0\u202f]500 FCFA/);
});

test('status metadata covers every order, payment, and product lifecycle state', () => {
  const orderStates = [
    'pending_confirmation',
    'confirmed',
    'preparing',
    'ready_for_delivery',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'refused',
    'returned',
  ] as const;

  for (const st of orderStates) {
    assert.ok(ORDER_STATUS_META[st]?.label.length > 0);
    assert.ok(ORDER_STATUS_META[st]?.tone.length > 0);
  }

  for (const pst of ['unpaid', 'paid', 'refunded'] as const) {
    assert.ok(PAYMENT_STATUS_META[pst]?.label.length > 0);
  }

  for (const prst of ['draft', 'published', 'archived'] as const) {
    assert.ok(PRODUCT_STATUS_META[prst]?.label.length > 0);
  }
});

test('integer landed cost allocation preserves total common charges without rounding drift', () => {
  const commonCharges = 25000;
  const items = [
    { qty: 10, unitPrice: 3000 },
    { qty: 5, unitPrice: 4000 },
    { qty: 3, unitPrice: 5000 },
  ];
  const weights = items.map((it) => it.qty * it.unitPrice);
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  let allocated = 0;
  const shares = weights.map((w, idx) => {
    const share = idx === weights.length - 1 ? commonCharges - allocated : Math.floor((commonCharges * w) / totalWeight);
    if (idx < weights.length - 1) allocated += share;
    return share;
  });

  assert.equal(shares.reduce((a, b) => a + b, 0), commonCharges);
});
