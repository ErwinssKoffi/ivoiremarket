import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';

import { StorefrontLayout } from './components/layout/StorefrontLayout';
import { AdminLayout } from './components/layout/AdminLayout';
import { HomePage } from './pages/storefront/HomePage';
import { ShopPage } from './pages/shop/ShopPage';
import { CategoriesPage } from './pages/shop/CategoriesPage';
import { SearchPage } from './pages/shop/SearchPage';
import { FavoritesPage } from './pages/shop/FavoritesPage';
import { ProductDetailPage } from './pages/product/ProductDetailPage';
import { CartPage } from './pages/cart/CartPage';
import { CheckoutPage } from './pages/checkout/CheckoutPage';
import { OrderConfirmationPage } from './pages/checkout/OrderConfirmationPage';
import { OrderTrackingPage } from './pages/tracking/OrderTrackingPage';
import { DeliveryInfoPage, NotFoundPage, StaticContentPage } from './pages/storefront/InfoPages';
import { CustomerLoginPage } from './pages/auth/CustomerLoginPage';
import { CustomerRegisterPage } from './pages/auth/CustomerRegisterPage';
import { CustomerAccountPage } from './pages/auth/CustomerAccountPage';

import { AdminAuthGate } from './pages/admin/AdminAuthGate';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminProductsPage } from './pages/admin/AdminProductsPage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';
import { AdminInventoryPage } from './pages/admin/AdminInventoryPage';
import { AdminPurchasesPage, AdminSuppliersPage } from './pages/admin/AdminSupplyPage';
import {
  AdminAuditLogsPage,
  AdminBannersPage,
  AdminCategoriesPage,
  AdminCustomersPage,
  AdminDeliveriesPage,
  AdminPromotionsPage,
  AdminReportsPage,
  AdminSettingsPage,
  AdminUsersPage,
} from './pages/admin/AdminOperationsPage';
import {
  ADMIN_CONSOLE_EVENT,
  isAdminConsoleUnlocked,
  registerAdminConsoleCommands,
} from './utils/adminConsole';

registerAdminConsoleCommands();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
    },
  },
});

