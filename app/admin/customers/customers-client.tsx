"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Check, Search, ShieldCheck, Users, X } from "lucide-react";
import ProductActionNotice from "@/components/admin/products/product-action-notice";
import AdminAccessControl from "./admin-access-control";

export type AdminCustomer = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  createdAt: string;
  lastSignInAt: string | null;
  emailConfirmed: boolean;
  orderCount: number;
  activeOrderCount: number;
  totalOrderValue: number;
  lastOrderAt: string | null;
  addressCount: number;
  defaultAddress: string | null;
  stockNotificationsEnabled: boolean;
  isAdmin: boolean;
  adminRole: string | null;
  isCurrentUser: boolean;
};

type CustomerFilter = "all" | "ordered" | "registered" | "unconfirmed";
type Props = {
  customers: AdminCustomer[];
  dataError?: string | null;
  activityCutoff: string;
};
type Notice = { kind: "success" | "error"; text: string };

const filters: { key: CustomerFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ordered", label: "With orders" },
  { key: "registered", label: "Registered" },
  { key: "unconfirmed", label: "Unverified" },
];

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD",
  }).format(Number.isFinite(value) ? value : 0);
}

function shortDate(value: string | null) {
  if (!value) return "Never";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Unavailable";
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(parsed);
}

function displayName(customer: AdminCustomer) {
  return [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim()
    || customer.email.split("@")[0] || "Customer";
}

function initials(customer: AdminCustomer) {
  const first = customer.firstName.trim().charAt(0);
  const last = customer.lastName.trim().charAt(0);
  return (first + last).toUpperCase() || customer.email.charAt(0).toUpperCase() || "?";
}

function isRecent(customer: AdminCustomer, cutoff: string) {
  if (!customer.lastSignInAt) return false;
  const timestamp = Date.parse(customer.lastSignInAt);
  return Number.isFinite(timestamp) && timestamp >= Date.parse(cutoff);
}

export default function CustomersClient({ customers, dataError, activityCutoff }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CustomerFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [modalEntered, setModalEntered] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const [portalReady, setPortalReady] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [showLoadError, setShowLoadError] = useState(Boolean(dataError));

  useEffect(() => setPortalReady(true), []);

  // Give the entering dialog a painted first frame before transitioning in.
  // This avoids the popup appearing instantly on a cold React render.
  useEffect(() => {
    if (!selectedId || closingId) return;
    setModalEntered(false);
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => setModalEntered(true));
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [selectedId, closingId]);

  // Retain the portal during exit animation; never freeze or resize the document.
  const closeCustomer = () => {
    if (!selectedId || closingRef.current) return;
    closingRef.current = true;
    setClosingId(selectedId);
    setModalEntered(false);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    closeTimerRef.current = window.setTimeout(() => {
      setSelectedId(null);
      setClosingId(null);
      closingRef.current = false;
      closeTimerRef.current = null;
    }, reduceMotion ? 0 : 240);
  };

  useEffect(() => () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
  }, []);

  const selected = useMemo(
    () => customers.find((item) => item.id === selectedId) ?? null,
    [customers, selectedId],
  );

  const counts = useMemo(() => ({
    all: customers.length,
    ordered: customers.filter((item) => item.orderCount > 0).length,
    // Registered separates accounts with confirmed registration email.
    registered: customers.filter((item) => item.emailConfirmed).length,
    unconfirmed: customers.filter((item) => !item.emailConfirmed).length,
  }), [customers]);

  const filtered = useMemo(() => {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return customers.filter((item) => {
      if (filter === "ordered" && item.orderCount === 0) return false;
      if (filter === "registered" && !item.emailConfirmed) return false;
      if (filter === "unconfirmed" && item.emailConfirmed) return false;
      if (!words.length) return true;
      const content = [item.firstName, item.lastName, displayName(item),
        item.email, item.phone, item.defaultAddress ?? "",
        item.emailConfirmed ? "verified confirmed" : "unverified unconfirmed",
        item.isAdmin ? "administrator admin" : "customer",
      ].join(" ").toLocaleLowerCase();
      return words.every((word) => content.includes(word));
    });
  }, [customers, activityCutoff, filter, query]);

  const totalValue = useMemo(
    () => customers.reduce((sum, customer) => sum + customer.totalOrderValue, 0),
    [customers],
  );

  useEffect(() => {
    if (!selected) return;
    const prior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const modal = document.getElementById("st-customers-v2-dialog");
    const closeButton = document.getElementById("st-customers-v2-close");
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeCustomer(); return; }
      if (event.key === "Tab" && modal) {
        const focusable = Array.from(modal.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        )).filter((node) => node.getClientRects().length > 0);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
          event.preventDefault(); first.focus();
        }
      }
      if (["PageDown", "PageUp", "Home", "End", " ", "ArrowDown", "ArrowUp"].includes(event.key)
        && event.target instanceof Node && modal && !modal.contains(event.target)) event.preventDefault();
    };
    const preventBackgroundScroll = (event: WheelEvent | TouchEvent) => {
      const scrollContent = modal?.querySelector(".st-customers-v2__dialog-content");
      if ((!scrollContent || !(event.target instanceof Node) || !scrollContent.contains(event.target))
        && event.cancelable) event.preventDefault();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("wheel", preventBackgroundScroll, { passive: false, capture: true });
    document.addEventListener("touchmove", preventBackgroundScroll, { passive: false, capture: true });
    closeButton?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("wheel", preventBackgroundScroll, true);
      document.removeEventListener("touchmove", preventBackgroundScroll, true);
      prior?.focus({ preventScroll: true });
    };
  }, [selected, selectedId]);

  const stats = [
    { label: "Registered customers", value: String(customers.length), hint: "Customer accounts" },
    { label: "Customers with orders", value: String(counts.ordered), hint: "Placed at least one order" },
    { label: "Verified accounts", value: String(customers.length - counts.unconfirmed), hint: "Confirmed email addresses" },
    { label: "Order value", value: money(totalValue), hint: "Non-cancelled orders" },
  ];
  const clearFilters = () => { setQuery(""); setFilter("all"); };
  const hasActiveFilters = Boolean(query.trim()) || filter !== "all";

  const customerRows = useMemo(() => filtered.map((customer) => (
                <tr key={customer.id} tabIndex={0} aria-label={`View ${displayName(customer)} details`}
                  onClick={() => setSelectedId(customer.id)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault(); setSelectedId(customer.id);
                    }
                  }}>
                  <td data-label="Customer">
                    <div className="st-customers-v2__identity">
                      <span className="st-customers-v2__avatar" aria-hidden="true">{initials(customer)}</span>
                      <div className="st-customers-v2__identity-text">
                        <strong>{displayName(customer)}</strong>
                        <div className="st-customers-v2__identity-meta">
                          <span className={`st-customers-v2__pill ${customer.emailConfirmed ? "is-verified" : "is-unverified"}`}>
                            {customer.emailConfirmed ? "Verified" : "Unverified"}
                          </span>
                          {customer.isAdmin ? <span className="st-customers-v2__pill is-admin"><ShieldCheck aria-hidden="true" />Admin</span> : null}
                        </div>
                        <small>Joined {shortDate(customer.createdAt)}</small>
                      </div>
                    </div>
                  </td>
                  <td data-label="Contact">
                    <div className="st-customers-v2__stack">
                      <a href={`mailto:${customer.email}`} title={customer.email}
                        onClick={(event) => event.stopPropagation()}>{customer.email}</a>
                      {customer.phone ? <a href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`}
                        onClick={(event) => event.stopPropagation()}>{customer.phone}</a>
                        : <small>No phone number</small>}
                    </div>
                  </td>
                  <td data-label="Orders"><div className="st-customers-v2__stack">
                    <strong>{customer.orderCount}</strong>
                    <small>{customer.activeOrderCount > 0
                      ? `${customer.activeOrderCount} active` : "No active orders"}</small>
                  </div></td>
                  <td data-label="Total spent"><strong className="st-customers-v2__money">{money(customer.totalOrderValue)}</strong></td>
                  <td data-label="Last activity"><div className="st-customers-v2__stack">
                    <span>{shortDate(customer.lastSignInAt)}</span>
                    <small>{isRecent(customer, activityCutoff) ? "Active within 30 days" : "No recent sign-in"}</small>
                  </div></td>
                  <td data-label="Stock emails"><span className={`st-customers-v2__pill ${customer.stockNotificationsEnabled ? "is-verified" : "is-muted"}`}>
                    {customer.stockNotificationsEnabled ? "Enabled" : "Disabled"}
                  </span></td>
                  <td data-label="Actions"><button type="button" className="st-customers-v2__view"
                    onClick={(event) => { event.stopPropagation(); setSelectedId(customer.id); }}>
                    <span>View</span><ArrowUpRight aria-hidden="true" />
                  </button></td>
                </tr>
  )), [filtered, activityCutoff]);

  return (
    <main className="st-customers-v2" id="st-admin-customers-v2">
      <div className="st-customers-v2__inner">
        {notice ? <ProductActionNotice
          key={`customers-${notice.kind}-${notice.text}`}
          variant={notice.kind}
          title={notice.kind === "success" ? "Customer access updated" : "Customer access update failed"}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        /> : null}
        {dataError && showLoadError ? <ProductActionNotice
          variant="error" title="Customer information incomplete"
          message={dataError} onDismiss={() => setShowLoadError(false)}
        /> : null}

        <section className="st-customers-v2__stats" aria-label="Customer overview">
          {stats.map((stat) => (
            <article className="st-customers-v2__stat" key={stat.label}>
              <span className="st-customers-v2__stat-label">{stat.label}</span>
              <strong className="st-customers-v2__stat-number">{stat.value}</strong>
              <span className="st-customers-v2__stat-hint">{stat.hint}</span>
            </article>
          ))}
        </section>

        <section className="st-customers-v2__directory" aria-label="Customer directory">
          <div className="st-customers-v2__toolbar">
            <div className="st-customers-v2__search">
              <Search aria-hidden="true" className="st-customers-v2__search-icon" />
              <input
                type="text" value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search customers by name, email, phone or address"
                aria-label="Search customers" autoComplete="off"
              />
              {query ? <button type="button" className="st-customers-v2__search-clear"
                aria-label="Clear search" title="Clear search" onClick={() => setQuery("")}>
                <X aria-hidden="true" />
              </button> : null}
            </div>
            <div className="st-customers-v2__filter" role="group" aria-label="Filter customers">
              {filters.map(({ key, label }) => <button
                type="button" key={key} onClick={() => setFilter(key)}
                className={filter === key ? "is-active" : ""}
                aria-pressed={filter === key}
                title={key === "registered" ? "Email-verified registered customers" : undefined}
              ><span>{label}</span><small>{counts[key]}</small></button>)}
            </div>
          </div>
          <div className="st-customers-v2__directory-heading">
            <div><h2>Customer directory</h2><p>Registered accounts and purchase activity</p></div>
            <div className="st-customers-v2__result-count"><strong>{filtered.length}</strong>
              <span>{filtered.length === 1 ? "customer" : "customers"}</span></div>
          </div>
          <div className="st-customers-v2__table-wrap">
            <table className="st-customers-v2__table">
              <thead><tr>
                <th scope="col">Customer</th>
                <th scope="col">Contact</th>
                <th scope="col">Orders</th>
                <th scope="col">Total spent</th>
                <th scope="col">Last activity</th>
                <th scope="col">Stock emails</th>
                <th scope="col">Actions</th>
              </tr></thead>
              {filtered.length ? <tbody>{customerRows}</tbody> : null}
            </table>
            {!filtered.length ? <div className="st-customers-v2__empty">
              <Users aria-hidden="true" />
              <strong>{dataError && !customers.length ? "Customer data unavailable"
                : !customers.length ? "No registered customers"
                : "No matching customers"}</strong>
              <p>{dataError && !customers.length ? "The customer directory could not be loaded."
                : !customers.length ? "Customer accounts will appear here when customers register."
                : "Try another search or reset your filters."}</p>
              {hasActiveFilters ? <button type="button" onClick={clearFilters}>Clear filters</button> : null}
            </div> : null}
          </div>
        </section>
      </div>

      {portalReady && selected ? createPortal(
        <div className="st-customers-v2__overlay" data-state={closingId ? "closing" : modalEntered ? "open" : "entering"} onMouseDown={(event) => {
          if (event.target === event.currentTarget) closeCustomer();
        }}>
          <section className="st-customers-v2__dialog" id="st-customers-v2-dialog"
            role="dialog" aria-modal="true" aria-labelledby="st-customers-v2-dialog-heading">
            <header className="st-customers-v2__dialog-header">
              <div><span className="st-customers-v2__eyebrow">CUSTOMER PROFILE</span>
                <h2 id="st-customers-v2-dialog-heading">Customer details</h2></div>
              <button type="button" id="st-customers-v2-close" aria-label="Close customer details"
                className="st-customers-v2__dialog-close" onClick={closeCustomer}>
                <X aria-hidden="true" />
              </button>
            </header>
            <div className="st-customers-v2__dialog-content">
              <div className="st-customers-v2__profile-heading">
                <span className="st-customers-v2__profile-avatar">{initials(selected)}</span>
                <div><h3>{displayName(selected)}</h3><p>{selected.email}</p>
                  <div className="st-customers-v2__identity-meta">
                    <span className={`st-customers-v2__pill ${selected.emailConfirmed ? "is-verified" : "is-unverified"}`}>
                      {selected.emailConfirmed ? <Check aria-hidden="true" /> : null}
                      {selected.emailConfirmed ? "Email verified" : "Email unverified"}
                    </span>
                    {selected.isAdmin ? <span className="st-customers-v2__pill is-admin"><ShieldCheck aria-hidden="true" />Administrator</span> : null}
                  </div>
                </div>
              </div>
              <div className="st-customers-v2__profile-stats">
                <div><small>Orders placed</small><strong>{selected.orderCount}</strong></div>
                <div><small>Active orders</small><strong>{selected.activeOrderCount}</strong></div>
                <div><small>Order value</small><strong>{money(selected.totalOrderValue)}</strong></div>
              </div>
              <section className="st-customers-v2__details-section">
                <h4>Contact information</h4>
                <dl>
                  <div><dt>Email address</dt><dd><a href={`mailto:${selected.email}`}>{selected.email}</a></dd></div>
                  <div><dt>Phone number</dt><dd>{selected.phone
                    ? <a href={`tel:${selected.phone.replace(/[^\d+]/g, "")}`}>{selected.phone}</a>
                    : "Not provided"}</dd></div>
                  <div className="is-full"><dt>Saved addresses</dt><dd>{selected.addressCount}</dd></div>
                  <div className="is-full"><dt>Default delivery address</dt><dd>{selected.defaultAddress ?? "No saved address"}</dd></div>
                </dl>
              </section>
              <section className="st-customers-v2__details-section">
                <h4>Account and activity</h4>
                <dl>
                  <div><dt>Account created</dt><dd>{shortDate(selected.createdAt)}</dd></div>
                  <div><dt>Last sign-in</dt><dd>{shortDate(selected.lastSignInAt)}</dd></div>
                  <div><dt>Last order</dt><dd>{shortDate(selected.lastOrderAt)}</dd></div>
                  <div><dt>Restock emails</dt><dd>{selected.stockNotificationsEnabled ? "Enabled" : "Disabled"}</dd></div>
                </dl>
              </section>
              <section className="st-customers-v2__details-section st-customers-v2__access-section">
                <div><h4>Administrator access</h4>
                  <p>Manage access to the administration dashboard.</p></div>
                <AdminAccessControl
                  key={selected.id}
                  userId={selected.id}
                  initialIsAdmin={selected.isAdmin}
                  adminRole={selected.adminRole}
                  isCurrentUser={selected.isCurrentUser}
                  onResult={(result) => {
                    setNotice({ kind: result.ok ? "success" : "error", text: result.message });
                  }}
                />
              </section>
            </div>
          </section>
        </div>, document.body,
      ) : null}
    </main>
  );
}
