"use client";

/* ST ADMIN COUPONS V84 — Approved Admin V2 design with existing coupon server actions.
 * Gift cards are deliberately not issuable until their ledger and checkout transactions exist.
 */
import {
  ArrowUpRight, CalendarDays, Check, CheckCircle2, Clock3, Copy, LoaderCircle,
  Gift, LockKeyhole, Pencil, Plus, Search, ShieldCheck,
  TicketPercent, Trash2, X, XCircle,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, useFormStatus } from "react-dom";
import ProductActionNotice from "@/components/admin/products/product-action-notice";
import {
  createCoupon, deleteCoupon, toggleCouponStatus, updateCoupon,
} from "./actions";

export type AdminCouponV2 = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  discount_type: "percentage" | "fixed";
  discount_value: number;
  minimum_subtotal: number;
  max_discount_amount: number | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
  first_order_only: boolean;
  max_redemptions: number | null;
  max_redemptions_per_customer: number | null;
  created_at: string;
  updated_at: string;
};

export type CouponRedemptionV2 = {
  coupon_id: string;
  discount_amount: number;
  released_at: string | null;
};

type Notice = { kind: "success" | "error"; text: string };
type Filter = "all" | "active" | "scheduled" | "expired" | "disabled";
type Tab = "coupons" | "giftcards";
type DialogMode = "create" | "view" | "edit";
type Dialog = { mode: DialogMode; id?: string };
type Props = {
  coupons: AdminCouponV2[];
  redemptions: CouponRedemptionV2[];
  flash: Notice | null;
  dataError: string | null;
};

