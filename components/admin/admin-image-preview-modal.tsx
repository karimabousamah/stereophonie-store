"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type AdminImagePreviewModalProps = {
  imageUrl: string;
  imageAlt: string;
  title: string;
  onClose: () => void;
};

/** Shared Order Details / Categories / Subcategories image viewer. */
export default function AdminImagePreviewModal({
  imageUrl,
  imageAlt,
  title,
  onClose,
}: AdminImagePreviewModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const [imageFailed, setImageFailed] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  onCloseRef.current = onClose;

  // Delay unmount until the short exit animation finishes.
  const requestClose = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    exitTimerRef.current = window.setTimeout(() => onCloseRef.current(), reducedMotion ? 0 : 240);
  };

  useEffect(() => {
    // Never mutate html/body overflow or position: Safari scrollbars make the
    // admin dashboard jump when a modal is opened or closed.
    const previousFocus = document.activeElement;
    const raf = requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));

    function handleKeys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if (!buttons.length) { event.preventDefault(); return; }
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          event.preventDefault(); last.focus({ preventScroll: true });
        } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          event.preventDefault(); first.focus({ preventScroll: true });
        }
        return;
      }
      if (["PageDown", "PageUp", "Home", "End", " ", "ArrowDown", "ArrowUp"].includes(event.key)) {
        const canvas = canvasRef.current;
        if (!(canvas && event.target instanceof Node && canvas.contains(event.target))) event.preventDefault();
      }
    }

    function preventOutsideScroll(event: WheelEvent | TouchEvent) {
      const canvas = canvasRef.current;
      if (!(canvas && event.target instanceof Node && canvas.contains(event.target)) && event.cancelable) {
        event.preventDefault();
      }
    }

    window.addEventListener("keydown", handleKeys);
    document.addEventListener("wheel", preventOutsideScroll, { passive: false, capture: true });
    document.addEventListener("touchmove", preventOutsideScroll, { passive: false, capture: true });
    return () => {
      cancelAnimationFrame(raf);
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
      window.removeEventListener("keydown", handleKeys);
      document.removeEventListener("wheel", preventOutsideScroll, true);
      document.removeEventListener("touchmove", preventOutsideScroll, true);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  return typeof document !== "undefined"
    ? createPortal(
        <div className="st-order-product-lightbox" data-state={closing ? "closing" : "open"}>
          <button
            type="button"
            className="st-order-product-lightbox__backdrop"
            aria-label="Close image viewer"
            onClick={requestClose}
          />
          <section
            ref={dialogRef}
            className="st-order-product-lightbox__dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Image preview: ${title}`}
          >
            <div className="st-order-product-lightbox__header">
              <strong>{title}</strong>
              <button
                ref={closeRef}
                type="button"
                aria-label="Close image viewer"
                onClick={requestClose}
              >
                <X aria-hidden="true" />
              </button>
            </div>
            <div className="st-order-product-lightbox__canvas" ref={canvasRef}>
              {imageFailed ? (
                <p>Unable to load this image.</p>
              ) : (
                // Existing admin image URLs may not fit Next Image remotePatterns.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={imageUrl} alt={imageAlt} onError={() => setImageFailed(true)} />
              )}
            </div>
          </section>
        </div>,
        document.body,
      )
    : null;
}
