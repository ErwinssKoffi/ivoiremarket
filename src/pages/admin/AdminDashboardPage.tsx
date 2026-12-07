import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../services/api';
import { formatXOF } from '../../utils/format';
import { Button, ErrorState, LoadingSkeleton, PageHeader, StatCard } from '../../components/ui';

interface DashboardResponse {
  kpis: {
    today_orders: number;
    pending_orders: number;
    confirmed_orders: number;
    delivered_orders: number;
    ordered_revenue_xof: number;
    collected_revenue_xof: number;
    delivered_unpaid_xof: number;
    gross_margin_xof: number;
    average_basket_xof: number;
    delivery_success_rate: number;
    refusal_rate: number;
    out_of_stock_count: number;
    low_stock_count: number;
    draft_products_count: number;
    published_products_count: number;
  };
  sales_series: Array<{ day: string; ordered_xof: number; collected_xof: number; orders_count: number }>;
  top_products: Array<{ name: string; units_sold: number; revenue_xof: number }>;
  category_breakdown: Array<{ category: string; revenue_xof: number; units: number }>;
}

export function AdminDashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiRequest<DashboardResponse>('/admin/dashboard', { auth: true }),
  });

  if (isLoading) return <LoadingSkeleton rows={6} />;
  if (isError || !data) return <ErrorState message="Impossible de charger le tableau de bord." onRetry={() => refetch()} />;

  const k = data.kpis;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Tableau de bord commercial"
        subtitle="Indicateurs calculés en temps réel depuis la base de données (séparation stricte livraison / encaissement)."
        action={
          <Link to="/admin/products">
            <Button variant="primary">Gérer le catalogue ({k.draft_products_count} brouillons)</Button>
          </Link>
        }
      />

      {/* KPIs Financiers & Commandes */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="CA encaissé réel" value={formatXOF(k.collected_revenue_xof)} sublabel={`Commandé : ${formatXOF(k.ordered_revenue_xof)}`} />
        <StatCard
          label="Livré en attente d'encaissement"
          value={formatXOF(k.delivered_unpaid_xof)}
          sublabel="Fonds à remettre par les livreurs"
        />
        <StatCard label="Marge brute réalisée" value={formatXOF(k.gross_margin_xof)} sublabel="Sur commandes encaissées uniquement" />
        <StatCard label="Panier moyen" value={formatXOF(k.average_basket_xof)} sublabel={`${k.today_orders} commande(s) aujourd'hui`} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <StatCard label="En attente" value={k.pending_orders} />
        <StatCard label="En cours" value={k.confirmed_orders} />
        <StatCard label="Livrées" value={k.delivered_orders} />
        <StatCard label="Succès livraison" value={`${k.delivery_success_rate}%`} sublabel={`Refus : ${k.refusal_rate}%`} />
        <StatCard label="Produits publiés" value={k.published_products_count} sublabel={`${k.draft_products_count} brouillons`} />
        <StatCard label="Ruptures / Faibles" value={`${k.out_of_stock_count} / ${k.low_stock_count}`} />
      </div>

      {/* Graphiques réels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-[#0F172A] mb-4">Ventes 30 jours : Commandé vs Encaissé (FCFA)</h2>
          {data.sales_series.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Aucune commande enregistrée sur les 30 derniers jours.
            </div>
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.sales_series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v) => formatXOF(Number(v ?? 0))} />
                  <Legend />
                  <Bar dataKey="ordered_xof" name="Commandé" fill="#1E3A5F" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="collected_xof" name="Encaissé" fill="#D97706" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <h2 className="text-base font-semibold text-[#0F172A] mb-4">Produits les plus commandés</h2>
          {data.top_products.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500">
              Les statistiques apparaîtront dès les premières commandes clients.
            </div>
          ) : (
            <div className="space-y-3">
              {data.top_products.map((tp, idx) => (
                <div key={idx} className="flex items-center justify-between py-2 border-b border-slate-100 text-sm">
                  <span className="font-medium text-[#0F172A] truncate pr-3">{tp.name}</span>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="font-semibold">{tp.units_sold} u.</p>
                    <p className="text-xs text-slate-500">{formatXOF(tp.revenue_xof)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
