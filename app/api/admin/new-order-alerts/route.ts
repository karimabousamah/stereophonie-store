import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

// Installer replaces this with its installation time. Existing historical orders
// must not suddenly appear as new alerts after this feature is installed.
const ALERTS_START_AT = "2026-11-19T07:07:00+00:00";

export type NewOrderAlert = {
  id: string;
  orderNumber: string;
  customerName: string;
  total: number;
  fulfillment: "pickup" | "delivery";
  createdAt: string;
  status: string;
  paymentStatus: string;
  giftWrapping: boolean;
  products: {
    name: string;
    configuration: string;
    quantity: number;
    imageUrl: string | null;
  }[];
};

type OrderRow = {
  id: string;
  order_number: string;
  customer_first_name: string | null;
  customer_last_name: string | null;
  total: number | string | null;
  fulfillment_method: string | null;
  created_at: string;
  status: string;
  payment_status: string;
  gift_wrapping_requested: boolean | null;
};

type ItemRow = {
  order_id: string;
  product_name: string | null;
  product_image_url: string | null;
  size: string | null;
  quantity: number | null;
};

async function attachItems(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orders: OrderRow[],
): Promise<NewOrderAlert[]> {
  const orderIds = orders.map((order) => order.id);
  let items: ItemRow[] = [];
  if (orderIds.length) {
    const result = await supabase
      .from("order_items")
      .select("order_id, product_name, product_image_url, size, quantity")
      .in("order_id", orderIds);
    if (result.error) throw new Error("Unable to retrieve ordered products.");
    items = (result.data ?? []) as unknown as ItemRow[];
  }
  return orders.map((order) => ({
    id: order.id,
    orderNumber: order.order_number,
    customerName: [order.customer_first_name, order.customer_last_name]
      .map((name) => String(name ?? "").trim())
      .filter(Boolean)
      .join(" ") || "Store customer",
    total: Number(order.total ?? 0),
    fulfillment: order.fulfillment_method === "pickup" ? "pickup" : "delivery",
    createdAt: order.created_at,
    status: order.status,
    paymentStatus: order.payment_status,
    giftWrapping: Boolean(order.gift_wrapping_requested),
    products: items
      .filter((item) => item.order_id === order.id)
      .map((item) => ({
        name: String(item.product_name ?? "Product"),
        configuration: String(item.size ?? ""),
        quantity: Number(item.quantity ?? 1),
        imageUrl: item.product_image_url || null,
      })),
  }));
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") {
    return NextResponse.json({ success: false, message: "Authentication required." }, { status: 401 });
  }
  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("is_active")
    .eq("user_id", userId)
    .single();
  if (adminError || !admin?.is_active) {
    return NextResponse.json({ success: false, message: "Administrator access required." }, { status: 403 });
  }

  const demoMode = request.nextUrl.searchParams.get("demo");
  const demo = demoMode === "1" || demoMode === "delivery";
  const host = request.nextUrl.hostname;
  if (demo && host !== "localhost" && host !== "127.0.0.1") {
    return NextResponse.json({ success: false, message: "Demo is available on localhost only." }, { status: 404 });
  }

  try {
    let query = supabase
      .from("orders")
      .select("id, order_number, customer_first_name, customer_last_name, total, fulfillment_method, created_at, status, payment_status, gift_wrapping_requested")
      .eq("order_source", "storefront")
      .order("created_at", { ascending: false })
      .limit(30);
    if (!demo) query = query.gte("created_at", ALERTS_START_AT);
    const { data, error } = await query;
    if (error) throw error;
    const orders = (data ?? []) as unknown as OrderRow[];
    const alerts = await attachItems(supabase, orders);
    if (demo) {
      // ST ADMIN V59 SINGLE-PRODUCT SCROLL AND THREE-ITEM PREVIEW
      // Admin-only, localhost-only visual test. Compose THREE actual catalog
      // line items from two prior orders. This does not represent a newly placed
      // order and never writes, creates or modifies order/read data.
      const historicalOrder = alerts.find((order) => order.products.length === 2);
      const anotherOrder = alerts.find(
        (order) => order.id !== historicalOrder?.id && order.products.length === 1,
      );
      const thirdProduct = anotherOrder?.products[0];
      if (!historicalOrder || !anotherOrder || !thirdProduct) {
        return NextResponse.json(
          { success: false, message: "Historical two-item and one-item orders are required for the localhost three-product visual preview." },
          { status: 404, headers: { "Cache-Control": "private, no-store" } },
        );
      }
      const visualPreview: NewOrderAlert = {
        ...historicalOrder,
        // V60: localhost-only visual fulfillment override. All real saved orders
        // remain unchanged, including the actual historical pickup method.
        fulfillment: demoMode === "delivery" ? "delivery" : historicalOrder.fulfillment,
        products: [...historicalOrder.products, thirdProduct],
        total: Math.round((historicalOrder.total + anotherOrder.total) * 100) / 100,
      };
      return NextResponse.json(
        { success: true, viewerId: userId, orders: [visualPreview] },
        { headers: { "Cache-Control": "private, no-store, max-age=0" } },
      );
    }
    return NextResponse.json(
      { success: true, viewerId: userId, orders: alerts },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("Admin new-order alert lookup failed:", error);
    return NextResponse.json({ success: false, message: "Order alerts could not be loaded." }, { status: 500 });
  }
}
