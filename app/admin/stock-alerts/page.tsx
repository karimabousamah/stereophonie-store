import { redirect } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";
import { createClient } from "@/lib/supabase/server";
import StockAlertsWorkspace, { type StockAlertEntry } from "./stock-alerts-workspace";
import "./stock-alerts-v2.css";

export const dynamic = "force-dynamic";

type ProductRelation = {
  id: string;
  name: string;
  slug: string | null;
  status: string | null;
} | null;

type VariantRelation = {
  id: string;
  size: string;
  sku: string | null;
  availability_status: string;
  stock_quantity: number;
} | null;

type AlertRow = {
  id: string;
  email: string;
  status: "pending" | "notified" | "cancelled";
  requested_at: string;
  notified_at: string | null;
  last_attempt_at: string | null;
  last_error: string | null;
  product: ProductRelation | ProductRelation[];
  variant: VariantRelation | VariantRelation[];
};

type ImageRow = {
  product_id: string;
  image_url: string | null;
  alt_text: string | null;
  is_primary: boolean;
  position: number;
  product_image_variants: {
    variant_id: string;
    position: number;
    is_primary: boolean;
  }[] | null;
};

function relation<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

function validDate(value: string | null): number {
  const timestamp = Date.parse(value ?? "");
  return Number.isFinite(timestamp) ? timestamp : 0;
}

// ST STOCK ALERTS V73 HYDRATION / NOTICES / EMPTY STATES
// Format once on the server; the browser displays the same serialized text.
// In particular, Safari must not insert a locale-specific "at" separator.
function formatBeirutDate(value: string | null): string {
  if (!value) return "Not available";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Not available";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Beirut",
    month: "short", day: "numeric", year: "numeric",
    hour: "numeric", minute: "2-digit", hour12: true,
  }).formatToParts(date);
  const part = (kind: string) => parts.find((entry) => entry.type === kind)?.value ?? "";
  return `${part("month")} ${part("day")}, ${part("year")}, ${part("hour")}:${part("minute")} ${part("dayPeriod")}`;
}

export default async function AdminStockAlertsPage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) redirect("/admin/login");

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("role, is_active")
    .eq("user_id", userId)
    .single();
  if (adminError || !admin?.is_active) redirect("/admin/login");

  // Paginate: PostgREST can otherwise silently cap a long waitlist at 1,000.
  const rows: AlertRow[] = [];
  let errorMessage: string | null = null;
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const result = await supabase
      .from("stock_alerts")
      .select(`
        id, email, status, requested_at, notified_at, last_attempt_at, last_error,
        product:products!stock_alerts_product_id_fkey (id, name, slug, status),
        variant:product_variants!stock_alerts_variant_id_fkey
          (id, size, sku, availability_status, stock_quantity)
      `)
      .order("requested_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (result.error) {
      errorMessage = result.error.message;
      break;
    }
    const batch = (result.data ?? []) as unknown as AlertRow[];
    rows.push(...batch);
    if (batch.length < pageSize) break;
  }

  const productIds = Array.from(new Set(rows
    .map((row) => relation(row.product)?.id)
    .filter((id): id is string => Boolean(id))));
  const imagesByProduct = new Map<string, ImageRow[]>();

  // Display the actual manufacturer's/catalogue photograph, preferring the
  // customer's selected configuration where an image assignment exists.
  // Media failure never hides a stock request or prevents its actions.
  for (let start = 0; start < productIds.length; start += 40) {
    const ids = productIds.slice(start, start + 40);
    for (let offset = 0; ; offset += 500) {
      const result = await supabase.from("product_images")
        .select(`
          product_id, image_url, alt_text, is_primary, position,
          product_image_variants (variant_id, position, is_primary)
        `)
        .in("product_id", ids)
        .order("product_id", { ascending: true })
        .order("position", { ascending: true })
        .range(offset, offset + 499);
      if (result.error) {
        console.error("Stock Alerts product image lookup failed:", result.error.message);
        break;
      }
      const batch = (result.data ?? []) as unknown as ImageRow[];
      for (const image of batch) {
        if (!image.image_url?.trim()) continue;
        const available = imagesByProduct.get(image.product_id) ?? [];
        available.push(image);
        imagesByProduct.set(image.product_id, available);
      }
      if (batch.length < 500) break;
    }
  }

  const alerts: StockAlertEntry[] = rows.map((row) => {
    const product = relation(row.product);
    const variant = relation(row.variant);
    const photos = product ? imagesByProduct.get(product.id) ?? [] : [];
    const assigned = variant ? photos
      .filter((image) => image.product_image_variants?.some(
        (assignment) => assignment.variant_id === variant.id,
      ))
      .sort((a, b) => {
        const first = a.product_image_variants?.find((entry) => entry.variant_id === variant.id);
        const second = b.product_image_variants?.find((entry) => entry.variant_id === variant.id);
        return Number(Boolean(second?.is_primary)) - Number(Boolean(first?.is_primary)) ||
          Number(first?.position ?? 0) - Number(second?.position ?? 0);
      }) : [];
    const fallback = [...photos].sort((a, b) =>
      Number(Boolean(b.is_primary)) - Number(Boolean(a.is_primary)) ||
      Number(a.position ?? 0) - Number(b.position ?? 0));
    const photo = assigned[0] ?? fallback[0] ?? null;
    const quantity = Number(variant?.stock_quantity ?? 0);
    const isReady = row.status === "pending" && !!variant && quantity > 0 &&
      ["in_stock", "low_stock"].includes(variant.availability_status);
    return {
      id: row.id,
      email: row.email,
      status: row.status,
      requestedAt: row.requested_at,
      requestedAtText: formatBeirutDate(row.requested_at),
      notifiedAt: row.notified_at,
      notifiedAtText: row.notified_at ? formatBeirutDate(row.notified_at) : null,
      lastAttemptAt: row.last_attempt_at,
      lastError: row.last_error,
      productName: product?.name ?? "Unavailable product",
      productHref: product ? `/admin/products/${product.id}` : null,
      productStatus: product?.status ?? null,
      configuration: variant?.size || null,
      sku: variant?.sku || null,
      availability: variant?.availability_status || null,
      stockQuantity: variant ? quantity : null,
      imageUrl: photo?.image_url ?? null,
      imageAlt: photo?.alt_text || product?.name || "Product photograph",
      readyToContact: isReady,
    };
  }).sort((first, second) =>
    validDate(second.requestedAt) - validDate(first.requestedAt));

  return (
    <AdminShell
      role={admin.role}
      pageTitle="Stock alerts"
      pageDescription="Manage customers waiting for their products to return."
    >
      <StockAlertsWorkspace alerts={alerts} errorMessage={errorMessage} />
    </AdminShell>
  );
}
