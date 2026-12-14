import { redirect } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";
import { createClient } from "@/lib/supabase/server";
import BestSellingWorkspace, {
  type BestSellingDirectoryItem,
  type BestSellingPeriodSummary,
  type SalesPeriodKey,
} from "./best-selling-workspace";
import "./best-selling-v2.css";

export const dynamic = "force-dynamic";

type OrderItemRow = {
  product_name: string | null;
  quantity: number | string | null;
  line_total: number | string | null;
};

type OrderRow = {
  id: string;
  status: string;
  created_at: string | null;
  order_items: OrderItemRow[] | null;
};

type ProductRow = {
  id: string;
  name: string;
  slug: string | null;
  status: string | null;
  availability: string | null;
};

type BestSeller = {
  key: string;
  productName: string;
  unitsSold: number;
  orderIds: Set<string>;
  revenue: number;
  product: ProductRow | null;
};

function normalizeProductName(value: string) {
  return value.trim().toLocaleLowerCase();
}

export default async function BestSellingPage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    redirect("/admin/login");
  }

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("role, is_active")
    .eq("user_id", userId)
    .single();

  if (adminError || !admin?.is_active) {
    redirect("/admin/login");
  }

  // Read the same orders and catalogue as the approved All-time dashboard,
  // but paginate. Supabase/PostgREST otherwise silently caps large results.
  // The filters below use the actual order placement timestamp (created_at),
  // never the latest order update timestamp.
  const pageSize = 500;
  async function loadAllOrders() {
    const rows: OrderRow[] = [];
    for (let from = 0; ; from += pageSize) {
      const result = await supabase
        .from("orders")
        .select(`
          id,
          status,
          created_at,
          order_items (product_name, quantity, line_total)
        `)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);
      if (result.error) return { data: rows, error: result.error };
      const batch = (result.data ?? []) as OrderRow[];
      rows.push(...batch);
      if (batch.length < pageSize) return { data: rows, error: null };
    }
  }

  async function loadAllProducts() {
    const rows: ProductRow[] = [];
    for (let from = 0; ; from += pageSize) {
      const result = await supabase
        .from("products")
        .select("id,name,slug,status,availability")
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);
      if (result.error) return { data: rows, error: result.error };
      const batch = (result.data ?? []) as ProductRow[];
      rows.push(...batch);
      if (batch.length < pageSize) return { data: rows, error: null };
    }
  }

  const [ordersResult, productsResult] = await Promise.all([
    loadAllOrders(),
    loadAllProducts(),
  ]);
  const dataError = ordersResult.error || productsResult.error;
  const orders = ordersResult.data;
  const products = productsResult.data;
  const productsByName = new Map(
    products.map((product) => [normalizeProductName(product.name), product]),
  );

  // One stable reference instant for all five rolling windows. An order
  // belongs to the 7/30/60/90-day period if it was placed within that many
  // complete 24-hour days; All includes the full non-cancelled history.
  const periodKeys: SalesPeriodKey[] = ["all", "7", "30", "60", "90"];
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const starts: Record<Exclude<SalesPeriodKey, "all">, number> = {
    "7": now - 7 * dayMs,
    "30": now - 30 * dayMs,
    "60": now - 60 * dayMs,
    "90": now - 90 * dayMs,
  };
  const buckets = {} as Record<SalesPeriodKey, Map<string, BestSeller>>;
  for (const period of periodKeys) buckets[period] = new Map();

  for (const order of orders) {
    const placedAt = Date.parse(order.created_at ?? "");
    const relevantPeriods: SalesPeriodKey[] = ["all"];
    if (Number.isFinite(placedAt) && placedAt <= now) {
      for (const period of periodKeys) {
        if (period !== "all" && placedAt >= starts[period]) {
          relevantPeriods.push(period);
        }
      }
    }

    for (const item of order.order_items ?? []) {
      const productName = String(item.product_name ?? "").trim();
      if (!productName) continue;
      const quantity = Math.max(0, Number(item.quantity ?? 0) || 0);
      if (quantity <= 0) continue;
      const key = normalizeProductName(productName);

      for (const period of relevantPeriods) {
        const aggregate = buckets[period];
        const current = aggregate.get(key) ?? {
          key,
          productName,
          unitsSold: 0,
          orderIds: new Set<string>(),
          revenue: 0,
          product: productsByName.get(key) ?? null,
        };
        current.unitsSold += quantity;
        current.orderIds.add(order.id);
        current.revenue += Number(item.line_total ?? 0) || 0;
        aggregate.set(key, current);
      }
    }
  }

  // Apply the approved minimum of two units *within each selected period*.
  // Keep the original units, revenue, and product-name ranking tie-breakers.
  const bestSellersByPeriod = {} as Record<SalesPeriodKey, BestSeller[]>;
  for (const period of periodKeys) {
    bestSellersByPeriod[period] = Array.from(buckets[period].values())
      .filter((item) => item.unitsSold >= 2)
      .sort((first, second) => {
        if (second.unitsSold !== first.unitsSold) {
          return second.unitsSold - first.unitsSold;
        }
        if (second.revenue !== first.revenue) {
          return second.revenue - first.revenue;
        }
        return first.productName.localeCompare(second.productName);
      });
  }

  // Read a single genuine catalogue photograph for each qualifying product.
  // This query does not change the original best-seller calculations.
  const linkedProductIds = Array.from(new Set(
    bestSellersByPeriod.all
      .map((item) => item.product?.id)
      .filter((id): id is string => Boolean(id)),
  ));
  type BestSellerImage = {
    product_id: string;
    image_url: string | null;
    storage_path: string | null;
    alt_text: string | null;
    is_primary: boolean;
    position: number;
  };
  const imagesByProduct = new Map<string, BestSellerImage>();
  // Keep image reads bounded and isolated: missing media never hides rankings.
  if (linkedProductIds.length) {
    for (let offset = 0; offset < linkedProductIds.length; offset += 100) {
      const batch = linkedProductIds.slice(offset, offset + 100);
      const { data: photoRows, error: photoError } = await supabase
        .from("product_images")
        .select("product_id,image_url,storage_path,alt_text,is_primary,position")
        .in("product_id", batch)
        .order("is_primary", { ascending: false })
        .order("position", { ascending: true })
        .limit(1000);
      if (photoError) {
        console.error("Best Selling image lookup failed:", photoError.message);
        continue;
      }
      for (const image of (photoRows ?? []) as BestSellerImage[]) {
        if (!imagesByProduct.has(image.product_id)) imagesByProduct.set(image.product_id, image);
      }
    }
  }

  // Keep the same ranked product data in every time period. Sending only
  // aggregated rows to the client makes switching tabs instant without a
  // navigation, database write, layout jump, or page-loading overlay.
  const periods = {} as Record<SalesPeriodKey, BestSellingPeriodSummary>;
  for (const period of periodKeys) {
    const bestSellers = bestSellersByPeriod[period];
    const directoryItems: BestSellingDirectoryItem[] = bestSellers.map(
      (item, index) => ({
        key: item.key,
        rank: index + 1,
        productName: item.productName,
        unitsSold: item.unitsSold,
        orderCount: item.orderIds.size,
        revenue: item.revenue,
        productStatus: item.product?.status ?? null,
        availability: item.product?.availability ?? null,
        catalogLinked: Boolean(item.product),
        adminHref: item.product ? `/admin/products/${item.product.id}` : null,
        storefrontHref:
          item.product?.slug && item.product.status === "published"
            ? `/shop/${item.product.slug}`
            : null,
        imageUrl: (() => {
          const image = item.product ? imagesByProduct.get(item.product.id) : null;
          if (!image) return null;
          if (image.image_url?.trim()) return image.image_url.trim();
          if (image.storage_path?.trim()) {
            return supabase.storage.from("product-images").getPublicUrl(image.storage_path.trim()).data.publicUrl;
          }
          return null;
        })(),
        imageAlt: item.product ? imagesByProduct.get(item.product.id)?.alt_text ?? null : null,
      }),
    );
    periods[period] = {
      items: directoryItems,
      totalUnits: bestSellers.reduce((total, item) => total + item.unitsSold, 0),
      totalRevenue: bestSellers.reduce((total, item) => total + item.revenue, 0),
    };
  }

  return (
    <AdminShell
      role={admin.role}
      pageTitle="Best Selling"
      pageDescription="Track the products customers purchase most often."
    >
      <BestSellingWorkspace
        periods={periods}
        errorMessage={dataError?.message ?? null}
      />
    </AdminShell>
  );
}
