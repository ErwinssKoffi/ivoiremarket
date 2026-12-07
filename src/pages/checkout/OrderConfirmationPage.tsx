import { Link, useLocation, useParams } from 'react-router-dom';
import { CheckCircle2, MessageCircle, PackageCheck } from 'lucide-react';
import type { OrderSummary } from '../../types';
import { formatXOF } from '../../utils/format';
import { Button } from '../../components/ui';

export function OrderConfirmationPage() {
  const { orderNumber } = useParams();
  const location = useLocation();
  const order = (location.state as { order?: OrderSummary } | null)?.order;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-medium text-emerald-700">Commande enregistrée</p>
            <h1 className="text-2xl font-bold text-[#0F172A] mt-0.5">Merci pour votre commande !</h1>
            <p className="mt-1 text-sm text-slate-600">
              Numéro de suivi : <span className="font-mono font-bold text-[#0F172A]">{orderNumber}</span>
            </p>
          </div>
        </div>

        {order && (
          <div className="border-t border-b border-slate-200 py-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">Destinataire & Adresse</p>
              <p className="font-semibold text-[#0F172A] mt-1">{order.customer_name}</p>
              <p className="text-slate-600 font-mono text-xs">{order.customer_phone}</p>
              <p className="text-slate-600 mt-1">
                {order.delivery_city} · {order.delivery_commune} ({order.delivery_neighborhood})
              </p>
              <p className="text-slate-600">{order.delivery_address} — Repère : {order.delivery_landmark}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-slate-500">Mode de paiement</p>
              <p className="font-semibold text-[#0F172A] mt-1">Paiement en espèces à la livraison</p>
              <p className="text-xs text-slate-500 mt-3">Total à régler au livreur</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#0F172A]">{formatXOF(order.total_xof)}</p>
            </div>
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-2 text-sm text-slate-700">
          <p className="font-semibold text-[#0F172A] flex items-center gap-2">
            <PackageCheck className="w-4 h-4 text-[#1E3A5F]" />
            <span>Prochaines étapes</span>
          </p>
          <ol className="list-decimal list-inside space-y-1 text-xs text-slate-600">
            <li>Notre équipe vous appelle rapidement pour confirmer votre disponibilité.</li>
            <li>Votre colis est préparé et confié à un livreur partenaire dans votre zone.</li>
            <li>Vous vérifiez l’article à la réception et réglez le montant total en espèces.</li>
          </ol>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link to="/mon-compte">
            <Button variant="primary">Voir mes commandes</Button>
          </Link>
          <Link to="/suivi-commande">
            <Button variant="secondary">Suivre ma commande</Button>
          </Link>
          <a
            href={`https://wa.me/2250700000000?text=${encodeURIComponent(`Bonjour IvoireMarché, je souhaite suivre ma commande ${orderNumber}`)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Button variant="secondary">
              <MessageCircle className="w-4 h-4" />
              <span>Contacter via WhatsApp</span>
            </Button>
          </a>
          <Link to="/boutique">
            <Button variant="ghost">Continuer mes achats</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
