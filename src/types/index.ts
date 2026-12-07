export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  display_order: number;
  product_count?: number;
  is_active?: number;
}

export interface ProductPublic {
  id: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  sku: string;
  slug: string;
  name: string;
  short_description: string;
  description?: string;
  sale_price_xof: number;
  compare_at_price_xof: number | null;
  promo_label: string | null;
  is_featured: number | boolean;
  available_stock: number;
  seo_title?: string;
  seo_description?: string;
  image_url: string | null;
  images?: Array<{ id: string; image_url: string; alt_text: string; display_order: number }>;
  variants?: Array<{ id: string; sku: string; name: string; attributes: string; sale_price_xof: number | null }>;
  similar?: ProductPublic[];
}

export interface Banner {
  id: string;
  title: string;
  subtitle: string;
  image_url: string;
  target_url: string;
  display_order: number;
  is_active?: number;
}

export interface DeliveryZone {
  id: string;
  city: string;
  commune: string;
  neighborhood: string;
  delivery_fee_xof: number;
  estimated_delivery: string;
  instructions: string;
  is_active?: number;
}

export type OrderStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'preparing'
  | 'ready_for_delivery'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'refused'
  | 'returned';

export type PaymentStatus = 'unpaid' | 'paid' | 'refunded';

export interface OrderSummary {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_city: string;
  delivery_commune: string;
  delivery_neighborhood: string;
  delivery_address: string;
  delivery_landmark: string;
  subtotal_xof: number;
  delivery_fee_xof: number;
  total_xof: number;
  status: OrderStatus;
  payment_method: 'cash_on_delivery';
  payment_status: PaymentStatus;
  reservation_status?: string;
  courier_name?: string;
  courier_phone?: string;
  items_count?: number;
  created_at: string;
}

export interface AdminProduct {
  id: string;
  category_id: string;
  category_name: string;
  sku: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  sale_price_xof: number;
  suggested_sale_price_xof: number;
  purchase_cost_xof: number;
  landed_cost_xof: number;
  compare_at_price_xof: number | null;
  status: 'draft' | 'published' | 'archived';
  is_featured: number;
  is_active: number;
  quantity_on_hand: number;
  quantity_reserved: number;
  available_stock: number;
  low_stock_threshold: number;
  seo_title?: string;
  seo_description?: string;
  image_url: string | null;
}

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
}

export interface CustomerAccount {
  id: string;
  customer_id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  email: string;
  phone: string;
  default_zone_id: string | null;
  default_address: string;
  default_landmark: string;
  created_at: string;
}

export interface CustomerAuthResponse {
  token: string;
  customer: CustomerAccount;
}
