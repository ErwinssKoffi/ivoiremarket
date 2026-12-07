import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartItem {
  productId: string;
  variantId?: string | null;
  variantName?: string | null;
  slug: string;
  name: string;
  sku: string;
  indicativePriceXof: number;
  imageUrl: string | null;
  quantity: number;
  maxStock: number;
}

export interface RecentlyViewedProduct {
  id: string;
  slug: string;
  sku: string;
  name: string;
  category_name: string;
  category_slug: string;
  sale_price_xof: number;
  compare_at_price_xof: number | null;
  promo_label: string | null;
  available_stock: number;
  image_url: string | null;
}

const MAX_RECENTLY_VIEWED = 8;

interface CartState {
  items: CartItem[];
  favorites: string[];
  recentlyViewed: RecentlyViewedProduct[];
  selectedZoneId: string;
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  setSelectedZoneId: (zoneId: string) => void;
  recordViewedProduct: (product: RecentlyViewedProduct) => void;
  addItem: (item: Omit<CartItem, 'quantity'>, qty?: number) => void;
  updateQuantity: (productId: string, variantId: string | null | undefined, quantity: number) => void;
  removeItem: (productId: string, variantId?: string | null) => void;
  clearCart: () => void;
  toggleFavorite: (productId: string) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      items: [],
      favorites: [],
      recentlyViewed: [],
      selectedZoneId: '',
      drawerOpen: false,
      setDrawerOpen: (open) => set({ drawerOpen: open }),
      setSelectedZoneId: (zoneId) => set({ selectedZoneId: zoneId }),
      recordViewedProduct: (product) =>
        set((state) => {
          const filtered = state.recentlyViewed.filter((p) => p.id !== product.id);
          return {
            recentlyViewed: [product, ...filtered].slice(0, MAX_RECENTLY_VIEWED),
          };
        }),
      addItem: (item, qty = 1) =>
        set((state) => {
          const idx = state.items.findIndex(
            (i) => i.productId === item.productId && (i.variantId || null) === (item.variantId || null)
          );
          if (idx >= 0) {
            const next = [...state.items];
            const updatedQty = Math.min(item.maxStock || 50, next[idx].quantity + qty);
            next[idx] = { ...next[idx], quantity: updatedQty, indicativePriceXof: item.indicativePriceXof };
            return { items: next, drawerOpen: true };
          }
          return {
            items: [...state.items, { ...item, quantity: Math.max(1, Math.min(item.maxStock || 50, qty)) }],
            drawerOpen: true,
          };
        }),
      updateQuantity: (productId, variantId, quantity) =>
        set((state) => ({
          items:
            quantity <= 0
              ? state.items.filter(
                  (i) => !(i.productId === productId && (i.variantId || null) === (variantId || null))
                )
              : state.items.map((i) =>
                  i.productId === productId && (i.variantId || null) === (variantId || null)
                    ? { ...i, quantity: Math.min(i.maxStock || 50, quantity) }
                    : i
                ),
        })),
      removeItem: (productId, variantId) =>
        set((state) => ({
          items: state.items.filter(
            (i) => !(i.productId === productId && (i.variantId || null) === (variantId || null))
          ),
        })),
      clearCart: () => set({ items: [] }),
      toggleFavorite: (productId) =>
        set((state) => ({
          favorites: state.favorites.includes(productId)
            ? state.favorites.filter((id) => id !== productId)
            : [...state.favorites, productId],
        })),
    }),
    {
      name: 'ivoiremarche_cart_v1',
      partialize: (state) => ({
        items: state.items,
        favorites: state.favorites,
        recentlyViewed: state.recentlyViewed,
        selectedZoneId: state.selectedZoneId,
      }),
    }
  )
);
