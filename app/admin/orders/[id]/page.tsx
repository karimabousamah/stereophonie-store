import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Download,
  Clock3,
  Mail,
  Gift,
  MapPin,
  Package,
  Phone,
  Printer,
  ReceiptText,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  XCircle,
} from "lucide-react";
import { notFound, redirect } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";
import { createClient } from "@/lib/supabase/server";

import OrderStatusControls from "./order-status-controls";
import OrderNumberCopy from "./order-number-copy";
import DownloadOrderReceiptButton from "./download-order-receipt-button";
import OrderProductPhoto from "./order-product-photo";

import DeleteOrderControl from "./delete-order-control";
type OrderDetailsPageProps = {
  params: Promise<{
    id: string;
  }>;
};

type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "out_for_delivery"
  | "ready_for_pickup"
  | "completed"
  | "cancelled";

type PaymentStatus = "unpaid" | "paid" | "refunded";

type OrderItem = {
  id: string;
  product_name: string;
  product_image_url: string | null;
  size: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

type Order = {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  fulfillment_method: "delivery" | "pickup";
  gift_wrapping_requested: boolean;
  customer_first_name: string;
  customer_last_name: string;
  customer_email: string;
  customer_phone: string;
  delivery_city: string;
  delivery_area: string;
  delivery_address: string | null;
  delivery_building: string | null;
  delivery_floor: string | null;
  delivery_notes: string | null;
  admin_notes: string | null;
  coupon_code: string | null;
  subtotal: number;
  discount_amount: number;
  delivery_fee: number;
  total: number;
  created_at: string;
  status_updated_at: string | null;
  updated_at: string | null;
  order_items: OrderItem[];
};

const deliveryFulfilmentSteps: {
  value: OrderStatus;
  label: string;
  icon: typeof Clock3;
}[] = [
  {
    value: "pending",
    label: "Pending",
    icon: Clock3,
  },
  {
    value: "confirmed",
    label: "Confirmed",
    icon: CheckCircle2,
  },
  {
    value: "preparing",
    label: "Preparing",
    icon: Package,
  },
  {
    value: "out_for_delivery",
    label: "Out for delivery",
    icon: Truck,
  },
  {
    value: "completed",
    label: "Completed",
    icon: CheckCircle2,
  },
];

const pickupFulfilmentSteps: {
  value: OrderStatus;
  label: string;
  icon: typeof Clock3;
}[] = [
  {
    value: "pending",
    label: "Pending",
    icon: Clock3,
  },
  {
    value: "confirmed",
    label: "Confirmed",
    icon: CheckCircle2,
  },
  {
    value: "preparing",
    label: "Preparing",
    icon: Package,
  },
  {
    value: "ready_for_pickup",
    label: "Ready for pickup",
    icon: Package,
  },
  {
    value: "completed",
    label: "Completed",
    icon: CheckCircle2,
  },
];

// Recorded database instants are displayed in the store's local timezone;
// the server's deployment timezone must not affect admin timestamps.
function formatDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) {
    return "Not recorded";
  }

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Beirut",
    timeZoneName: "short",
  }).format(new Date(value));
}

// Legacy records may have status_updated_at newer than updated_at.
// Preserve the latest *recorded* database change without manufacturing dates.
function getLatestRecordedModification(...values: (string | null | undefined)[]) {
  const valid = values
    .filter((value): value is string => Boolean(value && Number.isFinite(Date.parse(value))))
    .map((value) => Date.parse(value));
  return valid.length ? new Date(Math.max(...valid)).toISOString() : null;
}

