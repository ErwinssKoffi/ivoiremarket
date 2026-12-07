import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../services/api';
import type { DeliveryZone } from '../../types';
import { formatXOF } from '../../utils/format';
import { Button, LoadingSkeleton, PageHeader } from '../../components/ui';

export function DeliveryInfoPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['public-delivery-zones'],
    queryFn: () => apiRequest<DeliveryZone[]>('/delivery/zones'),
  });

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader
        title="Livraison en Côte d'Ivoire"
        subtitle="Tarifs transparents par commune d'Abidjan et villes de l'intérieur, avec paiement à la réception."
      />
      {isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Ville</th>
                <th className="px-4 py-3 font-medium">Commune</th>
                <th className="px-4 py-3 font-medium">Secteurs</th>
                <th className="px-4 py-3 font-medium">Délai estimé</th>
                <th className="px-4 py-3 font-medium text-right">Tarif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data || []).map((z) => (
                <tr key={z.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-[#0F172A]">{z.city}</td>
                  <td className="px-4 py-3">{z.commune}</td>
                  <td className="px-4 py-3 text-slate-600">{z.neighborhood}</td>
                  <td className="px-4 py-3 text-slate-600">{z.estimated_delivery}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#0F172A]">
                    {formatXOF(z.delivery_fee_xof)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function StaticContentPage({
  title,
  subtitle,
  sections,
}: {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; body: string }>;
}) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <PageHeader title={title} subtitle={subtitle} />
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        {sections.map((s, idx) => (
          <section key={idx} className="space-y-2">
            <h2 className="text-lg font-semibold text-[#0F172A]">{s.heading}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{s.body}</p>
          </section>
        ))}
      </div>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
      <p className="font-mono text-sm font-semibold text-amber-700">404</p>
      <h1 className="text-3xl font-bold text-[#0F172A]">Page introuvable</h1>
      <p className="text-sm text-slate-600">La page demandée n'existe pas ou a été déplacée.</p>
      <Link to="/">
        <Button className="mt-2">Retour à l'accueil</Button>
      </Link>
    </div>
  );
}
