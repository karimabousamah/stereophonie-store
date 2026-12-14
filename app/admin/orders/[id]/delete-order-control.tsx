"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteOrder } from "./actions";
import OrderDetailsTopNotice from "./order-details-top-notice";

type DeleteOrderControlProps = {
  orderId: string;
  orderNumber: string;
};

export default function DeleteOrderControl({
  orderId,
  orderNumber,
}: DeleteOrderControlProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState("");
  const [noticeKey, setNoticeKey] = useState(0);

  function requestDelete() {
    if (isPending) return;

    // Use the browser's built-in confirmation UI, not a custom page modal.
    const approved = window.confirm(
      `Permanently delete order ${orderNumber}? This action cannot be undone.`,
    );
    if (!approved) return;

    setErrorMessage("");
    startTransition(async () => {
      try {
        const result = await deleteOrder(orderId);
        if (!result.success) {
          setErrorMessage(result.message);
          setNoticeKey((value) => value + 1);
          return;
        }
        router.replace("/admin/orders");
        router.refresh();
      } catch {
        setErrorMessage("The order could not be deleted. Please try again.");
        setNoticeKey((value) => value + 1);
      }
    });
  }

  return (
    <>
      <div className="st-admin-order-delete-minimal">
        <button
          type="button"
          data-destructive-trigger="true"
          onClick={requestDelete}
          disabled={isPending}
          className="st-admin-order-delete-minimal__button"
        >
          <Trash2 aria-hidden="true" />
          Delete order
        </button>
      </div>
      <OrderDetailsTopNotice
        variant="error"
        title="Unable to delete order"
        message={errorMessage}
        noticeKey={noticeKey}
        onDismiss={() => setErrorMessage("")}
      />
    </>
  );
}
