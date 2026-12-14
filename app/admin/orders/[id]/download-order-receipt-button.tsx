"use client";

import { Download } from "lucide-react";
import { useState } from "react";

type Props = { orderId: string; orderNumber: string };

export default function DownloadOrderReceiptButton({ orderId, orderNumber }: Props) {
  const [loading, setLoading] = useState(false);

  async function downloadPdf() {
    if (loading) return;
    setLoading(true);
    try {
      // Fetch the same authenticated server route without triggering admin
      // navigation. The server must still check active administrator access.
      const response = await fetch(
        `/admin/orders/${encodeURIComponent(orderId)}/receipt?download=1`,
        { method: "GET", credentials: "same-origin", cache: "no-store" },
      );
      if (!response.ok) {
        throw new Error(`Receipt request returned HTTP ${response.status}`);
      }
      const mimeType = response.headers.get("content-type") ?? "";
      if (!mimeType.toLowerCase().includes("application/pdf")) {
        throw new Error("Receipt response was not a PDF");
      }
      const file = await response.blob();
      if ((await file.slice(0, 5).text()) !== "%PDF-") {
        throw new Error("The receipt file did not contain a PDF header");
      }

      const safeNumber = orderNumber.replace(/[^a-zA-Z0-9_-]+/g, "-");
      const objectUrl = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `Stereophonie-Receipt-${safeNumber}.pdf`;
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (error) {
      console.error("Admin receipt download failed:", error);
      window.alert(
        "Could not download the order receipt. Please try again, or use View & print.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      className="st-order-detail-v46__receipt-action st-order-detail-v47__receipt-secondary st-order-detail-v50__download-button"
      onClick={downloadPdf}
      disabled={loading}
      aria-busy={loading}
      title="Download this order's receipt as a PDF"
    >
      <Download aria-hidden="true" />
      Download PDF
    </button>
  );
}
