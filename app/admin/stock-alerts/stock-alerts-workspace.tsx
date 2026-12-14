"use client";

import { useMemo, useState, useTransition } from "react";
import AdminImagePreviewModal from "@/components/admin/admin-image-preview-modal";
import Link from "next/link";
import ProductActionNotice from "@/components/admin/products/product-action-notice";
import { useRouter } from "next/navigation";
import {
  BellRing, Check, CheckCircle2, Clock3, ImageOff,
  Mail, PackageSearch, RefreshCcw, Search, Trash2, X, XCircle,
} from "lucide-react";
import {
  cancelStockAlert,
  deleteStockAlert,
  markStockAlertNotified,
  reopenStockAlert,
} from "./actions";

export type StockAlertEntry = {
  id: string;
  email: string;
  status: "pending" | "notified" | "cancelled";
  requestedAt: string;
  requestedAtText: string;
  notifiedAt: string | null;
  notifiedAtText: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
  productName: string;
  productHref: string | null;
  productStatus: string | null;
  configuration: string | null;
  sku: string | null;
  availability: string | null;
  stockQuantity: number | null;
  imageUrl: string | null;
  imageAlt: string;
  readyToContact: boolean;
};

type Filter = "all" | StockAlertEntry["status"];
type ActionName = "notified" | "cancelled" | "reopened" | "deleted";

type Props = {
  alerts: StockAlertEntry[];
  errorMessage: string | null;
};

const labels: Record<Filter, string> = {
  all: "All", pending: "Pending", notified: "Notified", cancelled: "Cancelled",
};
const filterOptions: Filter[] = ["all", "pending", "notified", "cancelled"];

function availabilityLabel(status: string | null, quantity: number | null) {
  if (quantity === null) return "Product-wide request";
  if (status === "coming_soon") return "Coming soon";
  if (status === "ask_for_price") return "Ask for price";
  if (status === "out_of_stock" || quantity <= 0) return "Out of stock";
  if (status === "low_stock") return "Low stock";
  if (status === "in_stock") return "In stock";
  return "Availability unknown";
}

function statusIcon(status: StockAlertEntry["status"]) {
  if (status === "pending") return <Clock3 aria-hidden="true" />;
  if (status === "notified") return <CheckCircle2 aria-hidden="true" />;
  return <XCircle aria-hidden="true" />;
}

