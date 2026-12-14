"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import ProductActionNotice from "@/components/admin/products/product-action-notice";

type Props = {
  variant: "success" | "error";
  title: string;
  message: string;
  noticeKey?: number;
  onDismiss: () => void;
};

export default function OrderDetailsTopNotice({
  variant,
  title,
  message,
  noticeKey = 0,
  onDismiss,
}: Props) {
  // Portal into the existing page layout, not a floating body-level toast.
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setTarget(document.getElementById("st-order-detail-v42-notice-slot"));
  }, []);

  if (!target || !message) return null;

  return createPortal(
    <ProductActionNotice
      key={`${noticeKey}-${variant}`}
      variant={variant}
      title={title}
      message={message}
      onDismiss={onDismiss}
    />,
    target,
  );
}
