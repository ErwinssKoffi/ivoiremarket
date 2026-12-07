import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import {
  BarChart3,
  Boxes,
  FileClock,
  FolderTree,
  Image,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Percent,
  Settings,
  Shield,
  Ship,
  ShoppingCart,
  Store,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { lockAdminConsole } from '../../utils/adminConsole';

const NAV_ITEMS = [
  { to: '/admin', label: 'Tableau de bord', icon: LayoutDashboard, exact: true },
  { to: '/admin/orders', label: 'Commandes', icon: ShoppingCart },
  { to: '/admin/products', label: 'Produits', icon: Package },
  { to: '/admin/categories', label: 'Catégories', icon: FolderTree },
  { to: '/admin/inventory', label: 'Stocks', icon: Boxes },
  { to: '/admin/purchases', label: 'Approvisionnements', icon: Ship },
  { to: '/admin/suppliers', label: 'Fournisseurs', icon: Store },
  { to: '/admin/customers', label: 'Clients', icon: Users },
  { to: '/admin/deliveries', label: 'Livraisons', icon: Truck },
  { to: '/admin/promotions', label: 'Promotions', icon: Percent },
  { to: '/admin/banners', label: 'Bannières', icon: Image },
  { to: '/admin/reports', label: 'Rapports', icon: BarChart3 },
  { to: '/admin/users', label: 'Utilisateurs', icon: Shield },
  { to: '/admin/audit-logs', label: "Journal d'audit", icon: FileClock },
  { to: '/admin/settings', label: 'Paramètres', icon: Settings },
];

const ADMIN_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

export function AdminLayout({ children }: { children: ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuthStore();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        toast.info('Session administrateur verrouillée après inactivité.');
        void lockAdminConsole(true);
      }, ADMIN_IDLE_TIMEOUT_MS);
    };
    const events: Array<keyof WindowEventMap> = ['mousemove', 'keydown', 'pointerdown', 'scroll'];
    for (const ev of events) window.addEventListener(ev, resetTimer, { passive: true });
    resetTimer();
    return () => {
      clearTimeout(timer);
      for (const ev of events) window.removeEventListener(ev, resetTimer);
    };
  }, []);

  const isActive = (to: string, exact?: boolean) =>
    exact ? location.pathname === to : location.pathname.startsWith(to);

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-300">
      <div className="px-5 h-16 flex items-center justify-between border-b border-slate-800">
        <Link to="/admin" className="font-display text-lg font-bold text-white tracking-tight">
          IvoireMarché Admin
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
          aria-label="Fermer le menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.to, item.exact);
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active ? 'bg-[#1E3A5F] text-white' : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-2">
        <div className="text-xs">
          <p className="font-semibold text-white truncate">{user?.fullName}</p>
          <p className="text-slate-400 truncate">{user?.roles.join(', ')}</p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/"
            className="flex-1 text-center px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
          >
            Boutique
          </Link>
          <button
            type="button"
            onClick={() => void lockAdminConsole(true)}
            className="inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 text-slate-200 hover:bg-red-900/60 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Quitter</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#1E293B]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 no-print">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/50">
          <aside className="w-64 h-full">{sidebarContent}</aside>
          <div className="flex-1" onClick={() => setSidebarOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Ouvrir le menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-600">Console d’exploitation · Côte d’Ivoire (XOF)</span>
          </div>
          <Link to="/" className="text-xs font-medium text-[#1E3A5F] hover:underline whitespace-nowrap">
            Voir la boutique publique →
          </Link>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