function AdminRoutes() {
  const [unlocked, setUnlocked] = useState(() => isAdminConsoleUnlocked());

  useEffect(() => {
    const sync = () => setUnlocked(isAdminConsoleUnlocked());
    window.addEventListener(ADMIN_CONSOLE_EVENT, sync);
    return () => window.removeEventListener(ADMIN_CONSOLE_EVENT, sync);
  }, []);

  if (!unlocked) {
    return (
      <StorefrontLayout>
        <NotFoundPage />
      </StorefrontLayout>
    );
  }

  return (
    <AdminAuthGate>
      <AdminLayout>
        <Routes>
          <Route index element={<AdminDashboardPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="categories" element={<AdminCategoriesPage />} />
          <Route path="inventory" element={<AdminInventoryPage />} />
          <Route path="purchases" element={<AdminPurchasesPage />} />
          <Route path="suppliers" element={<AdminSuppliersPage />} />
          <Route path="customers" element={<AdminCustomersPage />} />
          <Route path="deliveries" element={<AdminDeliveriesPage />} />
          <Route path="promotions" element={<AdminPromotionsPage />} />
          <Route path="banners" element={<AdminBannersPage />} />
          <Route path="reports" element={<AdminReportsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="audit-logs" element={<AdminAuditLogsPage />} />
          <Route path="settings" element={<AdminSettingsPage />} />
        </Routes>
      </AdminLayout>
    </AdminAuthGate>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/admin/*" element={<AdminRoutes />} />
          <Route
            path="*"
            element={
              <StorefrontLayout>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/boutique" element={<ShopPage />} />
                  <Route path="/categories" element={<CategoriesPage />} />
                  <Route path="/categorie/:slug" element={<ShopPage />} />
                  <Route path="/produit/:slug" element={<ProductDetailPage />} />
                  <Route path="/recherche" element={<SearchPage />} />
                  <Route path="/favoris" element={<FavoritesPage />} />
                  <Route path="/panier" element={<CartPage />} />
                  <Route path="/connexion" element={<CustomerLoginPage />} />
                  <Route path="/inscription" element={<CustomerRegisterPage />} />
                  <Route path="/mon-compte" element={<CustomerAccountPage />} />
                  <Route path="/commande" element={<CheckoutPage />} />
                  <Route path="/commande/confirmation/:orderNumber" element={<OrderConfirmationPage />} />
                  <Route path="/suivi-commande" element={<OrderTrackingPage />} />
                  <Route path="/livraison" element={<DeliveryInfoPage />} />
                  <Route
                    path="/contact"
                    element={
                      <StaticContentPage
                        title="Contact"
                        subtitle="Notre service client basé à Abidjan répond du lundi au samedi."
                        sections={[
                          { heading: 'Service client Abidjan', body: 'Téléphone & WhatsApp : +225 07 00 00 00 00 · Email : contact@ivoiremarche.ci · Adresse : Cocody Angré, Abidjan, Côte d’Ivoire.' },
                          { heading: 'Horaires', body: 'Du lundi au samedi de 08h30 à 19h00 (heure d’Abidjan / GMT).' },
                        ]}
                      />
                    }
                  />
                  <Route
                    path="/a-propos"
                    element={
                      <StaticContentPage
                        title="À propos d’IvoireMarché"
                        subtitle="Une marketplace ivoirienne dédiée aux équipements fiables et utiles."
                        sections={[
                          { heading: 'Notre exigence qualité', body: 'Chaque référence est contrôlée sur place avant sa mise en ligne. Nous privilégions la transparence, la disponibilité réelle des stocks et la satisfaction client.' },
                          { heading: 'Paiement à la livraison', body: 'Aucun paiement en ligne n’est requis. Vous vérifiez votre colis et réglez directement en FCFA à la réception.' },
                        ]}
                      />
                    }
                  />
                  <Route
                    path="/faq"
                    element={
                      <StaticContentPage
                        title="Questions fréquentes"
                        subtitle="Réponses aux questions les plus courantes."
                        sections={[
                          { heading: 'Dois-je créer un compte pour commander ?', body: 'Non. Vous renseignez simplement votre nom, numéro de téléphone et zone de livraison.' },
                          { heading: 'Comment s’effectue le paiement ?', body: 'Exclusivement en espèces (FCFA) au moment de la remise du colis par notre livreur.' },
                          { heading: 'Quels sont les délais de livraison ?', body: 'Entre 2h et 24h ouvrées à Abidjan, et 48h à 72h vers les grandes villes de Côte d’Ivoire.' },
                        ]}
                      />
                    }
                  />
                  <Route
                    path="/cgv"
                    element={
                      <StaticContentPage
                        title="Conditions générales de vente"
                        subtitle="Cadre commercial applicable aux commandes passées sur IvoireMarché."
                        sections={[
                          { heading: 'Prix et devise', body: 'Tous les prix sont exprimés en Francs CFA (XOF). Les frais de livraison sont indiqués avant confirmation.' },
                          { heading: 'Validation et livraison', body: 'Chaque commande est confirmée par appel téléphonique avant expédition. Le transfert de propriété intervient après encaissement intégral à la livraison.' },
                        ]}
                      />
                    }
                  />
                  <Route
                    path="/confidentialite"
                    element={
                      <StaticContentPage
                        title="Politique de confidentialité"
                        subtitle="Protection de vos données personnelles."
                        sections={[
                          { heading: 'Données collectées', body: 'Seules les coordonnées strictement nécessaires à la livraison (nom, téléphone, adresse) sont collectées et ne sont jamais cédées à des tiers.' },
                          { heading: 'Assistant Telegram', body: 'Le bot est réservé aux clients inscrits qui lient volontairement leur compte. Nous conservons sur nos serveurs l’identifiant Telegram et les conversations du bot pendant 90 jours; les échanges nécessaires au traitement d’une commande restent dans l’historique de commande. Vous pouvez délier votre compte avec /deconnecter. Telegram applique sa propre politique à l’historique visible dans son application.' },
                          { heading: 'Traitement des messages', body: 'Les questions libres et l’historique récent peuvent être transmis à Google Gemini pour générer une réponse sur le catalogue et la livraison. Les commandes et données de compte ne sont pas transmises à Gemini. Les demandes de support et d’annulation sont transmises à notre équipe dans un groupe Telegram privé; Telegram et Google appliquent leurs propres politiques aux données transmises.' },
                        ]}
                      />
                    }
                  />
                  <Route
                    path="/retours"
                    element={
                      <StaticContentPage
                        title="Politique de retour"
                        subtitle="Garantie de conformité à la réception."
                        sections={[
                          { heading: 'Vérification à la livraison', body: 'Vous pouvez contrôler l’état de votre article devant le livreur. En cas de défaut constaté sous 48h, contactez notre support pour échange ou remboursement.' },
                        ]}
                      />
                    }
                  />
                  <Route
                    path="/mentions-legales"
                    element={
                      <StaticContentPage
                        title="Mentions légales"
                        subtitle="Informations légales de l’opérateur commercial."
                        sections={[
                          { heading: 'Éditeur', body: 'IvoireMarché · Abidjan, Côte d’Ivoire · Email : contact@ivoiremarche.ci.' },
                        ]}
                      />
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </StorefrontLayout>
            }
          />
        </Routes>
        <Toaster position="bottom-right" richColors />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
