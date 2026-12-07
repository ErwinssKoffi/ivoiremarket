import { beforeEach, describe, expect, it } from 'vitest';
import { useCartStore, type CartItem } from '../stores/cartStore';

const sampleProduct: Omit<CartItem, 'quantity'> = {
  productId: 'prod-1',
  variantId: null,
  variantName: null,
  slug: 'hachoir-manuel-multifonction',
  name: 'Hachoir manuel multifonction',
  sku: 'IVM-MC-001',
  indicativePriceXof: 12000,
  imageUrl: '/img/hachoir.jpg',
  maxStock: 5,
};

describe('useCartStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useCartStore.setState({ items: [], favorites: [], drawerOpen: false });
  });

  it('ajoute un produit au panier et ouvre le tiroir', () => {
    useCartStore.getState().addItem(sampleProduct, 2);
    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].quantity).toBe(2);
    expect(state.items[0].indicativePriceXof).toBe(12000);
    expect(state.drawerOpen).toBe(true);
  });

  it('cumule les quantités et plafonne à maxStock sans survente', () => {
    useCartStore.getState().addItem(sampleProduct, 3);
    useCartStore.getState().addItem({ ...sampleProduct, indicativePriceXof: 11500 }, 4);
    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].quantity).toBe(5); // plafonné à maxStock
    expect(state.items[0].indicativePriceXof).toBe(11500); // prix indicatif actualisé
  });

  it('sépare correctement deux variantes distinctes du même produit', () => {
    useCartStore.getState().addItem({ ...sampleProduct, variantId: 'var-noir', variantName: 'Noir' }, 1);
    useCartStore.getState().addItem({ ...sampleProduct, variantId: 'var-blanc', variantName: 'Blanc' }, 2);
    const state = useCartStore.getState();
    expect(state.items).toHaveLength(2);
    expect(state.items.find((i) => i.variantId === 'var-noir')?.quantity).toBe(1);
    expect(state.items.find((i) => i.variantId === 'var-blanc')?.quantity).toBe(2);
  });

  it('met à jour la quantité, plafonne et supprime la ligne si quantité <= 0', () => {
    useCartStore.getState().addItem(sampleProduct, 2);
    useCartStore.getState().updateQuantity('prod-1', null, 10);
    expect(useCartStore.getState().items[0].quantity).toBe(5);

    useCartStore.getState().updateQuantity('prod-1', null, 3);
    expect(useCartStore.getState().items[0].quantity).toBe(3);

    useCartStore.getState().updateQuantity('prod-1', null, 0);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it('supprime une variante ciblée sans toucher aux autres lignes', () => {
    useCartStore.getState().addItem({ ...sampleProduct, variantId: 'v1' }, 1);
    useCartStore.getState().addItem({ ...sampleProduct, variantId: 'v2' }, 1);
    useCartStore.getState().removeItem('prod-1', 'v1');
    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0].variantId).toBe('v2');
  });

  it('vide le panier via clearCart et gère les favoris sans doublon', () => {
    useCartStore.getState().addItem(sampleProduct, 1);
    useCartStore.getState().toggleFavorite('prod-1');
    useCartStore.getState().toggleFavorite('prod-2');
    expect(useCartStore.getState().favorites).toEqual(['prod-1', 'prod-2']);

    useCartStore.getState().toggleFavorite('prod-1');
    expect(useCartStore.getState().favorites).toEqual(['prod-2']);

    useCartStore.getState().clearCart();
    expect(useCartStore.getState().items).toHaveLength(0);
    expect(useCartStore.getState().favorites).toEqual(['prod-2']);
  });
});