const filters: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "scheduled", label: "Scheduled" },
  { key: "expired", label: "Expired" },
  { key: "disabled", label: "Disabled" },
];

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function dateText(value: string | null) {
  if (!value) return "No expiration";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return date.toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

function toDateTimeLocal(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function couponState(coupon: AdminCouponV2, now: number): Exclude<Filter, "all"> {
  if (!coupon.is_active) return "disabled";
  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) return "scheduled";
  if (coupon.ends_at && new Date(coupon.ends_at).getTime() <= now) return "expired";
  return "active";
}

function discountText(coupon: AdminCouponV2) {
  return coupon.discount_type === "percentage"
    ? `${Number(coupon.discount_value)}% off`
    : `${money(Number(coupon.discount_value))} off`;
}

function BusySubmit({ children, icon: Icon, appearance = "primary" }: {
  children: ReactNode;
  icon?: typeof Check;
  appearance?: "primary" | "danger" | "secondary";
}) {
  const { pending } = useFormStatus();
  // Native form submission retains authoritative server validation and redirect.
  return (
    <button className={`st-coupons-v2__button ${appearance === "primary" ? "is-primary" : appearance === "danger" ? "is-danger" : ""}`}
      type="submit" disabled={pending} aria-busy={pending}>
      {pending ? <LoaderCircle aria-hidden="true" className="st-coupons-v2__spin" />
        : Icon ? <Icon aria-hidden="true" /> : null}
      <span>{pending ? "Processing…" : children}</span>
    </button>
  );
}

/* V85.1 — Single-layer native datetime editor. */
/* V88.1: Native browser confirmation. */
function CouponDeleteButton({ used }: { used: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      className="st-coupons-v2__delete"
      data-destructive-trigger="true"
      disabled={used || pending}
      aria-busy={pending}
    >
      {pending
        ? <LoaderCircle aria-hidden="true" className="st-coupons-v2__spin" />
        : <Trash2 aria-hidden="true" />}
      {pending ? "Deleting…" : "Delete coupon"}
    </button>
  );
}

function CouponDateTimeField({
  id,
  name,
  label,
  placeholder,
  value,
  onChange,
}: {
  id: string;
  name: "starts_at" | "ends_at";
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  function displayValue() {
    if (!value) return placeholder;

    const [date, time] = value.split("T");
    const [year, month, day] = date.split("-");

    if (!year || !month || !day || !time) return value;

    return `${day}/${month}/${year}, ${time.slice(0, 5)}`;
  }

  return (
    <label className="st-coupons-v2__field" htmlFor={id}>
      <span>{label}</span>

      <span
        className="st-coupons-v2__datetime-wrap"
        data-empty={value ? "false" : "true"}
      >
        <input
          id={id}
          className="is-datetime"
          name={name}
          type="datetime-local"
          aria-label={`Optional ${label.toLowerCase()} and time`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />

        <span
          className="st-coupons-v2__datetime-display"
          aria-hidden="true"
        >
          <span className="st-coupons-v2__datetime-text">
            {displayValue()}
          </span>
          <CalendarDays aria-hidden="true" />
        </span>
      </span>
    </label>
  );
}

/* V86: Explicit unlimited or positive integer redemption limit. */
function CouponRedemptionLimitField({
  id,
  name,
  label,
  initialValue,
}: {
  id: string;
  name: "max_redemptions" | "max_redemptions_per_customer";
  label: string;
  initialValue: number | null;
}) {
  const [mode, setMode] = useState<"unlimited" | "limited">(
    initialValue !== null ? "limited" : "unlimited",
  );

  const [limit, setLimit] = useState(
    initialValue !== null ? String(initialValue) : "",
  );

  return (
    <div className="st-coupons-v2__field st-coupons-v2__limit-field">
      <span id={`${id}-label`}>{label}</span>

      <select
        id={`${id}-mode`}
        aria-labelledby={`${id}-label`}
        value={mode}
        onChange={(event) =>
          setMode(event.target.value as "unlimited" | "limited")
        }
      >
        <option value="unlimited">Unlimited</option>
        <option value="limited">Set limit</option>
      </select>

      {mode === "limited" ? (
        <div className="st-coupons-v2__limit-value">
          <input
            id={`${id}-value`}
            name={name}
            type="number"
            min="1"
            step="1"
            required
            inputMode="numeric"
            aria-label={`Enter ${label.toLowerCase()}`}
            placeholder="Enter limit"
            value={limit}
            onChange={(event) => setLimit(event.target.value)}
          />
        </div>
      ) : null}
    </div>
  );
}

function CouponForm({ coupon, mode, close }: {
  coupon: AdminCouponV2 | null;
  mode: "create" | "edit";
  close: () => void;
}) {
  const [discountType, setDiscountType] = useState<"percentage" | "fixed">(
    coupon?.discount_type ?? "percentage",
  );
  const [startAt, setStartAt] = useState(toDateTimeLocal(coupon?.starts_at ?? null));
  const [endAt, setEndAt] = useState(toDateTimeLocal(coupon?.ends_at ?? null));
  const idPrefix = `st-coupon-${mode}-${coupon?.id ?? "new"}`;
  return (
    <form className="st-coupons-v2__form" action={mode === "create" ? createCoupon : updateCoupon}>
      {coupon ? <input type="hidden" name="coupon_id" value={coupon.id} /> : null}
      <p className="st-coupons-v2__form-intro">
        {mode === "create"
          ? "Set the offer and eligibility rules. All discounts are verified when an order is placed."
          : "Adjust your campaign. Existing order history will remain recorded."}
      </p>
      <div className="st-coupons-v2__form-grid">
        <label className="st-coupons-v2__field">
          <span>Internal name <em>*</em></span>
          <input name="name" type="text" required maxLength={120} defaultValue={coupon?.name ?? ""}
            autoComplete="off" placeholder="e.g. Winter promotion" />
        </label>
        <label className="st-coupons-v2__field">
          <span>Coupon code <em>*</em></span>
          <input name="code" type="text" required minLength={3} maxLength={40}
            pattern="[A-Za-z0-9][A-Za-z0-9_-]{2,39}"
            defaultValue={coupon?.code ?? ""} autoComplete="off"
            onInput={(event) => { event.currentTarget.value = event.currentTarget.value.toUpperCase(); }}
            placeholder="e.g. WINTER20" className="is-code" />
        </label>
        <label className="st-coupons-v2__field is-full">
          <span>Description</span>
          <textarea name="description" rows={2} maxLength={1000}
            defaultValue={coupon?.description ?? ""}
            placeholder="Optional internal campaign description" />
        </label>
      </div>

      <h3 className="st-coupons-v2__form-section-title">Discount</h3>
      <div className="st-coupons-v2__form-grid">
        <label className="st-coupons-v2__field">
          <span>Discount type <em>*</em></span>
          <select name="discount_type" value={discountType}
            onChange={(event) => setDiscountType(event.target.value as "percentage" | "fixed") }>
            <option value="percentage">Percentage off</option>
            <option value="fixed">Fixed amount off</option>
          </select>
        </label>
        <label className="st-coupons-v2__field">
          <span>{discountType === "percentage" ? "Percentage (%)" : "Amount (USD)"} <em>*</em></span>
          <input name="discount_value" type="number" required min="0.01" step="0.01"
            max={discountType === "percentage" ? "100" : undefined}
            defaultValue={coupon?.discount_value ?? ""} placeholder="20" />
        </label>
        <label className="st-coupons-v2__field">
          <span>Minimum order subtotal (USD)</span>
          <input name="minimum_subtotal" type="number" min="0" step="0.01"
            defaultValue={coupon?.minimum_subtotal ?? 0} />
        </label>
        <label className="st-coupons-v2__field">
          <span>Maximum discount (USD)</span>
          <input name="max_discount_amount" type="number" min="0.01" step="0.01"
            defaultValue={coupon?.max_discount_amount ?? ""}
            disabled={discountType === "fixed"}
            placeholder={discountType === "fixed" ? "Not applicable" : "No limit"} />
        </label>
      </div>

      <h3 className="st-coupons-v2__form-section-title">Schedule & usage limits</h3>
      <div className="st-coupons-v2__form-grid">
        <CouponDateTimeField
          id={`${idPrefix}-starts-at`}
          name="starts_at"
          label="Start date"
          placeholder="Select start date and time"
          value={startAt}
          onChange={setStartAt}
        />

        <CouponDateTimeField
          id={`${idPrefix}-ends-at`}
          name="ends_at"
          label="Expiration date"
          placeholder="Select expiration date and time"
          value={endAt}
          onChange={setEndAt}
        />

        <CouponRedemptionLimitField
          id={`${idPrefix}-total-limit`}
          name="max_redemptions"
          label="Total redemption limit"
          initialValue={coupon?.max_redemptions ?? null}
        />

        <CouponRedemptionLimitField
          id={`${idPrefix}-customer-limit`}
          name="max_redemptions_per_customer"
          label="Redemptions per customer"
          initialValue={coupon?.max_redemptions_per_customer ?? null}
        />
      </div>

      <div className="st-coupons-v2__toggles">
        <label className="st-coupons-v2__toggle">
          <input name="first_order_only" type="checkbox" defaultChecked={coupon?.first_order_only ?? false} />
          <span className="st-coupons-v2__switch" aria-hidden="true"><span /></span>
          <span className="st-coupons-v2__toggle-copy"><strong>First order only</strong><small>Restrict to customers without a previous non-cancelled order</small></span>
        </label>
        <label className="st-coupons-v2__toggle">
          <input name="is_active" type="checkbox" defaultChecked={coupon?.is_active ?? true} />
          <span className="st-coupons-v2__switch" aria-hidden="true"><span /></span>
          <span className="st-coupons-v2__toggle-copy"><strong>Enable coupon</strong><small>Schedule and usage limits still apply when enabled</small></span>
        </label>
      </div>
      <div className="st-coupons-v2__form-footer">
        <button type="button" className="st-coupons-v2__button" onClick={close}>Cancel</button>
        <BusySubmit icon={Check}>{mode === "create" ? "Create coupon" : "Save changes"}</BusySubmit>
      </div>
    </form>
  );
}

export default function CouponsV2Workspace({ coupons, redemptions, flash, dataError }: Props) {
  const [tab, setTab] = useState<Tab>("coupons");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [portalReady, setPortalReady] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(flash);
  const [now] = useState(() => Date.now());
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);

  useEffect(() => { setPortalReady(true); }, []);
  useEffect(() => { setNotice(flash); }, [flash]);

  const usage = useMemo(() => {
    const byId: Record<string, { count: number; savings: number }> = {};
    for (const redemption of redemptions) {
      if (redemption.released_at) continue;
      const row = byId[redemption.coupon_id] ?? { count: 0, savings: 0 };
      row.count += 1;
      row.savings += Number(redemption.discount_amount) || 0;
      byId[redemption.coupon_id] = row;
    }
    return byId;
  }, [redemptions]);

  const counts = useMemo(() => {
    const value: Record<Filter, number> = { all: coupons.length, active: 0, scheduled: 0, expired: 0, disabled: 0 };
    for (const coupon of coupons) value[couponState(coupon, now)] += 1;
    return value;
  }, [coupons, now]);

  const totalRedemptions = Object.values(usage).reduce((sum, row) => sum + row.count, 0);
  const totalSavings = Object.values(usage).reduce((sum, row) => sum + row.savings, 0);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return coupons.filter((coupon) => {
      if (filter !== "all" && couponState(coupon, now) !== filter) return false;
      return !q || [coupon.code, coupon.name, coupon.description ?? "", discountText(coupon)]
        .some((part) => part.toLowerCase().includes(q));
    });
  }, [coupons, filter, search, now]);

  const selected = dialog?.id ? coupons.find((coupon) => coupon.id === dialog.id) ?? null : null;

  function openDialog(next: Dialog) {
    if (closingRef.current) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEntered(false);
    setClosing(false);
    setDialog(next);
  }

  function closeDialog() {
    if (!dialog || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setEntered(false);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    closeTimerRef.current = window.setTimeout(() => {
      setDialog(null);
      setClosing(false);
      closingRef.current = false;
      closeTimerRef.current = null;
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus({ preventScroll: true });
    }, reducedMotion ? 0 : 280);
  }

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
  }, []);

  useEffect(() => {
    if (!dialog || closing) return;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => setEntered(true));
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [dialog, closing]);

  useEffect(() => {
    if (!dialog) return;
    const container = dialogRef.current;
    const focusTimer = window.requestAnimationFrame(() => {
      container?.querySelector<HTMLButtonElement>(".st-coupons-v2__dialog-close")?.focus({ preventScroll: true });
    });
    function handleKeydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeDialog();
        return;
      }
      if (event.key !== "Tab") return;
      const modal = dialogRef.current;
      if (!modal) return;
      const focusable = Array.from(modal.querySelectorAll<HTMLElement>(
        'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])',
      )).filter((el) => el.getClientRects().length > 0);
      if (!focusable.length) { event.preventDefault(); return; }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        event.preventDefault(); last.focus({ preventScroll: true });
      } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        event.preventDefault(); first.focus({ preventScroll: true });
      }
    }
    // Avoid scrollbar-width jumps: the document remains untouched while the
    // portal is open, matching the approved Customers modal architecture.
    function preventBackgroundScroll(event: WheelEvent | TouchEvent) {
      const content = dialogRef.current?.querySelector(".st-coupons-v2__dialog-content");
      if (!(content && event.target instanceof Node && content.contains(event.target)) && event.cancelable) {
        event.preventDefault();
      }
    }
    window.addEventListener("keydown", handleKeydown);
    document.addEventListener("wheel", preventBackgroundScroll, { passive: false, capture: true });
    document.addEventListener("touchmove", preventBackgroundScroll, { passive: false, capture: true });
    return () => {
      window.cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", handleKeydown);
      document.removeEventListener("wheel", preventBackgroundScroll, true);
      document.removeEventListener("touchmove", preventBackgroundScroll, true);
    };
  // Dialog identity is intentionally stable while open.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog?.mode, dialog?.id]);

  function clearFilters() { setSearch(""); setFilter("all"); }
  const tabs = [
    { value: "coupons" as const, label: "Coupons", icon: TicketPercent },
    { value: "giftcards" as const, label: "Gift cards", icon: Gift },
  ];
  const isCouponTab = tab === "coupons";

  return (
    <div id="st-admin-coupons-v2" className="st-coupons-v2">
      <div className="st-coupons-v2__inner">
        {notice && <ProductActionNotice key={`${notice.kind}-${notice.text}`}
          variant={notice.kind}
          title={notice.kind === "success" ? "Coupon updated" : "Coupon update failed"}
          message={notice.text} onDismiss={() => setNotice(null)} />}
        {dataError && <ProductActionNotice key="coupons-v84-load-error"
          variant="error" title="Coupons unavailable" message={dataError} />}

        <section className="st-coupons-v2__stats" aria-label="Coupon performance overview">
          {[
            { label: "Active coupons", value: counts.active.toLocaleString("en-US"), hint: "Available to customers" },
            { label: "Scheduled", value: counts.scheduled.toLocaleString("en-US"), hint: "Upcoming promotions" },
            { label: "Redemptions", value: totalRedemptions.toLocaleString("en-US"), hint: "Active coupon uses" },
            { label: "Discounts granted", value: money(totalSavings), hint: "Across active redemptions" },
          ].map(({ label, value, hint }) => (
            <div className="st-coupons-v2__stat" key={label}>
              <div className="st-coupons-v2__stat-top"><span>{label}</span></div>
              <strong>{dataError ? "—" : value}</strong><small>{hint}</small>
            </div>
          ))}
        </section>

        <div className="st-coupons-v2__toolbar">
        <div className="st-coupons-v2__navigation" role="tablist" aria-label="Discount management">
          {tabs.map(({ value, label, icon: Icon }) => (
            <button type="button" role="tab" key={value}
              aria-selected={tab === value} className={tab === value ? "is-active" : ""}
              onClick={() => { setTab(value); clearFilters(); }}>
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </div>

        {isCouponTab ? (
          <div className="st-coupons-v2__page-actions">
            <button type="button" className="st-coupons-v2__create"
              onClick={() => openDialog({ mode: "create" })}>
              <Plus aria-hidden="true" /><span>Create coupon</span>
            </button>
          </div>
        ) : null}
        </div>

        {isCouponTab ? (
          <section className="st-coupons-v2__directory" aria-label="Coupon directory">
            <div className="st-coupons-v2__tools">
              <div className="st-coupons-v2__search">
                <Search aria-hidden="true" />
                <input type="search" value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search coupon codes, names or descriptions"
                  aria-label="Search coupons" autoComplete="off" />
                {search ? <button type="button" aria-label="Clear search"
                  onClick={() => setSearch("")}><X aria-hidden="true" /></button> : null}
              </div>
              <div className="st-coupons-v2__filters" role="group" aria-label="Filter coupons">
                {filters.map(({ key, label }) => (
                  <button type="button" key={key} aria-pressed={filter === key}
                    onClick={() => setFilter(key)} className={filter === key ? "is-active" : ""}>
                    <span>{label}</span><small>{counts[key]}</small>
                  </button>
                ))}
              </div>
            </div>
            <div className="st-coupons-v2__directory-head">
              <div className="st-coupons-v2__directory-heading">
                <strong>Coupon directory</strong>
                <span>Promotions, eligibility rules and usage tracking</span>
              </div>
              <div className="st-coupons-v2__head-actions">
                <div className="st-coupons-v2__result-count" aria-live="polite">
                  <strong>{visible.length}</strong><span>{visible.length === 1 ? "coupon" : "coupons"}</span>
                </div>
              </div>
            </div>
            <div className="st-coupons-v2__columns" aria-hidden="true">
              <span className="st-coupons-v2__coupon-column-title">Coupon</span><span>Discount</span><span>Uses</span><span>Validity</span>
              <span>Status</span><span>Actions</span>
            </div>
            {dataError && coupons.length === 0 ? (
              <div className="st-coupons-v2__empty" aria-live="polite">
                <XCircle aria-hidden="true" />
                <h3>Coupon records unavailable</h3>
                <p>We couldn’t retrieve the coupon directory. Refresh the page to try again.</p>
              </div>
            ) : visible.length === 0 ? (
              <div className="st-coupons-v2__empty" aria-live="polite">
                <TicketPercent aria-hidden="true" />
                <h3>{coupons.length === 0 ? "No coupons yet" : "No matching coupons"}</h3>
                <p>{coupons.length === 0
                  ? "Create a coupon to start your first promotion."
                  : "Try a different keyword or status filter."}</p>
                {coupons.length > 0 ? (
                  <button type="button" className="st-coupons-v2__button" onClick={clearFilters}>
                    <X aria-hidden="true" /><span>Clear filters</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="st-coupons-v2__rows">
                {visible.map((coupon) => {
                  const state = couponState(coupon, now);
                  const used = usage[coupon.id]?.count ?? 0;
                  return (
                    <article
                      className="st-coupons-v2__row"
                      key={coupon.id}
                      tabIndex={0}
                      aria-label={`View coupon ${coupon.code}`}
                      onClick={(event) => {
                        if (
                          event.target instanceof Element &&
                          event.target.closest("button, a, input, select, textarea")
                        ) return;

                        event.currentTarget.focus({ preventScroll: true });
                        openDialog({ mode: "view", id: coupon.id });
                      }}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;

                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openDialog({ mode: "view", id: coupon.id });
                        }
                      }}
                    >
                      <div className="st-coupons-v2__identity" data-label="Coupon">
                        <span className="st-coupons-v2__code" title={coupon.code}>{coupon.code}</span>
                        <span className="st-coupons-v2__coupon-name" title={coupon.name}>{coupon.name}</span>
                        {coupon.first_order_only ? <small>First order only</small> : null}
                      </div>
                      <div className="st-coupons-v2__measure is-strong" data-label="Discount">{discountText(coupon)}</div>
                      <div className="st-coupons-v2__measure" data-label="Uses">
                        <strong>{used}</strong><small>{coupon.max_redemptions ? `of ${coupon.max_redemptions}` : "Unlimited"}</small>
                      </div>
                      <div className="st-coupons-v2__measure" data-label="Validity">
                        <strong>{coupon.ends_at ? dateText(coupon.ends_at) : "No expiration"}</strong>
                        {coupon.starts_at ? <small>From {dateText(coupon.starts_at)}</small> : <small>Effective immediately</small>}
                      </div>
                      <div className="st-coupons-v2__status-cell" data-label="Status">
                        <span className={`st-coupons-v2__pill is-${state}`}>
                          {state === "active" ? <CheckCircle2 aria-hidden="true" />
                            : state === "scheduled" ? <Clock3 aria-hidden="true" />
                              : <XCircle aria-hidden="true" />}
                          <span>{state[0].toUpperCase() + state.slice(1)}</span>
                        </span>
                      </div>
                      <div className="st-coupons-v2__actions" data-label="Actions">
                        <button type="button" className="st-coupons-v2__action"
                          onClick={(event) => {
                            event.stopPropagation();
                            openDialog({ mode: "view", id: coupon.id });
                          }}>
                          <span>View</span><ArrowUpRight aria-hidden="true" />
                        </button>
                        <button type="button" className="st-coupons-v2__action is-icon"
                          title={`Edit ${coupon.code}`} aria-label={`Edit ${coupon.code}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            openDialog({ mode: "edit", id: coupon.id });
                          }}>
                          <Pencil aria-hidden="true" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          <section className="st-coupons-v2__directory is-gift" aria-label="Gift card management">
            <div className="st-coupons-v2__directory-head">
              <div className="st-coupons-v2__directory-heading">
                <strong>Gift cards</strong>
                <span>Stored-value cards, recipients and transaction history</span>
              </div>
              <span className="st-coupons-v2__setup-pill"><LockKeyhole aria-hidden="true" /> Not configured</span>
            </div>
            <div className="st-coupons-v2__gift-empty">
              <div className="st-coupons-v2__gift-icon"><Gift aria-hidden="true" /></div>
              <h3>Gift cards are not enabled yet</h3>
              <p>Gift cards require a secure balance ledger and checkout redemption system. Issuing or redeeming cards will become available only after those systems are installed and verified.</p>
              <div className="st-coupons-v2__gift-capabilities">
                <span><ShieldCheck aria-hidden="true" /> Customer and email assignment</span>
                <span><CheckCircle2 aria-hidden="true" /> Partial balance redemption</span>
                <span><CalendarDays aria-hidden="true" /> Expiration and transaction history</span>
              </div>
            </div>
          </section>
        )}
      </div>

      {portalReady && dialog ? createPortal(
        <div className="st-coupons-v2__overlay" data-state={closing ? "closing" : entered ? "open" : "entering"}
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeDialog(); }}>
          <section className="st-coupons-v2__dialog" role="dialog" aria-modal="true"
            aria-labelledby="st-coupons-v2-dialog-title" ref={dialogRef}>
            <header className="st-coupons-v2__dialog-header">
              <div><span className="st-coupons-v2__eyebrow">COUPON MANAGEMENT</span>
                <h2 id="st-coupons-v2-dialog-title">
                  {dialog.mode === "create" ? "Create coupon"
                    : dialog.mode === "edit" ? "Edit coupon"
                      : "Coupon details"}
                </h2>
              </div>
              <button type="button" className="st-coupons-v2__dialog-close"
                aria-label="Close coupon dialog" onClick={closeDialog}><X aria-hidden="true" /></button>
            </header>
            <div className="st-coupons-v2__dialog-content">
              {dialog.mode === "create" ? (
                <CouponForm key="create-coupon" coupon={null} mode="create" close={closeDialog} />
              ) : !selected ? (
                <p className="st-coupons-v2__form-intro">This coupon is no longer available.</p>
              ) : dialog.mode === "edit" ? (
                <CouponForm key={`edit-${selected.id}`} coupon={selected} mode="edit" close={closeDialog} />
              ) : (
                <div className="st-coupons-v2__details">
                  <div className="st-coupons-v2__details-hero">
                    <div><span className="st-coupons-v2__code is-large">{selected.code}</span>
                      <h3>{selected.name}</h3>
                      <p>{selected.description || "No campaign description provided."}</p>
                    </div>
                    <span className={`st-coupons-v2__pill is-${couponState(selected, now)}`}>
                      {couponState(selected, now)}
                    </span>
                  </div>
                  <div className="st-coupons-v2__detail-metrics">
                    <div><span>Discount</span><strong>{discountText(selected)}</strong></div>
                    <div><span>Redemptions</span><strong>{usage[selected.id]?.count ?? 0}</strong></div>
                    <div><span>Discounts granted</span><strong>{money(usage[selected.id]?.savings ?? 0)}</strong></div>
                  </div>
                  <h3 className="st-coupons-v2__details-heading">Eligibility & schedule</h3>
                  <dl className="st-coupons-v2__detail-list">
                    <div><dt>Minimum subtotal</dt><dd>{money(Number(selected.minimum_subtotal))}</dd></div>
                    <div><dt>Maximum discount</dt><dd>{selected.max_discount_amount === null ? "No cap" : money(Number(selected.max_discount_amount))}</dd></div>
                    <div><dt>Start date</dt><dd>{selected.starts_at ? dateText(selected.starts_at) : "Immediately"}</dd></div>
                    <div><dt>Expiration</dt><dd>{dateText(selected.ends_at)}</dd></div>
                    <div><dt>Total uses allowed</dt><dd>{selected.max_redemptions ?? "Unlimited"}</dd></div>
                    <div><dt>Per customer</dt><dd>{selected.max_redemptions_per_customer ?? "Unlimited"}</dd></div>
                    <div><dt>First order only</dt><dd>{selected.first_order_only ? "Yes" : "No"}</dd></div>
                    <div><dt>Created</dt><dd>{dateText(selected.created_at)}</dd></div>
                  </dl>
                  <div className="st-coupons-v2__details-actions">
                    <button type="button" className="st-coupons-v2__button" onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(selected.code);
                        setNotice({ kind: "success", text: "Coupon code copied." });
                      } catch {
                        setNotice({ kind: "error", text: "Unable to copy the coupon code." });
                      }
                    }}><Copy aria-hidden="true" />Copy code</button>
                    <form action={toggleCouponStatus}>
                      <input type="hidden" name="coupon_id" value={selected.id} />
                      <input type="hidden" name="current_status" value={String(selected.is_active)} />
                      <BusySubmit appearance="secondary">
                        {selected.is_active ? "Disable coupon" : "Enable coupon"}
                      </BusySubmit>
                    </form>
                    <button type="button" className="st-coupons-v2__button is-primary"
                      onClick={() => { setDialog({ mode: "edit", id: selected.id }); setEntered(true); }}>
                      <Pencil aria-hidden="true" />Edit coupon
                    </button>
                  </div>
                  <div className="st-coupons-v2__danger-row">
                    <span>{(usage[selected.id]?.count ?? 0) > 0
                      ? "Used coupons retain history. Disable them instead of deleting."
                      : "This unused coupon may be permanently deleted."}</span>
                    <form
                      action={deleteCoupon}
                      className="st-coupons-v2__delete-form"
                      onSubmit={(event) => {
                        if ((usage[selected.id]?.count ?? 0) > 0) {
                          event.preventDefault();
                          return;
                        }

                        if (!window.confirm(
                          `Permanently delete coupon ${selected.code}? This action cannot be undone.`
                        )) {
                          event.preventDefault();
                        }
                      }}
                    >
                      <input type="hidden" name="coupon_id" value={selected.id} />
                      <CouponDeleteButton
                        used={(usage[selected.id]?.count ?? 0) > 0}
                      />
                    </form>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>, document.body,
      ) : null}
    </div>
  );
}
