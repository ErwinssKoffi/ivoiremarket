import { useState } from 'react';
import { Check, Search } from 'lucide-react';
import { apiRequest } from '../../services/api';
import type { OrderStatus, PaymentStatus } from '../../types';
import { formatXOF, ORDER_STATUS_META, PAYMENT_STATUS_META } from '../../utils/format';
import { Button, ErrorState, Input, PageHeader, StatusTag } from '../../components/ui';

interface TrackedOrder {
  order_number: string;
  delivery_city: string;
  delivery_commune: string;
  subtotal_xof: number;
  delivery_fee_xof: number;
  total_xof: number;
  status: OrderStatus;
  payment_status: PaymentStatus;
  created_at: string;
  items: Array<{ product_name_snapshot: string; quantity: number; unit_price_xof: number; total_xof: number }>;
  history: Array<{ new_status: OrderStatus; reason: string; created_at: string }>;
}

const PROGRESS_STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'pending_confirmation', label: 'Commande reçue' },
  { key: 'confirmed', label: 'Confirmée' },
  { key: 'preparing', label: 'Préparation' },
  { key: 'out_for_delivery', label: 'En livraison' },
  { key: 'delivered', label: 'Livrée' },
];

export function OrderTrackingPage() {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackedOrder | null>(null);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await apiRequest<TrackedOrder>(
        `/orders/track?order_number=${encodeURIComponent(orderNumber.trim())}&phone=${encodeURIComponent(phone.trim())}`
      );
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Aucune commande ne correspond à ces informations.');
    } finally {
      setLoading(false);
    }
  };

  const isTerminalNegative = result && ['cancelled', 'refused', 'returned'].includes(result.status);
  const activeStepIndex = result
    ? result.status === 'ready_for_delivery'
      ? 2
      : PROGRESS_STEPS.findIndex((s) => s.key === result.status)
    : -1;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Suivi de commande"
        subtitle="Renseignez votre numéro de commande et le numéro de téléphone utilisé lors de l'achat."
      />

      <form onSubmit={handleTrack} className="bg-white border border-slate-200 rounded-xl p-6 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
        <div className="sm:col-span-5">
          <Input
            label="Numéro de commande"
            id="track_number"
            placeholder="Ex: IVM-20261207-A1B2C3"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            required
          />
        </div>
        <div className="sm:col-span-5">
          <Input
            label="Téléphone du client"
            id="track_phone"
            placeholder="Ex: 07 00 00 00 00"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={loading} className="w-full">
            <Search className="w-4 h-4" />
            <span>{loading ? '...' : 'Suivre'}</span>
          </Button>
        </div>
      </form>

      {error && <ErrorState message={error} />}

      {result && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">Commande</p>
              <p className="text-xl font-bold font-mono text-[#0F172A]">{result.order_number}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {result.delivery_city} · {result.delivery_commune}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatusTag label={ORDER_STATUS_META[result.status].label} tone={ORDER_STATUS_META[result.status].tone} />
              <StatusTag label={PAYMENT_STATUS_META[result.payment_status].label} tone={PAYMENT_STATUS_META[result.payment_status].tone} />
            </div>
          </div>

          {!isTerminalNegative && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {PROGRESS_STEPS.map((step, idx) => {
                const done = idx <= activeStepIndex;
                return (
                  <div
                    key={step.key}
                    className={`p-3 rounded-lg border text-xs ${
                      done ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-slate-50 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {done && <Check className="w-3.5 h-3.5" />}
                      <span>{step.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">Articles commandés</h3>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {result.items.map((it, idx) => (
                <div key={idx} className="px-4 py-3 flex justify-between text-sm">
                  <span>
                    {it.product_name_snapshot} <span className="text-slate-500 font-mono">×{it.quantity}</span>
                  </span>
                  <span className="font-mono tabular-nums font-medium">{formatXOF(it.total_xof)}</span>
                </div>
              ))}
              <div className="px-4 py-3 flex justify-between text-sm bg-slate-50 font-bold text-[#0F172A]">
                <span>Total (livraison incluse : {formatXOF(result.delivery_fee_xof)})</span>
                <span className="font-mono tabular-nums">{formatXOF(result.total_xof)}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">Historique de traitement</h3>
            <ul className="space-y-2 text-xs text-slate-600">
              {result.history.map((h, i) => (
                <li key={i} className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span>
                    <strong className="text-[#0F172A]">{ORDER_STATUS_META[h.new_status]?.label || h.new_status}</strong> — {h.reason}
                  </span>
                  <span className="font-mono text-slate-400">{new Date(h.created_at).toLocaleString('fr-FR')}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
