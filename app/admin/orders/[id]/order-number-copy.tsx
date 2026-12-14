"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

type CopyFeedback = "idle" | "copied" | "failed";

function fallbackCopy(value: string): boolean {
  // Clipboard API access is restricted on some non-HTTPS local domains.
  const field = document.createElement("textarea");
  const previousFocus = document.activeElement;
  field.value = value;
  field.readOnly = true;
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0";
  document.body.appendChild(field);
  field.focus();
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  } finally {
    field.remove();
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
  }
  return copied;
}

export default function OrderNumberCopy({ orderNumber }: { orderNumber: string }) {
  const [feedback, setFeedback] = useState<CopyFeedback>("idle");

  useEffect(() => {
    if (feedback === "idle") return;
    const timeout = window.setTimeout(() => setFeedback("idle"), 2300);
    return () => window.clearTimeout(timeout);
  }, [feedback]);

  async function copyOrderNumber() {
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(orderNumber);
        copied = true;
      }
    } catch {
      // Fall through to a local-domain-compatible copy method.
    }
    if (!copied) copied = fallbackCopy(orderNumber);
    setFeedback(copied ? "copied" : "failed");
  }

  return (
    <>
      <h1 className="st-order-number-copy__heading">
        <button
          type="button"
          className="st-order-number-copy__button"
          onClick={copyOrderNumber}
          title="Click to copy order number"
          aria-label={`Copy order number ${orderNumber}`}
        >
          <span className="st-order-number-copy__value">{orderNumber}</span>
          <span className="st-order-number-copy__affordance" aria-hidden="true">
            {feedback === "copied" ? <Check /> : <Copy />}
            <span>{feedback === "copied" ? "Copied" : feedback === "failed" ? "Unable to copy" : "Copy"}</span>
          </span>
        </button>
      </h1>
      <span className="sr-only" role="status" aria-live="polite">
        {feedback === "copied" ? "Order number copied to clipboard." : feedback === "failed" ? "Unable to copy order number." : ""}
      </span>
    </>
  );
}
