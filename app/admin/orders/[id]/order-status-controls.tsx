"use client";

import {
  Check,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  FileText,
  Package,
  Save,
  Trash2,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import OrderDetailsTopNotice from "./order-details-top-notice";

import {
  saveAdminNotes,
  updateOrderStatus,
  updatePaymentStatus,
} from "./actions";

type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "out_for_delivery"
  | "ready_for_pickup"
  | "completed"
  | "cancelled";

type PaymentStatus = "unpaid" | "paid" | "refunded";

type OrderStatusControlsProps = {
  orderId: string;
  currentStatus: OrderStatus;
  currentPaymentStatus: PaymentStatus;
  initialAdminNotes: string;
  fulfillmentMethod: "delivery" | "pickup";
};

const deliveryOrderStatuses: {
  value: OrderStatus;
  label: string;
  description: string;
  icon: typeof Clock3;
}[] = [
  {
    value: "pending",
    label: "Pending",
    description: "Awaiting review",
    icon: Clock3,
  },
  {
    value: "confirmed",
    label: "Confirmed",
    description: "Order accepted",
    icon: CheckCircle2,
  },
  {
    value: "preparing",
    label: "Preparing",
    description: "Items being prepared",
    icon: Package,
  },
  {
    value: "out_for_delivery",
    label: "Out for delivery",
    description: "With the courier",
    icon: Truck,
  },
  {
    value: "completed",
    label: "Completed",
    description: "Delivery completed",
    icon: CheckCircle2,
  },
  {
    value: "cancelled",
    label: "Cancelled",
    description: "Order stopped",
    icon: XCircle,
  },
];

const pickupOrderStatuses: {
  value: OrderStatus;
  label: string;
  description: string;
  icon: typeof Clock3;
}[] = [
  {
    value: "pending",
    label: "Pending",
    description: "Awaiting review",
    icon: Clock3,
  },
  {
    value: "confirmed",
    label: "Confirmed",
    description: "Order accepted",
    icon: CheckCircle2,
  },
  {
    value: "preparing",
    label: "Preparing",
    description: "Items being prepared",
    icon: Package,
  },
  {
    value: "ready_for_pickup",
    label: "Ready for pickup",
    description: "Ready at the store",
    icon: Store,
  },
  {
    value: "completed",
    label: "Completed",
    description: "Order collected",
    icon: CheckCircle2,
  },
  {
    value: "cancelled",
    label: "Cancelled",
    description: "Order stopped",
    icon: XCircle,
  },
];

const paymentStatuses: {
  value: PaymentStatus;
  label: string;
}[] = [
  {
    value: "unpaid",
    label: "Unpaid",
  },
  {
    value: "paid",
    label: "Paid",
  },
  {
    value: "refunded",
    label: "Refunded",
  },
];

export default function OrderStatusControls({
  orderId,
  currentStatus,
  currentPaymentStatus,
  initialAdminNotes,
  fulfillmentMethod,
}: OrderStatusControlsProps) {
  const router = useRouter();
  const orderStatuses =
    fulfillmentMethod === "pickup"
      ? pickupOrderStatuses
      : deliveryOrderStatuses;

  const [selectedStatus, setSelectedStatus] =
    useState<OrderStatus>(currentStatus);

  const [selectedPaymentStatus, setSelectedPaymentStatus] =
    useState<PaymentStatus>(currentPaymentStatus);

  const [adminNotes, setAdminNotes] = useState(initialAdminNotes);
  const [savedNotes, setSavedNotes] = useState(initialAdminNotes);
  const [noticeKey, setNoticeKey] = useState(0);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error" | "">("");
  const [isPending, startTransition] = useTransition();

  const notesChanged = adminNotes.trim() !== savedNotes.trim();

  const selectedStatusMeta = orderStatuses.find(
    (status) => status.value === selectedStatus,
  );

  function requestOrderStatus(status: OrderStatus, label: string) {
    if (status === selectedStatus) {
      return;
    }

    if (
      (status === "cancelled" || status === "completed") &&
      !window.confirm(`Change order status to ${label}? Please confirm this is correct.`)
    ) {
      return;
    }

    applyOrderStatus(status);
  }

  function requestPaymentStatus(paymentStatus: PaymentStatus, label: string) {
    if (paymentStatus === selectedPaymentStatus) {
      return;
    }

    if (
      paymentStatus === "refunded" &&
      !window.confirm(`Change payment status to ${label}? Please confirm this is correct.`)
    ) {
      return;
    }

    applyPaymentStatus(paymentStatus);
  }

  function applyOrderStatus(status: OrderStatus) {
    const previousStatus = selectedStatus;

    setSelectedStatus(status);
    setMessage("");

    startTransition(async () => {
      const result = await updateOrderStatus(orderId, status);

      if (!result.success) {
        setSelectedStatus(previousStatus);
      } else if (status === "completed") {
        setSelectedPaymentStatus("paid");
      }

      setMessage(result.message);
      setMessageType(result.success ? "success" : "error");
      setNoticeKey((value) => value + 1);
      if (result.success) router.refresh();
    });
  }

  function applyPaymentStatus(paymentStatus: PaymentStatus) {
    const previousStatus = selectedPaymentStatus;

    setSelectedPaymentStatus(paymentStatus);
    setMessage("");

    startTransition(async () => {
      const result = await updatePaymentStatus(orderId, paymentStatus);

      if (!result.success) {
        setSelectedPaymentStatus(previousStatus);
      }

      setMessage(result.message);
      setMessageType(result.success ? "success" : "error");
      setNoticeKey((value) => value + 1);
      if (result.success) router.refresh();
    });
  }

  function saveNotes() {
    const previousNotes = savedNotes;

    setMessage("");

    startTransition(async () => {
      const result = await saveAdminNotes(orderId, adminNotes);

      if (result.success) {
        setSavedNotes(adminNotes.trim());
        setAdminNotes(adminNotes.trim());
      } else {
        setSavedNotes(previousNotes);
      }

      setMessage(result.message);
      setMessageType(result.success ? "success" : "error");
      setNoticeKey((value) => value + 1);
      if (result.success) router.refresh();
    });
  }

  function deleteSavedNotes() {
    // Delete the persisted note for this order, not only the input draft.
    if (isPending || !savedNotes.trim()) {
      return;
    }

    if (!window.confirm("Delete the saved admin note for this order? This cannot be undone.")) {
      return;
    }

    setMessage("");

    startTransition(async () => {
      // The existing authorized server action stores blank notes as NULL
      // and maintains updated_at, revalidation and permission checks.
      const result = await saveAdminNotes(orderId, "");

      if (result.success) {
        setSavedNotes("");
        setAdminNotes("");
        router.refresh();
      }

      setMessage(result.success ? "Private admin notes deleted." : result.message);
      setMessageType(result.success ? "success" : "error");
      setNoticeKey((value) => value + 1);
    });
  }

  return (
    <>
      <div className="st-admin-order-controls">
        <section className="st-admin-order-control-card">
          <header className="st-admin-order-control-card__header">
            <div>
              <p>Fulfilment status</p>
              <h2>Manage order progress</h2>
            </div>

            <span
              className={`st-admin-order-control-card__method ${
                fulfillmentMethod === "pickup" ? "is-pickup" : "is-delivery"
              }`}
            >
              {fulfillmentMethod === "pickup" ? (
                <Store aria-hidden="true" />
              ) : (
                <Truck aria-hidden="true" />
              )}

              {fulfillmentMethod === "pickup" ? "Pickup" : "Delivery"}
            </span>
          </header>

          <div
            className="st-admin-order-status-grid"
            aria-label="Order fulfilment status"
          >
            {orderStatuses.map((status) => {
              const Icon = status.icon;
              const selected = selectedStatus === status.value;

              return (
                <button
                  key={status.value}
                  type="button"
                  disabled={isPending}
                  onClick={() => requestOrderStatus(status.value, status.label)}
                  className={`st-admin-order-status-option ${
                    selected ? "is-selected" : ""
                  } ${
                    status.value === "cancelled"
                      ? "is-cancel"
                      : status.value === "completed"
                        ? "is-complete"
                        : ""
                  }`}
                  aria-pressed={selected}
                >
                  <span className="st-admin-order-status-option__icon">
                    {selected ? (
                      <Check aria-hidden="true" />
                    ) : (
                      <Icon aria-hidden="true" />
                    )}
                  </span>

                  <span>{status.label}</span>
                </button>
              );
            })}
          </div>

          {selectedStatusMeta && (
            <div className="st-admin-order-current-status">
              <span>Current</span>
              <strong>{selectedStatusMeta.label}</strong>
              <p>{selectedStatusMeta.description}</p>
            </div>
          )}
        </section>

        <section className="st-admin-order-control-card">
          <header className="st-admin-order-control-card__header">
            <div className="st-admin-order-control-card__title-with-icon">
              <CircleDollarSign aria-hidden="true" />

              <div>
                <p>Payment</p>
                <h2>Payment status</h2>
              </div>
            </div>
          </header>

          <div className="st-admin-payment-status" aria-label="Payment status">
            {paymentStatuses.map((status) => {
              const selected = selectedPaymentStatus === status.value;

              return (
                <button
                  key={status.value}
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    requestPaymentStatus(status.value, status.label)
                  }
                  aria-pressed={selected}
                  className={`st-admin-payment-status__option is-${status.value} ${
                    selected ? "is-selected" : ""
                  }`}
                >
                  <span aria-hidden="true" />
                  {status.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="st-admin-order-control-card">
          <header className="st-admin-order-control-card__header">
            <div className="st-admin-order-control-card__title-with-icon">
              <FileText aria-hidden="true" />

              <div>
                <p>Private</p>
                <h2>Admin notes</h2>
              </div>
            </div>
          </header>

          <div className="st-admin-order-notes">
            <textarea
              value={adminNotes}
              onChange={(event) => setAdminNotes(event.target.value)}
              disabled={isPending}
              rows={5}
              maxLength={3000}
              placeholder="Private fulfilment notes, delivery instructions or customer follow-up."
            />

            <footer>
              <span>{adminNotes.length}/3000</span>

              <div className="st-admin-order-notes__actions">
                <button
                  type="button"
                  className="st-admin-order-notes__delete-button"
                  disabled={isPending || !savedNotes.trim()}
                  onClick={deleteSavedNotes}
                  title={savedNotes.trim() ? "Delete saved note" : "No saved note to delete"}
                >
                  Delete notes
                  <Trash2 aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="st-admin-order-notes__save-button"
                  disabled={isPending || !notesChanged}
                  onClick={saveNotes}
                >
                  <Save aria-hidden="true" />
                  Save notes
                </button>
              </div>
            </footer>
          </div>
        </section>

      </div>

      <OrderDetailsTopNotice
        variant={messageType === "error" ? "error" : "success"}
        title={messageType === "error" ? "Unable to update order" : "Order updated"}
        message={isPending ? "" : message}
        noticeKey={noticeKey}
        onDismiss={() => {
          setMessage("");
          setMessageType("");
        }}
      />
    </>
  );
}
