"use client";

import Link from "next/link";
import ProductActionNotice from "@/components/admin/products/product-action-notice";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bell,
  CheckCircle2,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type Category =
  | "pendingOrders"
  | "draftProducts"
  | "lowStockVariants"
  | "pendingStockAlerts";

type Counts = Record<Category, number>;
type Seen = Record<Category, string[]>;

type Notification = {
  id: string;
  category: Category;
  sourceId: string;
  title: string;
  description: string;
  href: string;
  tone: "amber" | "red" | "blue" | "neutral";
};

type Props = {
  counts: Counts;
  countsError: boolean;
};

const STORAGE_KEY =
  "stereophonie-admin-seen-notifications-v1";

const SYNC_EVENT =
  "st-admin-notifications-seen-change";

const categories: {
  key: Category;
  label: string;
  short: string;
  hint: string;
}[] = [
  {
    key: "pendingOrders",
    label: "Pending orders",
    short: "Orders",
    hint: "Awaiting confirmation",
  },
  {
    key: "lowStockVariants",
    label: "Inventory warnings",
    short: "Inventory",
    hint: "Configurations requiring attention",
  },
  {
    key: "pendingStockAlerts",
    label: "Stock requests",
    short: "Stock requests",
    hint: "Customers awaiting restock",
  },
  {
    key: "draftProducts",
    label: "Draft products",
    short: "Drafts",
    hint: "Unpublished products",
  },
];

function normalizeSeen(value: unknown): Seen {
  const source = (
    value && typeof value === "object"
      ? value
      : {}
  ) as Partial<Seen>;

  return {
    pendingOrders: Array.isArray(source.pendingOrders)
      ? source.pendingOrders : [],
    draftProducts: Array.isArray(source.draftProducts)
      ? source.draftProducts : [],
    lowStockVariants: Array.isArray(source.lowStockVariants)
      ? source.lowStockVariants : [],
    pendingStockAlerts: Array.isArray(source.pendingStockAlerts)
      ? source.pendingStockAlerts : [],
  };
}

function getStoredSeen(): Seen {
  try {
    return normalizeSeen(
      JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
    );
  } catch {
    return normalizeSeen(null);
  }
}

function isSeen(item: Notification, seen: Seen) {
  return seen[item.category].includes(item.sourceId);
}

