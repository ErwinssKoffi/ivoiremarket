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

interface CartState {
  items: CartItem[];
  favorites: string[];
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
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
      drawerOpen: false,
      setDrawerOpen: (open) => set({ drawerOpen: open }),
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
      partialize: (state) => ({ items: state.items, favorites: state.favorites }),
    }
  )
);
