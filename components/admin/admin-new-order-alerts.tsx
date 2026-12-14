"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  BellRing, Check, ChevronRight, Gift, Package, ShoppingBag,
  Store, Truck, Volume2, VolumeX,
} from "lucide-react";
import "./admin-new-order-alerts.css";
import {
  ORDER_ALERT_PREFERENCES_EVENT,
  getOrderAlertAudioContext,
  matchesOrderAlertStorageKey,
  notifyOrderAlertPreferences,
  playGentleChime,
  readOrderAlertPreferences,
} from "./admin-order-alert-preferences";

type OrderAlert = {
  id: string;
  orderNumber: string;
  customerName: string;
  total: number;
  fulfillment: "pickup" | "delivery";
  createdAt: string;
  status: string;
  paymentStatus: string;
  giftWrapping: boolean;
  products: { name: string; configuration: string; quantity: number; imageUrl: string | null }[];
};
type ResponseBody =
  | { success: true; viewerId: string; orders: OrderAlert[] }
  | { success: false; message: string };

const prefix = "st-admin-new-orders-v56";
const pollEveryMs = 7000;
const money = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);

export default function AdminNewOrderAlerts() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [viewerId, setViewerId] = useState("");
  const [orders, setOrders] = useState<OrderAlert[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [readStateReady, setReadStateReady] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [demo, setDemo] = useState<OrderAlert | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [localPreview, setLocalPreview] = useState(false);
  const [error, setError] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const played = useRef<Set<string>>(new Set());
  const requestController = useRef<AbortController | null>(null);
  const [feedOffline, setFeedOffline] = useState(false);
  const [soundNeedsActivation, setSoundNeedsActivation] = useState(false);
  // ST ADMIN V63 REFINED ORDER ALERT MOTION AND CENTERING
  const [exitingOrder, setExitingOrder] = useState<OrderAlert | null>(null);
  const [exitingDemo, setExitingDemo] = useState(false);
  const exitTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  // ST ADMIN V58 ALL PRODUCTS + SHORT ALERT CADENCE — repeats until handled.
  const chimeIntervalMs = 2200;

  useEffect(() => {
    setMounted(true);
    setLocalPreview(["localhost", "127.0.0.1"].includes(window.location.hostname));
  }, []);

  const load = useCallback(async () => {
    // Only one order lookup may run at once. The request times out so a
    // stalled connection cannot prevent subsequent checks indefinitely.
    if (requestController.current) return;
    const controller = new AbortController();
    requestController.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12000);
    try {
      const response = await fetch("/api/admin/new-order-alerts", {
        cache: "no-store", credentials: "same-origin", signal: controller.signal,
      });
      if (!response.ok) throw new Error("Order alert feed unavailable");
      const body = (await response.json()) as ResponseBody;
      if (!body.success) throw new Error("Order alert feed unavailable");
      if (controller.signal.aborted) return;
      setViewerId(body.viewerId);
      setOrders(body.orders);
      setFeedOffline(false);
    } catch {
      // The other admin screens remain operational. But never hide an alert
      // connection failure from the administrator.
      if (!controller.signal.aborted || timedOut) setFeedOffline(true);
    } finally {
      window.clearTimeout(timeout);
      if (requestController.current === controller) requestController.current = null;
    }
  }, []);

  useEffect(() => {
    // On dashboard entry, during an open session, and whenever Safari returns
    // from a hidden tab, page cache or disconnected network.
    void load();
    const interval = window.setInterval(() => void load(), pollEveryMs);
    const refresh = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
      requestController.current?.abort();
      requestController.current = null;
    };
  }, [load]);

  useEffect(() => {
    if (!viewerId) return;
    try {
      const raw = window.localStorage.getItem(`${prefix}-read-${viewerId}`);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      setSeen(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
      setSoundEnabled(readOrderAlertPreferences(viewerId).soundEnabled);
    } catch {
      setSeen([]);
    }
    setReadStateReady(true);
  }, [viewerId]);

  // Multiple tabs of the same browser use the same read state.
  useEffect(() => {
    if (!viewerId) return;
    const listener = (event: StorageEvent) => {
      if (event.key !== `${prefix}-read-${viewerId}`) return;
      try {
        const parsed: unknown = JSON.parse(event.newValue || "[]");
        if (Array.isArray(parsed)) setSeen(parsed.filter((id): id is string => typeof id === "string"));
      } catch {
        // Corrupt browser storage should never crash Admin V2.
      }
    };
    window.addEventListener("storage", listener);
    return () => window.removeEventListener("storage", listener);
  }, [viewerId]);

  // ADMIN V93: synchronize Settings and popup sound controls.
  useEffect(() => {
    if (!viewerId) return;

    function synchronize(event: Event) {
      if (
        event instanceof StorageEvent &&
        !matchesOrderAlertStorageKey(viewerId, event.key)
      ) return;

      if (
        event instanceof CustomEvent &&
        event.detail !== viewerId
      ) return;

      setSoundEnabled(
        readOrderAlertPreferences(viewerId).soundEnabled
      );
    }

    window.addEventListener("storage", synchronize);
    window.addEventListener(
      ORDER_ALERT_PREFERENCES_EVENT, synchronize
    );

    return () => {
      window.removeEventListener("storage", synchronize);
      window.removeEventListener(
        ORDER_ALERT_PREFERENCES_EVENT, synchronize
      );
    };
  }, [viewerId]);

  const active = readStateReady
    ? orders.find((order) => !seen.includes(order.id)) ?? null
    : null;
  const displayed = demo ?? active;
  const isDemo = Boolean(demo);
  const visibleOrder = exitingOrder ?? displayed;
  const visibleIsDemo = exitingOrder ? exitingDemo : isDemo;
  const modalOpen = Boolean(visibleOrder);

  useEffect(() => {
    if (!displayed) return;
    setFailedImages({});
  }, [displayed?.id]);

  useEffect(() => {
    if (!active || demo || played.current.has(active.id)) return;
    played.current.add(active.id);
    if (
      readOrderAlertPreferences(viewerId).desktop &&
      document.visibilityState === "hidden" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      try {
        const notification = new Notification("New Stereophonie Store order", {
          body: `${active.orderNumber} · ${money(active.total)} · ${active.fulfillment === "pickup" ? "Store pickup" : "Delivery"}`,
          icon: "/brand/stereophonie-store-logo.png",
          tag: `st-new-order-${active.id}`,
        });
        notification.onclick = () => {
          window.focus();
          notification.close();
          router.push(`/admin/orders/${encodeURIComponent(active.id)}`);
        };
      } catch {
        // Desktop notifications are optional and not supported on every browser.
      }
    }
  }, [active, demo, router, viewerId]);

  // Reactivate WebAudio after an administrator's gesture when Safari has
  // blocked autoplay. Reuse the same context for repeated audible alerts.
  const unlockAudio = useCallback((audition = false) => {
    try {
      audioContextRef.current =
        getOrderAlertAudioContext();
      const context = audioContextRef.current;
      const update = () => {
        const running = context.state === "running";
        setSoundNeedsActivation(!running);
        if (audition && running) {
          playGentleChime(
            context,
            readOrderAlertPreferences(viewerId).volume
          );
        }
      };
      if (context.state === "running") update();
      else {
        setSoundNeedsActivation(true);
        void context.resume().then(update).catch(() => setSoundNeedsActivation(true));
      }
    } catch {
      setSoundNeedsActivation(true);
    }
  }, [viewerId]);

  // V57: repeat the gentle alert while a new-order popup is visible.
  // The interval is cancelled immediately after View order or Mark as read,
  // on unmount, or when the admin switches sound off. The same behavior is
  // intentionally used for the localhost historical-order preview.
  useEffect(() => {
    if (!displayed || !soundEnabled || closingRef.current || exitingOrder) return;
    // Attempt playback as soon as an unread order appears, and retry for the
    // full duration of the popup. Do not schedule sounds into a suspended
    // context: Safari would queue them and play a burst on activation.
    if (!audioContextRef.current) unlockAudio();
    let hasRung = false;

    const ring = () => {
      if (closingRef.current) return;

      const preferences =
        readOrderAlertPreferences(viewerId);

      if (
        !preferences.soundEnabled ||
        preferences.volume === 0 ||
        (hasRung && !preferences.repeat)
      ) return;
      const context = audioContextRef.current;
      if (context?.state === "running") {
        setSoundNeedsActivation(false);
        const scheduled = playGentleChime(
          context,
          preferences.volume
        );

        if (scheduled) {
          hasRung = true;
        } else {
          setSoundNeedsActivation(true);
        }
      } else {
        setSoundNeedsActivation(true);
      }
    };
    ring();
    const interval = window.setInterval(ring, chimeIntervalMs);
    return () => window.clearInterval(interval);
  }, [displayed?.id, isDemo, soundEnabled, unlockAudio, exitingOrder, viewerId]);

  // Safari may require an explicit gesture before allowing audio playback.
  // If sound was enabled on a previous visit, unlock on the next user action.
  useEffect(() => {
    if (!soundEnabled) { setSoundNeedsActivation(false); return; }
    // A stored preference is not equivalent to browser audio permission.
    if (audioContextRef.current?.state !== "running") setSoundNeedsActivation(true);
    const unlock = () => {
      if (audioContextRef.current?.state !== "running") {
        unlockAudio();
      }
    };

    // Touch activation can occur on pointer release or click.
    // Keep keyboard and mouse activation available as well.
    // Recover previously initialized audio after Safari
    // interruptions, app switching and page restoration.
    const recoverAudio = () => {
      if (document.visibilityState !== "visible") return;

      const context = audioContextRef.current;

      if (context && context.state !== "running") {
        unlockAudio();
      }
    };

    window.addEventListener("pointerup", unlock, { passive: true });
    window.addEventListener("click", unlock, { passive: true });
    window.addEventListener("keydown", unlock);

    window.addEventListener("focus", recoverAudio);
    window.addEventListener("pageshow", recoverAudio);
    document.addEventListener("visibilitychange", recoverAudio);

    return () => {
      window.removeEventListener("pointerup", unlock);
      window.removeEventListener("click", unlock);
      window.removeEventListener("keydown", unlock);

      window.removeEventListener("focus", recoverAudio);
      window.removeEventListener("pageshow", recoverAudio);
      document.removeEventListener("visibilitychange", recoverAudio);
    };
  }, [soundEnabled, unlockAudio]);

  useEffect(() => () => {
    // The shared context remains available across admin navigation.
    audioContextRef.current = null;
  }, []);

  // ST ADMIN V64 STATIONARY POPUP AND ANIMATED SCROLL ARROW
  // Freeze background interactions without changing document overflow,
  // width, position or scroll offset (those caused Safari layout jumps).
  useEffect(() => {
    if (!modalOpen) return;
    const selector = ".st-new-order-v56__overlay .st-new-order-v56__dialog";
    const isInsideDialog = (target: EventTarget | null) => {
      const dialog = document.querySelector(selector);
      return Boolean(dialog && target instanceof Node && dialog.contains(target));
    };
    const blockOutsidePointerScroll = (event: WheelEvent | TouchEvent) => {
      if (!isInsideDialog(event.target) && event.cancelable) event.preventDefault();
    };
    const blockBackgroundKeyboardScroll = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (!["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) return;
      const scroller = document.querySelector(
        ".st-new-order-v56__overlay .st-new-order-v56__products-scroll",
      );
      if (scroller && event.target instanceof Node && scroller.contains(event.target)) return;
      if (event.cancelable) event.preventDefault();
    };
    const options: AddEventListenerOptions = { capture: true, passive: false };
    document.addEventListener("wheel", blockOutsidePointerScroll, options);
    document.addEventListener("touchmove", blockOutsidePointerScroll, options);
    document.addEventListener("keydown", blockBackgroundKeyboardScroll, true);
    // Focus only the popup action, without scrolling the page to reveal it.
    window.requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener("wheel", blockOutsidePointerScroll, true);
      document.removeEventListener("touchmove", blockOutsidePointerScroll, true);
      document.removeEventListener("keydown", blockBackgroundKeyboardScroll, true);
    };
  }, [modalOpen]);

  function dismissAlert(viewOrder: boolean) {
    const target = displayed;
    if (!target || closingRef.current) return;
    closingRef.current = true;
    const wasDemo = isDemo;
    setExitingOrder(target);
    setExitingDemo(wasDemo);

    // An existing alert remains on screen for the same short amount of time
    // that it takes to animate out. No database records are changed.
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    exitTimerRef.current = window.setTimeout(() => {
      if (wasDemo) {
        setDemo(null);
      } else {
        const next = Array.from(new Set([...seen, target.id]));
        setSeen(next);
        try {
          window.localStorage.setItem(`${prefix}-read-${viewerId}`, JSON.stringify(next.slice(-500)));
        } catch {
          // Closing still works when browser storage is restricted.
        }
      }
      setExitingOrder(null);
      setExitingDemo(false);
      closingRef.current = false;
      exitTimerRef.current = null;
      if (viewOrder && target.id !== "demo-preview-only") {
        router.push(`/admin/orders/${encodeURIComponent(target.id)}`);
      }
    }, reducedMotion ? 0 : 260);
  }

  useEffect(() => () => {
    if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
  }, []);

  function toggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (viewerId) {
      try {
        window.localStorage.setItem(`${prefix}-sound-${viewerId}`, next ? "1" : "0");
        notifyOrderAlertPreferences(viewerId);
      } catch {
        // Local storage might be restricted.
      }
    }
    if (next) {
      // The click itself unlocks audio in Safari; audition only outside a modal.
      unlockAudio(!displayed);
    } else {
      setSoundNeedsActivation(false);
    }
  }

  async function preview(delivery = false) {
    setPreviewLoading(true);
    setError("");
    try {
      const response = await fetch(delivery
        ? "/api/admin/new-order-alerts?demo=delivery"
        : "/api/admin/new-order-alerts?demo=1", {
        credentials: "same-origin", cache: "no-store",
      });
      const body = (await response.json()) as ResponseBody;
      if (!response.ok || !body.success || !body.orders.length) {
        throw new Error("Demo could not be loaded.");
      }
      setDemo(body.orders[0]);
    } catch {
      setError("Unable to open the preview. Please try again.");
    } finally {
      setPreviewLoading(false);
    }
  }

  if (!mounted) return null;
  return (
    <>
      <div className="st-new-order-v56__toolbar-actions">
        {localPreview ? (
          <button type="button" onClick={() => void preview()} disabled={previewLoading}
            className="st-new-order-v56__test" title="Preview the real new-order popup using a historical order; no order or read status is changed">
            <ShoppingBag size={14} aria-hidden="true" />
            <span>{previewLoading ? "Loading…" : "Preview new order"}</span>
          </button>
        ) : null}
        {localPreview ? (
          <button type="button" onClick={() => void preview(true)} disabled={previewLoading}
            className="st-new-order-v56__test"
            title="Preview the delivery appearance using historical order details. Localhost visual test only; no order is changed.">
            <Truck size={14} aria-hidden="true" />
            <span>Preview delivery</span>
          </button>
        ) : null}
        <button type="button" onClick={toggleSound}
          className="st-new-order-v56__sound" aria-pressed={soundEnabled}
          title={soundEnabled ? "Turn order alert sound off" : "Enable order alert sound"}>
          {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          <span>{soundEnabled ? "Sound on" : "Sound off"}</span>
        </button>
      </div>
      {error && localPreview ? <span role="status" className="st-new-order-v56__error">{error}</span> : null}
      {feedOffline ? (
        <span role="status" className="st-new-order-v62__offline">Order alerts reconnecting…</span>
      ) : null}
      {visibleOrder && createPortal(
        <div className="st-new-order-v56__overlay" data-state={exitingOrder ? "closing" : "open"} role="presentation">
          <div className="st-new-order-v56__scrim" aria-hidden="true" />
          <section key={visibleOrder.id} className="st-new-order-v56__dialog" role="dialog" aria-modal="true"
            aria-labelledby="st-new-order-v56__title" aria-describedby="st-new-order-v56__description">
            <header className="st-new-order-v56__header">
              <div className="st-new-order-v56__brand-icon"><BellRing size={20} aria-hidden="true" /></div>
              <div className="st-new-order-v56__header-copy">
                <span>STEREOPHONIE STORE - ORDER ACTIVITY</span>
                <strong>New customer order</strong>
              </div>
              <span className="st-new-order-v56__live-tag">NEW</span>
            </header>
            <div className="st-new-order-v56__content">
              <h2 id="st-new-order-v56__title">You have a new order!</h2>
              <p id="st-new-order-v56__description">
                A customer has placed an order that needs your attention.
              </p>
              <div className="st-new-order-v56__record">
                <div className="st-new-order-v56__record-top">
                  <div>
                    <span className="st-new-order-v56__eyebrow">ORDER NUMBER</span>
                    <strong className="st-new-order-v56__order-number">{visibleOrder.orderNumber}</strong>
                  </div>
                  <span className={`st-new-order-v56__method ${visibleOrder.fulfillment === "pickup" ? "is-pickup" : "is-delivery"}`}>
                    {visibleOrder.fulfillment === "pickup" ? <Store size={14} /> : <Truck size={14} />}
                    {visibleOrder.fulfillment === "pickup" ? "Store pickup" : "Delivery"}
                  </span>
                </div>
                <div className="st-new-order-v56__person-row">
                  <div><span className="st-new-order-v56__eyebrow">CUSTOMER</span><strong>{visibleOrder.customerName}</strong></div>
                  <div><span className="st-new-order-v56__eyebrow">PAYMENT</span><strong>{visibleOrder.paymentStatus === "paid" ? "Paid" : visibleOrder.paymentStatus === "refunded" ? "Refunded" : "Unpaid"}</strong></div>
                </div>
                <div className="st-new-order-v56__products-section">
                  <div className="st-new-order-v56__products-heading">
                    <span className="st-new-order-v56__eyebrow">ORDERED PRODUCTS</span>
                    <span className="st-new-order-v60__heading-right">
                      <span>{visibleOrder.products.length} {visibleOrder.products.length === 1 ? "item" : "items"}</span>
                      {visibleOrder.products.length > 1 ? (
                        <span className="st-new-order-v60__scroll-hint">
                          Scroll <span aria-hidden="true" className="st-new-order-v60__scroll-hint-arrow">↓</span>
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <div className="st-new-order-v56__products-scroll" role="region"
                    aria-label={visibleOrder.products.length > 1 ? "Ordered products. Scroll down to view more products." : "Products in the new order"}
                    tabIndex={0}>
                    {visibleOrder.products.length ? visibleOrder.products.map((product, index) => (
                      <div className="st-new-order-v56__product-row" key={`${visibleOrder.id}-${index}`}>
                        <div className="st-new-order-v56__image">
                          {product.imageUrl && !failedImages[index] ? (
                            <img src={product.imageUrl} alt={product.name} loading="eager"
                              onError={() => setFailedImages((previous) => ({ ...previous, [index]: true }))} />
                          ) : <Package size={27} color="#9aa2ad" aria-hidden="true" />}
                        </div>
                        <div className="st-new-order-v56__product-info">
                          <strong>{product.name}</strong>
                          <span>{product.configuration || "Standard configuration"} · Qty {product.quantity}</span>
                        </div>
                      </div>
                    )) : (
                      <div className="st-new-order-v56__products-empty">Product details are not available.</div>
                    )}
                  </div>
                  {visibleOrder.giftWrapping ? (
                    <div className="st-new-order-v56__gift-row"><Gift size={13} aria-hidden="true" /> Gift wrapping requested</div>
                  ) : null}
                </div>
                <div className="st-new-order-v56__total-row">
                  <div><span>Order total</span><small>Placed {new Date(visibleIsDemo ? Date.now() : visibleOrder.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Beirut" })} (Beirut)</small></div>
                  <strong>{money(visibleOrder.total)}</strong>
                </div>
              </div>
              {(!soundEnabled || soundNeedsActivation) ? (
                <button type="button" className="st-new-order-v62__enable-audio"
                  onClick={() => soundEnabled ? unlockAudio(true) : toggleSound()}>
                  <Volume2 size={13} aria-hidden="true" />
                  {soundEnabled ? "Tap to allow alert sound" : "Enable notification sound"}
                </button>
              ) : null}
              <footer className="st-new-order-v56__footer">
                <button ref={closeRef} type="button" className="st-new-order-v56__read" onClick={() => dismissAlert(false)} disabled={Boolean(exitingOrder)}>
                  <Check size={16} aria-hidden="true" /> Mark as read
                </button>
                <button type="button" className="st-new-order-v56__view" onClick={() => dismissAlert(true)} disabled={Boolean(exitingOrder)}>
                  View order <ChevronRight size={17} aria-hidden="true" />
                </button>
              </footer>
            </div>
          </section>
        </div>, document.body,
      )}
    </>
  );
}
