import "server-only";

import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  buildOrderReceiptPdf,
  type OrderReceiptItem,
} from "@/lib/email/order-receipt-pdf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

type UnknownRow = Record<string, unknown>;

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function numberValue(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function safeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]+/g, "-");
}

function errorResponse(message: string, status: number) {
  return new NextResponse(message, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
    },
  });
}

export async function GET(request: Request, context: RouteContext) {
  const { id: rawId } = await context.params;
  const orderId = rawId.trim();

  if (!orderId) {
    return errorResponse("Receipt not found.", 404);
  }

  // Same signed-in and active-admin checks as Order Details.
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    return errorResponse("Please sign in to an administrator account.", 401);
  }

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("is_active")
    .eq("user_id", userId)
    .single();

  if (adminError || !admin?.is_active) {
    return errorResponse("Administrator access required.", 403);
  }

  const { data: orderData, error: orderError } = await supabase
    .from("orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError) {
    console.error("Admin receipt order lookup failed:", orderError.message);
    return errorResponse("Receipt is temporarily unavailable.", 503);
  }

  if (!orderData) {
    return errorResponse("Receipt not found.", 404);
  }

  const order = orderData as UnknownRow;

  const { data: itemData, error: itemError } = await supabase
    .from("order_items")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: true });

  if (itemError) {
    console.error("Admin receipt items lookup failed:", itemError.message);
    return errorResponse("Receipt is temporarily unavailable.", 503);
  }

  const rows = (itemData ?? []) as UnknownRow[];
  const variantIds = Array.from(
    new Set(rows.map((row) => clean(row.variant_id)).filter(Boolean)),
  );
  const skuByVariantId = new Map<string, string>();

  if (variantIds.length > 0) {
    const { data: variants, error: variantsError } = await supabase
      .from("product_variants")
      .select("id, sku")
      .in("id", variantIds);

    if (variantsError) {
      // SKUs are supplementary; a missing SKU must not block the receipt.
      console.error("Admin receipt SKU lookup failed:", variantsError.message);
    } else {
      for (const variant of variants ?? []) {
        const row = variant as UnknownRow;
        const id = clean(row.id);
        if (id) {
          skuByVariantId.set(id, clean(row.sku));
        }
      }
    }
  }

  const items: OrderReceiptItem[] = rows.map((row) => {
    const variantId = clean(row.variant_id);
    return {
      name:
        clean(row.product_name) ||
        clean(row.name) ||
        clean(row.title) ||
        "Product",
      sku: variantId ? skuByVariantId.get(variantId) || null : null,
      configuration:
        clean(row.variant_name) ||
        clean(row.configuration) ||
        clean(row.size) ||
        null,
      quantity: Math.max(1, Math.trunc(numberValue(row.quantity))),
      unitPrice: Math.max(
        0,
        numberValue(row.unit_price ?? row.price ?? row.product_price),
      ),
    };
  });

  const fulfillmentMethod =
    clean(order.fulfillment_method) === "pickup" ? "pickup" : "delivery";
  const orderNumber = clean(order.order_number) || "Order";

  try {
    // The existing PDF generator is already used for customer receipts.
    // Private admin notes and admin-only controls are never passed to it.
    const pdf = await buildOrderReceiptPdf({
      orderNumber,
      createdAt: clean(order.created_at) || null,
      fulfillmentMethod,
      paymentMethod: "cash_on_delivery",
      customer: {
        firstName: clean(order.customer_first_name),
        lastName: clean(order.customer_last_name),
        email: clean(order.customer_email),
        phone: clean(order.customer_phone),
        country: clean(order.delivery_country),
        city: clean(order.delivery_city),
        area: clean(order.delivery_area),
        address: clean(order.delivery_address),
        building: clean(order.delivery_building),
        floor: clean(order.delivery_floor),
        deliveryNotes: clean(order.delivery_notes),
      },
      items,
      subtotal: Math.max(0, numberValue(order.subtotal)),
      discountAmount: Math.max(0, numberValue(order.discount_amount)),
      deliveryFee: Math.max(0, numberValue(order.delivery_fee)),
      total: Math.max(0, numberValue(order.total)),
      couponCode: clean(order.coupon_code) || null,
    });

    const disposition =
      new URL(request.url).searchParams.get("download") === "1"
        ? "attachment"
        : "inline";

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="Stereophonie-Receipt-${safeFilename(orderNumber)}.pdf"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow, noarchive",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch (error) {
    console.error("Admin receipt PDF generation failed:", error);
    return errorResponse("The PDF receipt could not be generated.", 500);
  }
}
