"use client";

import { Package, ZoomIn } from "lucide-react";
import { useRef, useState } from "react";
import AdminImagePreviewModal from "@/components/admin/admin-image-preview-modal";

type OrderProductPhotoProps = {
  imageUrl: string | null;
  productName: string;
};

function safeImageUrl(value: string | null): string | null {
  const src = value?.trim() ?? "";
  if (!src) return null;
  // Only remote image URLs or ordinary root-relative image paths.
  if (/^https?:\/\/[^\s]+$/i.test(src)) return src;
  if (src.startsWith("/") && !src.startsWith("//") && !src.includes("\\")) return src;
  return null;
}

export default function OrderProductPhoto({ imageUrl, productName }: OrderProductPhotoProps) {
  const src = safeImageUrl(imageUrl);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);


  if (!src || failed) {
    return (
      <span className="st-order-detail-v2__product-icon" aria-label="Product photo unavailable">
        <Package aria-hidden="true" />
      </span>
    );
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="st-order-detail-v2__product-photo"
        onClick={() => setOpen(true)}
        aria-label={`View product photo: ${productName}`}
        title={`View photo of ${productName}`}
      >
        {/* The stored public image URL is not necessarily a Next Image configured remotePattern. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={productName} loading="lazy" decoding="async" onError={() => setFailed(true)} />
        <span className="st-order-detail-v2__product-zoom"><ZoomIn aria-hidden="true" /></span>
      </button>
      {open ? (
        <AdminImagePreviewModal
          imageUrl={src}
          imageAlt={productName}
          title={productName}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