export default function NotificationsWorkspace({
  counts,
  countsError,
}: Props) {
  const router = useRouter();

  const [items, setItems] = useState<Notification[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [refreshNotice, setRefreshNotice] = useState<{
    id: number;
    variant: "success" | "error";
    title: string;
    message: string;
  } | null>(null);

  const noticeSequence = useRef(0);

  const previousNotifications = useRef<{
    keys: Set<string>;
    complete: boolean;
  } | null>(null);

  const [liveCounts, setLiveCounts] =
    useState<Counts | null>(null);

  const displayCounts = liveCounts ?? counts;
  const displayCountsError =
    liveCounts === null && countsError;
  const [seen, setSeen] = useState<Seen>(
    () => normalizeSeen(null)
  );

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [storageWarning, setStorageWarning] = useState(false);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<
    "all" | "unread" | "read"
  >("all");

  const [category, setCategory] =
    useState<Category | "all">("all");

  const [confirming, setConfirming] = useState(false);

  const [exiting, setExiting] =
    useState<Notification[] | null>(null);

  const timer = useRef<number | null>(null);

  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    setSeen(getStoredSeen());

    function sync(event: Event) {
      if (
        event instanceof StorageEvent &&
        event.key !== STORAGE_KEY &&
        event.key !== null
      ) return;

      setSeen(
        event instanceof CustomEvent
          ? normalizeSeen(event.detail)
          : getStoredSeen()
      );
    }

    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener("storage", sync);

    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener("storage", sync);

      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    };
  }, []);

  const load = useCallback(async (announce = false) => {
    request.current?.abort();

    const controller = new AbortController();
    request.current = controller;

    if (announce) {
      setRefreshNotice(null);
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        "/api/admin/notifications",
        {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        }
      );

      const data = await response.json();


      if (
        !response.ok ||
        !data.success ||
        !Array.isArray(data.notifications)
      ) {
        throw new Error(
          data.message || "Notifications could not be loaded."
        );
      }

      if (!controller.signal.aborted) {
        const freshCounts = data.operationalCounts;

        if (
          !freshCounts ||
          !categories.every(
            entry =>
              Number.isInteger(freshCounts[entry.key]) &&
              freshCounts[entry.key] >= 0
          )
        ) {
          throw new Error(
            "Operational notification counts are unavailable."
          );
        }

        const freshItems: Notification[] =
          data.notifications;

        const keys = new Set(
          freshItems.map(item =>
            JSON.stringify([item.category, item.sourceId])
          )
        );

        const operationalTotal = categories.reduce(
          (sum, entry) => sum + freshCounts[entry.key],
          0
        );

        const complete =
          operationalTotal === freshItems.length;

        const previous = previousNotifications.current;

        const newCount = previous
          ? Array.from(keys).filter(
              key => !previous.keys.has(key)
            ).length
          : 0;

        previousNotifications.current = {
          keys,
          complete,
        };

        setItems(freshItems);
        setLiveCounts(freshCounts as Counts);
        setLoaded(true);

        if (announce) {
          let message =
            "Notifications refreshed successfully.";

          if (previous?.complete && complete) {
            message = newCount === 0
              ? "Notifications refreshed successfully. No new notifications."
              : `Notifications refreshed successfully. ${newCount} new ${newCount === 1 ? "notification" : "notifications"}.`;
          } else if (previous && newCount > 0) {
            message = `Notifications refreshed successfully. ${newCount} additional ${newCount === 1 ? "notification" : "notifications"} retrieved.`;
          }

          setRefreshNotice({
            id: ++noticeSequence.current,
            variant: "success",
            title: "Activity refreshed",
            message,
          });
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        const message =
          err instanceof Error
            ? err.message
            : "Notifications could not be loaded.";

        setError(message);

        if (announce) {
          setRefreshNotice({
            id: ++noticeSequence.current,
            variant: "error",
            title: "Activity refresh failed",
            message:
              "Notifications could not be refreshed. " +
              "Please try again.",
          });
        }
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load();

    return () => {
      request.current?.abort();
    };
  }, [load]);

  const unread = items.filter(item => !isSeen(item, seen));
  const readCount = items.length - unread.length;

  const visible = useMemo(() => {
    const words = search.toLowerCase().trim()
      .split(/\s+/).filter(Boolean);

    return items.filter(item => {
      const read = isSeen(item, seen);

      if (category !== "all" && item.category !== category) {
        return false;
      }

      if (status === "read" && !read) return false;
      if (status === "unread" && read) return false;

      const name = categories.find(
        entry => entry.key === item.category
      )?.label ?? "";

      const text = [
        item.title,
        item.description,
        name,
      ].join(" ").toLowerCase();

      return words.every(word => text.includes(word));
    });
  }, [items, seen, category, status, search]);

  function markSeen(notifications: Notification[]) {
    const stored = getStoredSeen();
    const next = normalizeSeen(null);

    for (const entry of categories) {
      next[entry.key] = Array.from(new Set([
        ...seen[entry.key],
        ...stored[entry.key],
      ]));
    }

    for (const item of notifications) {
      if (!next[item.category].includes(item.sourceId)) {
        next[item.category].push(item.sourceId);
      }
    }

    setSeen(next);

    try {
      localStorage.setItem(
        STORAGE_KEY, JSON.stringify(next)
      );

      setStorageWarning(false);
    } catch {
      setStorageWarning(true);
    }

    window.dispatchEvent(
      new CustomEvent(SYNC_EVENT, { detail: next })
    );
  }

  function markAll() {
    if (loading || error || confirming || !unread.length) {
      return;
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!reduced && status === "unread") {
      setExiting([...visible]);
    }

    markSeen(unread);

    if (!reduced) {
      setConfirming(true);

      timer.current = window.setTimeout(() => {
        setExiting(null);
        setConfirming(false);
        timer.current = null;
      }, 360);
    }
  }

  function refresh() {
    if (loading || confirming) return;

    // Refresh data in place and announce its result.
    void load(true);
  }

  const rows = exiting ?? visible;



  const operationalTotal =
    categories.reduce(
      (sum, entry) => sum + displayCounts[entry.key],
      0
    );

  const incomplete =
    !loading && !error && !displayCountsError &&
    operationalTotal !== items.length;

  const filters = [
    { key: "all", label: "All", count: items.length },
    { key: "unread", label: "Unread", count: unread.length },
    { key: "read", label: "Read", count: readCount },

    ...categories.map(entry => ({
      key: entry.key,
      label: entry.short,
      count: items.filter(
        item => item.category === entry.key
      ).length,
    })),
  ] as const;

  return (
    <div id="st-admin-notifications-v2">
      <div className="nv2-inner">

        {refreshNotice && (
          <ProductActionNotice
            key={refreshNotice.id}
            variant={refreshNotice.variant}
            title={refreshNotice.title}
            message={refreshNotice.message}
            onDismiss={() =>
              setRefreshNotice(current =>
                current?.id === refreshNotice.id
                  ? null
                  : current
              )
            }
          />
        )}

        <section
          className="nv2-stats"
          aria-label="Current operational activity"
        >
          {categories.map(entry => (
            <div className="nv2-stat" key={entry.key}>
              <span>{entry.label}</span>
              <strong>
                {displayCountsError
                  ? "—"
                  : displayCounts[entry.key].toLocaleString("en-US")}
              </strong>
              <small>{entry.hint}</small>
            </div>
          ))}
        </section>

        <div className="nv2-toolbar">
          <button
              type="button"
              className="nv2-button nv2-mark"
              onClick={markAll}
              disabled={
                loading || Boolean(error) ||
                confirming || unread.length === 0
              }
              data-confirming={confirming}
            >
              <CheckCircle2 aria-hidden="true" />
              <span>
                {confirming ? "Marked as read" : "Mark all as read"}
              </span>
            </button>

          <button
            type="button"
            className="nv2-button"
            onClick={refresh}
            disabled={loading || confirming}
          >
            <RefreshCw
              className={loading ? "nv2-spinning" : undefined}
              aria-hidden="true"
            />
            <span>Refresh activity</span>
          </button>
        </div>

        {displayCountsError && (
          <div className="nv2-notice" role="alert">
            Operational counts are temporarily unavailable.
          </div>
        )}

        {storageWarning && (
          <div className="nv2-notice" role="status">
            Browser storage is unavailable. Read status may not
            persist after refreshing.
          </div>
        )}

        {incomplete && (
          <div className="nv2-notice" role="status">
            The loaded notifications and operational counts differ.
            Refresh activity to check the latest records.
          </div>
        )}

        <section
          className="nv2-directory"
          aria-label="Notification directory"
        >
          <div className="nv2-tools">
            <div className="nv2-search">
              <Search aria-hidden="true" />
              <input
                type="search"
                placeholder="Search notifications"
                aria-label="Search notifications"
                value={search}
                onChange={event => setSearch(event.target.value)}
                disabled={confirming}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                  disabled={confirming}
                >
                  <X aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              className="nv2-filters"
              role="group"
              aria-label="Notification filters"
            >
              {filters.map(filter => {
                const active =
                  status === "all"
                    ? category === filter.key
                    : status === filter.key;

                return (
                  <button
                    key={filter.key}
                    type="button"
                    aria-pressed={active}
                    className={active ? "is-active" : undefined}
                    disabled={confirming}
                    onClick={() => {
                      if (
                        filter.key === "read" ||
                        filter.key === "unread"
                      ) {
                        setCategory("all");
                        setStatus(filter.key);
                      } else {
                        setStatus("all");
                        setCategory(filter.key);
                      }
                    }}
                  >
                    <span>{filter.label}</span>
                    <small>
                      {loading || (!loaded && error)
                        ? "—"
                        : filter.count}
                    </small>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="nv2-directory-head">
            <div>
              <strong>Activity centre</strong>
              <small>Current operational notifications</small>
            </div>

            <div className="nv2-count" aria-live="polite">
              <strong>
                {loading || (!loaded && error)
                  ? "—" : visible.length}
              </strong>
              <span>notifications</span>
            </div>
          </div>

          <div className="nv2-columns" aria-hidden="true">
            <span>Notification</span>
            <span>Category</span>
            <span>Status</span>
            <span>Actions</span>
          </div>

          <div
            className="nv2-results"
            aria-busy={loading}
          >
            {loading ? (
              <div className="nv2-empty" role="status">
                <RefreshCw className="nv2-spinning" />
                <strong>Loading notifications</strong>
                <p>Retrieving current store activity.</p>
              </div>
            ) : error && !loaded ? (
              <div className="nv2-empty" role="alert">
                <Bell aria-hidden="true" />
                <strong>Notifications unavailable</strong>
                <p>{error}</p>
                <button
                  className="nv2-button"
                  type="button"
                  onClick={refresh}
                >Try again</button>
              </div>
            ) : rows.length === 0 ? (
              <div className="nv2-empty" role="status">
                <CheckCircle2 aria-hidden="true" />
                <strong>
                  {items.length === 0
                    ? "Everything is up to date"
                    : "No matching notifications"}
                </strong>
                <p>
                  {items.length === 0
                    ? "There are no current operational notifications."
                    : "Try another category, read status or search."}
                </p>
              </div>
            ) : (
              <div
                className="nv2-rows"
                data-exiting={exiting !== null}
                aria-hidden={exiting !== null || undefined}
              >
                {rows.map(item => {
                  const read = isSeen(item, seen);

                  const label = categories.find(
                    entry => entry.key === item.category
                  )?.short ?? "Activity";

                  return (
                    <article
                      className="nv2-row"
                      key={item.id}
                      onClick={event => {
                        if (confirming) return;

                        const target = event.target;

                        if (
                          target instanceof Element &&
                          target.closest(
                            "a, button, input, select, textarea"
                          )
                        ) return;

                        markSeen([item]);
                        router.push(item.href);
                      }}
                    >
                      <div className="nv2-description">
                        <strong>{item.title}</strong>
                        <small>{item.description}</small>
                      </div>

                      <span className="nv2-category">{label}</span>

                      <div className="nv2-status">
                        <span
                          className="nv2-pill"
                          data-read={read}
                        >
                          {read ? "Read" : "Unread"}
                        </span>
                      </div>

                      <div className="nv2-actions">
                        {!read && (
                          <button
                            type="button"
                            className="nv2-button nv2-compact"
                            disabled={confirming}
                            onClick={() => markSeen([item])}
                          >
                            Mark read
                          </button>
                        )}

                        <Link
                          href={item.href}
                          className="nv2-view"
                          tabIndex={confirming ? -1 : undefined}
                          onClick={event => {
                            if (confirming) {
                              event.preventDefault();
                              return;
                            }
                            markSeen([item]);
                          }}
                        >
                          <span>View</span>
                          <ArrowUpRight aria-hidden="true" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

          </div>
        </section>

        <p className="nv2-footer">
          Marking a notification as read does not resolve its
          underlying store issue. Resolved items disappear when
          the corresponding operational records are updated.
        </p>
      </div>
    </div>
  );
}
