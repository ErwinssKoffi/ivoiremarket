import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    catalog_browsing: {
      executor: 'ramping-vus',
      startVUs: 2,
      stages: [
        { duration: '15s', target: 15 },
        { duration: '30s', target: 25 },
        { duration: '10s', target: 0 },
      ],
    },
    checkout_burst: {
      executor: 'shared-iterations',
      vus: 10,
      iterations: 30,
      startTime: '10s',
      exec: 'checkoutFlow',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.K6_BASE_URL || 'http://127.0.0.1:8080/api/v1';
const CUSTOMER_TOKEN = __ENV.K6_CUSTOMER_TOKEN;

if (!CUSTOMER_TOKEN) {
  throw new Error('K6_CUSTOMER_TOKEN doit être un JWT client valide pour tester le checkout.');
}

export default function () {
  const cats = http.get(`${BASE_URL}/categories`);
  check(cats, { 'categories 200': (r) => r.status === 200 });

  const prods = http.get(`${BASE_URL}/products?limit=24`);
  check(prods, { 'products 200': (r) => r.status === 200 });

  const zones = http.get(`${BASE_URL}/delivery/zones`);
  check(zones, { 'zones 200': (r) => r.status === 200 });

  sleep(1);
}

export function checkoutFlow() {
  const prodsRes = http.get(`${BASE_URL}/products?limit=1`);
  const zonesRes = http.get(`${BASE_URL}/delivery/zones`);
  if (prodsRes.status !== 200 || zonesRes.status !== 200) return;

  const products = prodsRes.json('data.items') || [];
  const zones = zonesRes.json('data') || [];
  if (products.length === 0 || zones.length === 0) return;

  const key = `k6-${__VU}-${__ITER}-${Date.now()}`;
  const payload = JSON.stringify({
    first_name: 'Client',
    last_name: `Load${__VU}`,
    customer_phone: `07${String(__VU).padStart(2, '0')}112233`,
    delivery_zone_id: zones[0].id,
    delivery_address: 'Cocody Angré',
    delivery_landmark: 'Carrefour Prière',
    items: [{ product_id: products[0].id, quantity: 1 }],
  });

  const res = http.post(`${BASE_URL}/orders`, payload, {
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
      Authorization: `Bearer ${CUSTOMER_TOKEN}`,
    },
  });

  // Seuls 201 (créée) ou 409 (stock épuisé sans survente) sont acceptables
  check(res, {
    'no 5xx or oversell': (r) => r.status === 201 || r.status === 409,
  });
}
