import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { Heart, LogOut, Menu, Search, ShoppingBag, User, UserCheck, X } from 'lucide-react';
import { toast } from 'sonner';
import { useCartStore } from '../../stores/cartStore';
import { useCustomerAuthStore } from '../../stores/customerAuthStore';
import { apiRequest } from '../../services/api';
import type { CustomerAccount } from '../../types';
import { CartDrawer } from '../cart/CartDrawer';
import { EASE_EDITORIAL, ScrollProgressBar } from '../motion/MotionPrimitives';

export function StorefrontLayout({ children }: { children: ReactNode }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [telegramLoading, setTelegramLoading] = useState(false);
  const navigate = useNavigate();
  const { items, favorites, setDrawerOpen } = useCartStore();
  const { customer, hydrated, setSession, clearSession, setHydrated } = useCustomerAuthStore();
  const cartCount = items.reduce((s, i) => s + i.quantity, 0);

  // Hydratation silencieuse de la session client via cookie HttpOnly
  useEffect(() => {
    if (hydrated) return;
    let active = true;
    apiRequest<CustomerAccount>('/auth/me')
      .then((account) => {
        if (active && account && account.id) {
          setSession(useCustomerAuthStore.getState().token, account);
        } else if (active) {
          setHydrated(true);
        }
      })
      .catch(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [hydrated, setSession, setHydrated]);

  const handleCustomerLogout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', customerAuth: true });
    } catch {
      // Ignore erreur réseau
    } finally {
      clearSession();
      setMobileMenuOpen(false);
      toast.success('Vous êtes déconnecté.');
      navigate('/');
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearchOpen(false);
    navigate(`/recherche?q=${encodeURIComponent(query.trim())}`);
  };

  const openTelegramAssistant = async () => {
    if (!customer) {
      toast.info('Connectez-vous pour lier votre compte client au bot Telegram.');
      navigate('/connexion?redirect=/mon-compte');
      return;
    }
    if (telegramLoading) return;
    setTelegramLoading(true);
    try {
      const link = await apiRequest<{ url: string }>('/auth/telegram/link-code', {
        method: 'POST',
        customerAuth: true,
      });
      window.location.assign(link.url);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'Impossible d’ouvrir Telegram pour le moment.');
    } finally {
      setTelegramLoading(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#1E293B]">
        <ScrollProgressBar />

        {/* Slim announcement strip <= 36px */}
        <div className="bg-[#0F172A] text-slate-200 text-xs py-2 px-4 text-center">
          Paiement à la livraison partout en Côte d’Ivoire · Livraison 24h à Abidjan
        </div>

        {/* 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200/90 shadow-[0_1px_12px_rgba(15,23,42,0.04)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single-line Brand Wordmark */}
            <Link
              to="/"
              className="font-display text-xl font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
            >
              IvoireMarché
            </Link>

            {/* Zone 2: 4 concise single-line text nav links */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <Link to="/boutique" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
                Boutique
              </Link>
              <Link to="/categories" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
                Catégories
              </Link>
              <Link to="/suivi-commande" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
                Suivi commande
              </Link>
              <Link to="/livraison" className="hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0">
                Livraison
              </Link>
            </nav>

            {/* Zone 3: Primary Action & compact utility triggers */}
            <div className="flex items-center gap-2 shrink-0">
              <motion.button
                type="button"
                whileHover={{ scale: 1.07 }}
                whileTap={{ scale: 0.93 }}
                onClick={() => setSearchOpen((v) => !v)}
                aria-label="Rechercher"
                className="p-2.5 rounded-lg text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </motion.button>
              <Link
                to="/favoris"
                aria-label="Favoris"
                className="relative p-2.5 rounded-lg text-slate-600 hover:text-[#0F172A] hover:bg-slate-100 transition-transform hover:scale-105"
              >
                <Heart className="w-4 h-4" />
                {favorites.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 text-[10px] font-mono font-bold text-amber-700">
                    {favorites.length}
                  </span>
                )}
              </Link>
              {customer ? (
                <Link
                  to="/mon-compte"
                  aria-label="Mon compte client"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F172A] bg-slate-100 hover:bg-slate-200/80 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="max-w-[96px] truncate">{customer.first_name}</span>
                </Link>
              ) : (
                <Link
                  to="/connexion"
                  aria-label="Connexion client"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-[#0F172A] hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Connexion</span>
                </Link>
              )}
              <motion.button
                type="button"
                whileHover={{ y: -1, scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                transition={{ duration: 0.18, ease: EASE_EDITORIAL }}
                onClick={() => setDrawerOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E3A5F] shadow-xs hover:shadow-md transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Panier ({cartCount})</span>
              </motion.button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Menu mobile"
                className="md:hidden p-2.5 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Expandable Search Bar */}
          <AnimatePresence initial={false}>
            {searchOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: EASE_EDITORIAL }}
                className="overflow-hidden border-t border-slate-200 bg-white"
              >
                <div className="px-4 py-3">
                  <form onSubmit={handleSearch} className="max-w-2xl mx-auto flex gap-2">
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Rechercher un produit, une catégorie ou une référence (ex: IVM-MC-001)..."
                      className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2 text-sm focus:border-[#0F172A] focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 text-sm font-medium text-white bg-[#0F172A] rounded-lg hover:bg-[#1E3A5F] cursor-pointer"
                    >
                      Rechercher
                    </button>
                  </form>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Mobile Nav Drawer */}
          <AnimatePresence initial={false}>
            {mobileMenuOpen && (
              <motion.nav
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: EASE_EDITORIAL }}
                className="md:hidden overflow-hidden border-t border-slate-200 bg-white"
              >
                <div className="px-4 py-4 space-y-2 text-sm font-medium">
                  <Link to="/boutique" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-slate-700">
                    Boutique
                  </Link>
                  <Link to="/categories" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-slate-700">
                    Catégories
                  </Link>
                  <Link to="/suivi-commande" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-slate-700">
                    Suivi de commande
                  </Link>
                  <Link to="/livraison" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-slate-700">
                    Zones de livraison
                  </Link>
                  <Link to="/contact" onClick={() => setMobileMenuOpen(false)} className="block py-2 text-slate-700">
                    Contact
                  </Link>
                  <div className="pt-3 mt-2 border-t border-slate-100 space-y-2">
                    {customer ? (
                      <>
                        <Link
                          to="/mon-compte"
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex items-center gap-2 py-2 text-[#0F172A] font-semibold"
                        >
                          <UserCheck className="w-4 h-4 text-emerald-700" />
                          <span>Mon compte ({customer.first_name})</span>
                        </Link>
                        <button
                          type="button"
                          onClick={handleCustomerLogout}
                          className="flex items-center gap-2 py-2 text-slate-600 hover:text-red-600 cursor-pointer"
                        >
                          <LogOut className="w-4 h-4" />
                          <span>Se déconnecter</span>
                        </button>
                      </>
                    ) : (
                      <div className="flex gap-2 pt-1">
                        <Link
                          to="/connexion"
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex-1 text-center py-2.5 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-[#0F172A]"
                        >
                          Se connecter
                        </Link>
                        <Link
                          to="/inscription"
                          onClick={() => setMobileMenuOpen(false)}
                          className="flex-1 text-center py-2.5 px-3 rounded-lg bg-amber-600 text-xs font-semibold text-white"
                        >
                          Créer un compte
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </motion.nav>
            )}
          </AnimatePresence>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="bg-[#0F172A] text-slate-300 mt-16 border-t border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <p className="font-display text-lg font-bold text-white">IvoireMarché</p>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                Boutique en ligne opérée depuis Abidjan, Côte d’Ivoire. Sélection d’équipements utiles avec paiement en espèces à la livraison.
              </p>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Boutique</p>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li><Link to="/boutique" className="hover:text-white transition-colors">Catalogue complet</Link></li>
                <li><Link to="/categories" className="hover:text-white transition-colors">Toutes les catégories</Link></li>
                <li><Link to="/favoris" className="hover:text-white transition-colors">Mes favoris</Link></li>
                <li><Link to="/suivi-commande" className="hover:text-white transition-colors">Suivre ma commande</Link></li>
                {customer ? (
                  <li><Link to="/mon-compte" className="hover:text-white transition-colors">Mon compte</Link></li>
                ) : (
                  <>
                    <li><Link to="/connexion" className="hover:text-white transition-colors">Connexion client</Link></li>
                    <li><Link to="/inscription" className="hover:text-white transition-colors">Créer un compte</Link></li>
                  </>
                )}
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Informations</p>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li><Link to="/livraison" className="hover:text-white transition-colors">Tarifs & Zones de livraison</Link></li>
                <li><Link to="/faq" className="hover:text-white transition-colors">Questions fréquentes</Link></li>
                <li><Link to="/a-propos" className="hover:text-white transition-colors">À propos</Link></li>
                <li><Link to="/contact" className="hover:text-white transition-colors">Nous contacter</Link></li>
              </ul>
            </div>
            <div>
              <p className="text-sm font-semibold text-white">Légal & Gestion</p>
              <ul className="mt-3 space-y-2 text-sm text-slate-400">
                <li><Link to="/cgv" className="hover:text-white transition-colors">Conditions générales de vente</Link></li>
                <li><Link to="/confidentialite" className="hover:text-white transition-colors">Politique de confidentialité</Link></li>
                <li><Link to="/retours" className="hover:text-white transition-colors">Politique de retour</Link></li>
                <li><Link to="/mentions-legales" className="hover:text-white transition-colors">Mentions légales</Link></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-slate-800 py-5 px-4 text-center text-xs text-slate-400">
            © {new Date().getFullYear()} IvoireMarché · Abidjan, Côte d’Ivoire · Devise FCFA (XOF)
          </div>
        </footer>

        <CartDrawer />
        <button
          type="button"
          onClick={openTelegramAssistant}
          disabled={telegramLoading || !hydrated}
          aria-label="Ouvrir l’assistant IvoireMarché sur Telegram"
          title={!hydrated ? 'Chargement de votre session' : customer ? 'Parler avec notre assistant sur Telegram' : 'Connectez-vous pour utiliser Telegram'}
          className="fixed bottom-6 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#229ED9] text-white shadow-lg shadow-sky-900/20 transition hover:scale-105 hover:bg-[#168AC0] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#229ED9] disabled:cursor-wait disabled:opacity-70"
        >
          {telegramLoading ? (
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <svg viewBox="0 0 24 24" className="h-7 w-7" aria-hidden="true">
              <path
                d="M19.2 6.5 16.7 18c-.2.8-.7 1-1.4.6l-3.8-2.8-1.8 1.7c-.2.2-.3.3-.6.3l.3-3.9 7.1-6.4c.3-.3-.1-.4-.4-.2l-8.8 5.5-3.8-1.2c-.8-.2-.8-.8.2-1.2l14.8-5.7c.7-.3 1.3.2 1.1 1Z"
                fill="white"
              />
            </svg>
          )}
        </button>
      </div>
    </MotionConfig>
  );
}