function getStatusDetails(status: OrderStatus) {
  switch (status) {
    case "confirmed":
      return {
        label: "Confirmed",
        icon: CheckCircle2,
        className: "border-blue-400/25 bg-blue-400/[0.08] text-blue-300",
      };

    case "preparing":
      return {
        label: "Preparing",
        icon: Package,
        className: "border-amber-400/25 bg-amber-400/[0.08] text-amber-300",
      };

    case "out_for_delivery":
      return {
        label: "Out for delivery",
        icon: Truck,
        className: "border-violet-400/25 bg-violet-400/[0.08] text-violet-300",
      };
    case "ready_for_pickup":
      return {
        label: "Ready for pickup",
        icon: Package,
        className: "border-amber-300/30 bg-amber-300/[0.08] text-amber-200",
      };

    case "completed":
      return {
        label: "Completed",
        icon: CheckCircle2,
        className:
          "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300",
      };

    case "cancelled":
      return {
        label: "Cancelled",
        icon: XCircle,
        className: "border-red-400/25 bg-red-400/[0.08] text-red-300",
      };

    default:
      return {
        label: "Pending",
        icon: Clock3,
        className: "border-white/10 bg-white/[0.04] text-white/55",
      };
  }
}

function getCurrentStepIndex(
  status: OrderStatus,
  steps: { value: OrderStatus }[],
) {
  if (status === "cancelled") {
    return -1;
  }

  return steps.findIndex((step) => step.value === status);
}