export default function StockAlertsWorkspace({ alerts, errorMessage }: Props) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [photo, setPhoto] = useState<StockAlertEntry | null>(null);
  const [broken, setBroken] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  const counts = useMemo(() => {
    const pending = alerts.filter((alert) => alert.status === "pending").length;
    const notified = alerts.filter((alert) => alert.status === "notified").length;
    const cancelled = alerts.filter((alert) => alert.status === "cancelled").length;
    return { all: alerts.length, pending, notified, cancelled };
  }, [alerts]);

  const filtered = useMemo(() => {
    const words = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return alerts.filter((alert) => {
      if (filter !== "all" && alert.status !== filter) return false;
      if (!words.length) return true;
      const content = [alert.productName, alert.configuration, alert.sku,
        alert.email, alert.status, alert.availability,
        availabilityLabel(alert.availability, alert.stockQuantity)]
        .filter(Boolean).join(" ").toLocaleLowerCase();
      return words.every((word) => content.includes(word));
    });
  }, [alerts, filter, search]);



  function performAction(alert: StockAlertEntry, action: ActionName) {
    if (isPending || busyId) return;
    if (action === "deleted" && !window.confirm(
      `Permanently delete the stock notification request from ${alert.email}? This cannot be undone.`
    )) return;
    setNotice(null);
    setBusyId(alert.id);
    const formData = new FormData();
    formData.set("alertId", alert.id);
    startTransition(async () => {
      try {
        if (action === "notified") await markStockAlertNotified(formData);
        else if (action === "cancelled") await cancelStockAlert(formData);
        else if (action === "reopened") await reopenStockAlert(formData);
        else await deleteStockAlert(formData);
        setNotice({kind: "success", text: {
          notified: "Request marked as notified.",
          cancelled: "Restock request cancelled.",
          reopened: "Restock request reopened.",
          deleted: "Restock request deleted.",
        }[action]});
        router.refresh();
      } catch (error) {
        setNotice({ kind: "error", text: error instanceof Error
          ? error.message : "The stock alert could not be updated." });
      } finally {
        setBusyId(null);
      }
    });
  }

  const stats = [
    { label: "Total requests", value: counts.all, note: "Restock notification requests" },
    { label: "Pending", value: counts.pending, note: "Waiting for availability" },
    { label: "Notified", value: counts.notified, note: "Recorded as contacted" },
    { label: "Cancelled", value: counts.cancelled, note: "Requests no longer active" },
  ];
  function clear() { setSearch(""); setFilter("all"); }

  return (
    <div id="st-admin-stock-alerts-v2" className="st-stock-v2">
      <div className="st-stock-v2__inner">
        {notice && <ProductActionNotice
          key={`stock-v73-${notice.kind}-${notice.text}`}
          variant={notice.kind}
          title={notice.kind === "success" ? "Stock alert updated" : "Stock alert update failed"}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />}
        {errorMessage && <ProductActionNotice
          key="stock-v73-data-error"
          variant="error"
          title="Stock alerts unavailable"
          message={`Stock alerts could not be loaded: ${errorMessage}`}
        />}
        <section className="st-stock-v2__stats" aria-label="Stock notification overview">
          {stats.map((stat) => <div className="st-stock-v2__stat" key={stat.label}>
            <span>{stat.label}</span><strong>{errorMessage ? "—" : stat.value.toLocaleString("en-US")}</strong>
            <small>{stat.note}</small>
          </div>)}
        </section>
        <section className="st-stock-v2__directory" aria-label="Customer restock requests">
          <div className="st-stock-v2__tools">
            <div className="st-stock-v2__search">
              <Search aria-hidden="true" />
              <input type="search" aria-label="Search stock requests"
                placeholder="Search products, configurations, SKU or customer email"
                value={search} onChange={(event) => setSearch(event.target.value)} />
              {search && <button type="button" aria-label="Clear search" onClick={() => setSearch("")}> <X aria-hidden="true" /> </button>}
            </div>
            <div className="st-stock-v2__filters" role="group" aria-label="Notification status">
              {filterOptions.map((value) => <button type="button" key={value}
                className={filter === value ? "is-active" : undefined}
                aria-pressed={filter === value} onClick={() => setFilter(value)}>
                <span>{labels[value]}</span><small>{counts[value]}</small>
              </button>)}
            </div>
          </div>
          <div className="st-stock-v2__directory-head">
            <div><strong>Restock requests</strong><span>Customers waiting for product availability notifications</span></div>
            <span className="st-stock-v2__result-count" aria-live="polite">
              <strong>{filtered.length}</strong><span>{filtered.length === 1 ? "request" : "requests"}</span>
            </span>
          </div>
          <div className="st-stock-v2__columns" aria-hidden="true">
            <span>Product & configuration</span><span>Customer</span><span>Requested</span>
            <span>Availability</span><span>Status</span><span>Actions</span>
          </div>
          {errorMessage ? <div className="st-stock-v2__empty" aria-live="polite">
            <PackageSearch aria-hidden="true" /><h3>Requests unavailable</h3>
            <p>Refresh the page to try again.</p>
          </div> : !filtered.length ? <div className="st-stock-v2__empty" aria-live="polite">
            <BellRing aria-hidden="true" />
            <h3>{alerts.length ? "No matching requests" : "No stock requests yet"}</h3>
            <p>{alerts.length ? "Try another search term or reset your filters." :
              "Customer requests to be notified when products return will appear here."}</p>
            {(search || filter !== "all") && <button type="button" onClick={clear}>Clear filters</button>}
          </div> : <div className="st-stock-v2__rows">
            {filtered.map((alert) => <article className="st-stock-v2__row" key={alert.id}>
              <div className="st-stock-v2__product" data-label="Product">
                {alert.imageUrl && !broken.includes(alert.id) ?
                  <button type="button" className="st-stock-v2__photo"
                    aria-label={`View ${alert.productName} photograph`} onClick={() => setPhoto(alert)}>
                    <img src={alert.imageUrl} alt={alert.imageAlt}
                      onError={() => setBroken((previous) => previous.includes(alert.id) ? previous : [...previous, alert.id])} />
                  </button> :
                  <span className="st-stock-v2__photo is-missing" title="Product photograph unavailable"><ImageOff aria-hidden="true" /></span>}
                <div className="st-stock-v2__product-info">
                  {alert.productHref ? <Link href={alert.productHref} title={alert.productName}>
                    {alert.productName}
                  </Link> : <strong>{alert.productName}</strong>}
                  <small>{alert.configuration ? `Configuration: ${alert.configuration}` : "Any configuration"}</small>
                  {alert.sku && <small>SKU {alert.sku}</small>}
                </div>
              </div>
              <div className="st-stock-v2__customer" data-label="Customer">
                <a href={`mailto:${alert.email}`} title={`Email ${alert.email}`}>{alert.email}</a>
                {alert.lastError && <small className="is-error" title={alert.lastError}>Last email attempt failed</small>}
              </div>
              <div className="st-stock-v2__date" data-label="Requested">{alert.requestedAtText}</div>
              <div className="st-stock-v2__availability" data-label="Availability">
                <strong className={alert.readyToContact ? "is-ready" : undefined}>
                  {availabilityLabel(alert.availability, alert.stockQuantity)}
                </strong>
                {alert.stockQuantity !== null && <small>{alert.stockQuantity} in stock</small>}
              </div>
              <div className="st-stock-v2__status" data-label="Status">
                <span className={`st-stock-v2__pill is-${alert.status}`}>
                  {statusIcon(alert.status)}{labels[alert.status]}
                </span>
                {alert.notifiedAt && <small title="Beirut local time">{alert.notifiedAtText}</small>}
              </div>
              <div className="st-stock-v2__actions" data-label="Actions">
                {alert.status === "pending" ? <>
                  <a href={`mailto:${alert.email}`} className="st-stock-v2__action" title="Open email to contact customer">
                    <Mail aria-hidden="true"/><span>Email</span>
                  </a>
                  <button type="button" className="st-stock-v2__action is-primary"
                    title="Record that this customer has already been contacted. Does not send an email."
                    disabled={isPending || !!busyId}
                    onClick={() => performAction(alert, "notified")}>
                    <Check aria-hidden="true"/><span>Mark notified</span>
                  </button>
                  <button type="button" className="st-stock-v2__action"
                    disabled={isPending || !!busyId}
                    onClick={() => performAction(alert, "cancelled")}>Cancel</button>
                </> : <button type="button" className="st-stock-v2__action"
                  disabled={isPending || !!busyId}
                  onClick={() => performAction(alert, "reopened")}>
                  <RefreshCcw aria-hidden="true"/><span>Reopen</span>
                </button>}
                <button type="button" className="st-stock-v2__action is-delete"
                  aria-label={`Delete restock request for ${alert.email}`}
                  title="Permanently delete restock request"
                  disabled={isPending || !!busyId}
                  onClick={() => performAction(alert, "deleted")}>
                  <Trash2 aria-hidden="true" />
                </button>
              </div>
            </article>)}
          </div>}
        </section>
      </div>
      {photo?.imageUrl ? (
        <AdminImagePreviewModal
          imageUrl={photo.imageUrl}
          imageAlt={photo.imageAlt || photo.productName}
          title={photo.productName}
          onClose={() => setPhoto(null)}
        />
      ) : null}
    </div>
  );
}