export default async function OrderDetailsPage({
  params,
}: OrderDetailsPageProps) {
  const { id } = await params;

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

  const { data, error } = await supabase
    .from("orders")
    .select(
      `
      id,
      order_number,
      status,
      payment_status,
        fulfillment_method,
      customer_first_name,
      customer_last_name,
      customer_email,
      customer_phone,
      delivery_city,
      delivery_area,
      delivery_address,
      delivery_building,
      delivery_floor,
      delivery_notes,
      gift_wrapping_requested,
      admin_notes,
      coupon_code,
      subtotal,
      discount_amount,
      delivery_fee,
      total,
      created_at,
      status_updated_at,
      updated_at,
      order_items (
        id,
        product_name,
        product_image_url,
        size,
        quantity,
        unit_price,
        line_total
      )
    `,
    )
    .eq("id", id)
    .single();

  if (error || !data) {
    notFound();
  }

  const order = data as Order;
  const lastModifiedAt = getLatestRecordedModification(
    order.created_at, order.updated_at, order.status_updated_at,
  );

  const statusDetails = getStatusDetails(order.status);

  const StatusIcon = statusDetails.icon;

  const fulfillmentMethod =
    order.fulfillment_method === "pickup" ? "pickup" : "delivery";

  const fulfilmentSteps =
    fulfillmentMethod === "pickup"
      ? pickupFulfilmentSteps
      : deliveryFulfilmentSteps;

  const currentStepIndex = getCurrentStepIndex(order.status, fulfilmentSteps);

  const totalQuantity = order.order_items.reduce(
    (sum, item) => sum + Number(item.quantity),
    0,
  );

  const fullAddress = [
    order.delivery_address,
    order.delivery_building ? `Building: ${order.delivery_building}` : null,
    order.delivery_floor ? `Floor/apartment: ${order.delivery_floor}` : null,
    order.delivery_area,
    order.delivery_city,
    "Lebanon",
  ].filter(Boolean);

  return (
    <AdminShell
      role={admin.role}
      pageTitle="Order details"
      pageDescription="Review customer information, purchased items, payment and fulfilment progress."
    >
      <main id="st-order-detail-v2" className="st-order-detail-v2">
        <div className="st-order-detail-v2__workspace">
          {/* V42: shared Products/Categories notice in normal page flow. */}
          <div id="st-order-detail-v42-notice-slot" />
          <section className="st-order-detail-v2__panel st-order-detail-v43__record" aria-labelledby="st-order-detail-record-heading">
            <div className="st-order-detail-v2__panel-header st-order-detail-v43__record-header">
              <div className="st-order-detail-v2__panel-heading">
                <span className="st-order-detail-v2__eyebrow">Order overview</span>
                <h2 id="st-order-detail-record-heading">Order record</h2>
              </div>
            <div className="st-order-detail-v2__badges" aria-label="Order information">
              <span className={`st-order-detail-v2__badge is-${order.status}`}>
                <StatusIcon aria-hidden="true" />
                {statusDetails.label}
              </span>
              <span className={`st-order-detail-v2__badge${fulfillmentMethod === "pickup" ? " is-pickup" : " is-delivery"}`}>
                {fulfillmentMethod === "pickup" ? <Store aria-hidden="true" /> : <Truck aria-hidden="true" />}
                {fulfillmentMethod === "pickup" ? "Store pickup" : "Delivery"}
              </span>
              <span className={`st-order-detail-v2__badge is-payment-${order.payment_status}`}>
                {order.payment_status}
              </span>
              {order.gift_wrapping_requested ? (
                <span className="st-order-detail-v2__badge is-gift">
                  <Gift aria-hidden="true" />
                  Gift wrapping
                </span>
              ) : null}
            </div>
            </div>
            <div className="st-order-detail-v43__record-body">
              <div className="st-order-detail-v46__number-row">
                <div className="st-order-detail-v43__record-number">
                  <span className="st-order-detail-v2__eyebrow">Order number</span>
                  <OrderNumberCopy orderNumber={order.order_number} />
                </div>
                <div className="st-order-detail-v47__receipt-tools" aria-label="Order receipt options">
                  <div className="st-order-detail-v47__receipt-caption">
                    <span>Order receipt</span>
                    <small>Printable PDF</small>
                  </div>
                  <nav className="st-order-detail-v46__receipt-actions" aria-label="Order receipt actions">
                    <a
                      href={`/admin/orders/${order.id}/receipt`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="st-order-detail-v46__receipt-action st-order-detail-v47__receipt-primary"
                      title="Open the receipt PDF to view or print it"
                    >
                      <Printer aria-hidden="true" />
                      View &amp; print
                    </a>
                    <DownloadOrderReceiptButton orderId={order.id} orderNumber={order.order_number} />
                  </nav>
                </div>
              </div>
              <div className="st-order-detail-v43__record-metadata">
                <div>
                  <span className="st-order-detail-v43__meta-label">Placed on</span>
                  <time dateTime={order.created_at} title="Store local time (Beirut)">{formatDate(order.created_at)}</time>
                </div>
                <div>
                  <span className="st-order-detail-v43__meta-label">Last modified</span>
                  {lastModifiedAt ? (
                    <time dateTime={lastModifiedAt} title="Latest recorded change · Beirut time">{formatDate(lastModifiedAt)}</time>
                  ) : (
                    <span className="st-order-detail-v43__missing-date">Not recorded</span>
                  )}
                </div>
              </div>
            </div>
          </section>

          <section className="st-order-detail-v2__snapshot" aria-label="Order overview">
            <div>
              <span>Customer</span>
              <strong>{order.customer_first_name} {order.customer_last_name}</strong>
            </div>
            <div>
              <span>Items purchased</span>
              <strong>{totalQuantity} {totalQuantity === 1 ? "item" : "items"}</strong>
            </div>
            <div>
              <span>Fulfilment</span>
              <strong>{fulfillmentMethod === "pickup" ? "Store pickup" : "Delivery"}</strong>
            </div>
            <div>
              <span>Order total</span>
              <strong>${Number(order.total).toFixed(2)}</strong>
            </div>
          </section>

          {order.gift_wrapping_requested ? (
            <section className="st-order-detail-v2__gift" data-admin-gift-wrap-request="true">
              <span className="st-order-detail-v2__gift-icon"><Gift aria-hidden="true" /></span>
              <div>
                <strong>Gift wrapping requested</strong>
                <p>Wrap the items as a gift before delivery or store pickup.</p>
              </div>
            </section>
          ) : null}

          <section className="st-order-detail-v2__panel st-order-detail-v2__progress" data-admin-order-roadmap="true" aria-label="Order progress">
            <div className="st-order-detail-v2__panel-header">
              <div className="st-order-detail-v2__panel-heading">
                <span className="st-order-detail-v2__eyebrow">Fulfilment tracking</span>
                <h2>Order progress</h2>
              </div>
              <span className="st-order-detail-v2__progress-label">{statusDetails.label}</span>
            </div>
            {order.status === "cancelled" ? (
              <div className="st-order-detail-v2__cancelled">
                <XCircle aria-hidden="true" />
                <div>
                  <strong>Order cancelled</strong>
                  <p>Fulfilment has been stopped for this order.</p>
                </div>
              </div>
            ) : (
              <ol className="st-order-detail-v2__timeline">
                {fulfilmentSteps.map((step, index) => {
                  const Icon = step.icon;
                  const completed = index <= currentStepIndex;
                  const current = index === currentStepIndex;
                  return (
                    <li
                      key={step.value}
                      className={`st-order-detail-v2__timeline-step${completed ? " is-complete" : ""}${current ? " is-current" : ""}`}
                      aria-current={current ? "step" : undefined}
                    >
                      <span className="st-order-detail-v2__timeline-indicator">
                        {index < currentStepIndex ? <Check aria-hidden="true" /> : <Icon aria-hidden="true" />}
                      </span>
                      <span className="st-order-detail-v2__timeline-label">{step.label}</span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <div className="st-order-detail-v2__columns">
            <div className="st-order-detail-v2__main-column">
              <section className="st-order-detail-v2__panel st-order-detail-v2__products" aria-labelledby="st-order-detail-products-heading">
                <div className="st-order-detail-v2__panel-header">
                  <div className="st-order-detail-v2__panel-heading">
                    <div>
                      <span className="st-order-detail-v2__eyebrow">Order contents</span>
                      <h2 id="st-order-detail-products-heading">Purchased products</h2>
                    </div>
                  </div>
                  <span className="st-order-detail-v2__count">{totalQuantity} {totalQuantity === 1 ? "item" : "items"}</span>
                </div>
                <div className="st-order-detail-v2__products-head" aria-hidden="true">
                  <span>Product</span><span>Quantity</span><span>Unit price</span><span>Amount</span>
                </div>
                <div className="st-order-detail-v2__product-list">
                  {order.order_items.map((item) => (
                    <article key={item.id} className="st-order-detail-v2__product-row">
                      <div className="st-order-detail-v2__product-identity">
                        <OrderProductPhoto imageUrl={item.product_image_url} productName={item.product_name} />
                        <div>
                          <strong>{item.product_name}</strong>
                          <small>{item.size ? `Configuration: ${item.size}` : "Standard configuration"}</small>
                        </div>
                      </div>
                      <div className="st-order-detail-v2__product-number" data-label="Quantity">{item.quantity}</div>
                      <div className="st-order-detail-v2__product-number" data-label="Unit price">${Number(item.unit_price).toFixed(2)}</div>
                      <strong className="st-order-detail-v2__product-amount" data-label="Amount">${Number(item.line_total).toFixed(2)}</strong>
                    </article>
                  ))}
                </div>
              </section>

              <div className="st-order-detail-v2__info-grid">
                <section className="st-order-detail-v2__panel" aria-labelledby="st-order-detail-customer-heading">
                  <div className="st-order-detail-v2__panel-header">
                    <div className="st-order-detail-v2__panel-heading">
                      <div>
                        <span className="st-order-detail-v2__eyebrow">Contact information</span>
                        <h2 id="st-order-detail-customer-heading">Customer</h2>
                      </div>
                    </div>
                  </div>
                  <div className="st-order-detail-v2__info-body">
                    <strong className="st-order-detail-v2__person-name">{order.customer_first_name} {order.customer_last_name}</strong>
                    <div className="st-order-detail-v2__contact-links">
                      <a href={`mailto:${order.customer_email}`}>
                        <Mail aria-hidden="true" /><span>{order.customer_email}</span>
                      </a>
                      <a href={`tel:${order.customer_phone}`}>
                        <Phone aria-hidden="true" /><span>{order.customer_phone}</span>
                      </a>
                    </div>
                  </div>
                </section>

                <section className="st-order-detail-v2__panel" aria-labelledby="st-order-detail-fulfilment-heading">
                  <div className="st-order-detail-v2__panel-header">
                    <div className="st-order-detail-v2__panel-heading">
                      <div>
                        <span className="st-order-detail-v2__eyebrow">Fulfilment details</span>
                        <h2 id="st-order-detail-fulfilment-heading">{fulfillmentMethod === "pickup" ? "Store pickup" : "Delivery address"}</h2>
                      </div>
                    </div>
                  </div>
                  <div className="st-order-detail-v2__info-body">
                    {fulfillmentMethod === "pickup" ? (
                      <>
                        <strong className="st-order-detail-v2__person-name">Stereophonie Store</strong>
                        <p className="st-order-detail-v2__muted">Mtaileb, Lebanon</p>
                        <p className="st-order-detail-v2__fulfilment-note">The customer will collect the order directly from the store. No delivery address is required.</p>
                        <a className="st-order-detail-v2__location-link" href="https://maps.app.goo.gl/kCsBPgCRFXaK298i6?g_st=ic" target="_blank" rel="noreferrer">
                          <MapPin aria-hidden="true" /> Open store location
                        </a>
                      </>
                    ) : (
                      <>
                        <div className="st-order-detail-v2__address">
                          {fullAddress.map((line, index) => (
                            <p key={`${line}-${index}`}>{line}</p>
                          ))}
                        </div>
                        {order.delivery_notes ? (
                          <div className="st-order-detail-v2__delivery-notes">
                            <span className="st-order-detail-v2__eyebrow">Customer delivery notes</span>
                            <p>{order.delivery_notes}</p>
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                </section>
              </div>

              <section className="st-order-detail-v2__panel" aria-labelledby="st-order-detail-payment-heading">
                <div className="st-order-detail-v2__panel-header">
                  <div className="st-order-detail-v2__panel-heading">
                    <div>
                      <span className="st-order-detail-v2__eyebrow">Order charges</span>
                      <h2 id="st-order-detail-payment-heading">Payment summary</h2>
                    </div>
                  </div>
                  <span className={`st-order-detail-v2__small-state is-${order.payment_status}`}>{order.payment_status}</span>
                </div>
                <div className="st-order-detail-v2__payment-body">
                  <div><span>Subtotal</span><strong>${Number(order.subtotal).toFixed(2)}</strong></div>
                  {Number(order.discount_amount) > 0 ? (
                    <div>
                      <span>Discount{order.coupon_code ? ` · ${order.coupon_code}` : ""}</span>
                      <strong>−${Number(order.discount_amount).toFixed(2)}</strong>
                    </div>
                  ) : null}
                  <div>
                    <span>{fulfillmentMethod === "pickup" ? "Store pickup" : "Delivery fee"}</span>
                    <strong>{fulfillmentMethod === "pickup" ? "Free" : `$${Number(order.delivery_fee).toFixed(2)}`}</strong>
                  </div>
                </div>
                <div className="st-order-detail-v2__payment-total">
                  <div><strong>Total</strong><small>Taxes included</small></div>
                  <strong>${Number(order.total).toFixed(2)}</strong>
                </div>
              </section>
            </div>

            <aside className="st-order-detail-v2__sidebar" aria-label="Order management">
              <OrderStatusControls
                orderId={order.id}
                currentStatus={order.status}
                fulfillmentMethod={fulfillmentMethod}
                currentPaymentStatus={order.payment_status}
                initialAdminNotes={order.admin_notes ?? ""}
              />
              <DeleteOrderControl orderId={order.id} orderNumber={order.order_number} />
            </aside>
          </div>
        </div>
      </main>
    </AdminShell>
  );
}
