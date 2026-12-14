"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  BellRing,
  Check,
  Copy,
  Images,
  LayoutDashboard,
  PackageCheck,
  Search,
  Settings,
  ShoppingBag,
  RefreshCw,
  ChevronDown,
  Users,
} from "lucide-react";

import { adminRelease } from "@/lib/admin-release";
import "./admin-v94-release-announcement.css";

const icons = {
  dashboard: LayoutDashboard,
  search: Search,
  duplicate: Copy,
  images: Images,
  inventory: PackageCheck,
  orders: ShoppingBag,
  notifications: BellRing,
  customers: Users,
  settings: Settings,
};

type Announcement = {
  viewerId: string;
  releaseId: string;
  preview: boolean;
};

const endpoint = "/api/admin/release-announcement";

function announcementKey(value: Announcement) {
  return [
    "st-admin-release-v94",
    value.preview ? "preview" : "live",
    value.viewerId,
    value.releaseId,
  ].join(":");
}

function ReleaseDialog({
  announcement,
  acknowledge,
  onDone,
}: {
  announcement: Announcement;
  acknowledge: () => Promise<void>;
  onDone: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const [hasOverflow, setHasOverflow] = useState(false);
  const submittingRef = useRef(false);
  const mountedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    mountedRef.current = true;

    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;

    if (dialog && !dialog.open) {
      dialog.showModal();
      titleRef.current?.focus({ preventScroll: true });
    }

    return () => {
      mountedRef.current = false;

      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }

      if (dialog?.open) {
        dialog.close();
      }

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected &&
        !document.querySelector(".st-new-order-v56__overlay")
      ) {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, []);

  // Detect whether there are additional improvements
  // below the visible portion of the announcement.
  useEffect(() => {
    const content = contentRef.current;

    if (!content) return;

    const measure = () => {
      setHasOverflow(
        content.scrollHeight > content.clientHeight + 2,
      );
    };

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(content);

    if (content.firstElementChild) {
      observer.observe(content.firstElementChild);
    }

    return () => observer.disconnect();
  }, []);

  async function confirm() {
    if (submittingRef.current) return;

    submittingRef.current = true;
    setSaving(true);
    setError("");

    try {
      await acknowledge();

      if (!mountedRef.current) {
        onDone();
        return;
      }

      setClosing(true);

      const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      timerRef.current = window.setTimeout(
        onDone,
        reducedMotion ? 0 : 240,
      );
    } catch {
      if (!mountedRef.current) return;

      submittingRef.current = false;
      setSaving(false);
      setError(
        "We could not save your acknowledgment. Please try again.",
      );
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="st-release-v94-dialog"
      data-state={closing ? "closing" : "open"}
      aria-labelledby="st-release-v94-title"
      aria-describedby="st-release-v94-description"
      aria-modal="true"
      onCancel={(event) => event.preventDefault()}
    >
      <header className="st-release-v94-header">
        <div className="st-release-v94-brand">
          <div className="st-release-v94-brand-icon">
            <RefreshCw size={23} aria-hidden="true" />
          </div>

          <div className="st-release-v94-brand-copy">
            <span>STEREOPHONIE STORE</span>
            <strong>System update</strong>
          </div>
        </div>

        <div className="st-release-v94-intro">
          <span className="st-release-v94-date">
            {adminRelease.date}
          </span>

          <h2
            id="st-release-v94-title"
            ref={titleRef}
            tabIndex={-1}
          >
            {adminRelease.title}
          </h2>

          <p id="st-release-v94-description">
            {adminRelease.description}
          </p>
        </div>
      </header>

      <div className="st-release-v94-scroll-toolbar">
        <span className="st-release-v94-scroll-eyebrow">
          WHAT'S NEW
        </span>

        {hasOverflow ? (
          <div className="st-release-v94-scroll-instruction">
            <span
              className="st-release-v94-scroll-arrow"
              aria-hidden="true"
            >
              <ChevronDown size={15} />
            </span>

            <span>
              Scroll to read all {adminRelease.features.length} improvements
            </span>
          </div>
        ) : null}
      </div>

      <div
        ref={contentRef}
        className="st-release-v94-content"
        tabIndex={0}
        role="region"
        aria-label="Release improvements"
      >
        <ul className="st-release-v94-features">
          {adminRelease.features.map((feature) => {
            const Icon = icons[feature.icon];

            return (
              <li key={feature.title}>
                <div className="st-release-v94-feature-icon">
                  <Icon size={19} aria-hidden="true" />
                </div>

                <div className="st-release-v94-feature-copy">
                  <strong>{feature.title}</strong>
                  <p>{feature.description}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <footer className="st-release-v94-footer">
        {error ? (
          <p className="st-release-v94-error" role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="button"
          className="st-release-v94-confirm"
          disabled={saving || closing}
          onClick={() => void confirm()}
        >
          <Check size={17} aria-hidden="true" />

          <span>
            {closing
              ? "Acknowledged"
              : saving
                ? "Saving..."
                : "I've read what's new"}
          </span>

          <ArrowRight size={16} aria-hidden="true" />
        </button>

        {!announcement.preview ? (
          <p className="st-release-v94-caption">
            This announcement will not appear again once acknowledged.
          </p>
        ) : null}

        <p className="st-release-v94-credit">
          Thank you for using Stereophonie Store.
        </p>
      </footer>
    </dialog>
  );
}

export default function AdminV2ReleaseAnnouncement() {
  const pathname = usePathname();

  const [announcement, setAnnouncement] =
    useState<Announcement | null>(null);

  // Existing operational order alerts always take priority.
  const [orderModalOpen, setOrderModalOpen] = useState(true);

  const dismissed = useRef(new Set<string>());
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const checkOrderModal = () => {
      setOrderModalOpen(
        Boolean(
          document.querySelector(".st-new-order-v56__overlay"),
        ),
      );
    };

    checkOrderModal();

    const observer = new MutationObserver(checkOrderModal);

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    return () => observer.disconnect();
  }, []);

  const load = useCallback(async () => {
    requestRef.current?.abort();

    if (
      !pathname ||
      pathname === "/admin/login" ||
      !(
        pathname === "/admin" ||
        pathname.startsWith("/admin/")
      )
    ) {
      setAnnouncement(null);
      return;
    }

    const controller = new AbortController();
    requestRef.current = controller;

    try {
      const response = await fetch(endpoint, {
        credentials: "same-origin",
        cache: "no-store",
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      if (response.status === 401 || response.status === 403) {
        setAnnouncement(null);
        return;
      }

      if (!response.ok) return;

      const data = await response.json();

      if (controller.signal.aborted) return;

      if (
        !data.success ||
        !data.show ||
        data.releaseId !== adminRelease.id ||
        typeof data.viewerId !== "string"
      ) {
        setAnnouncement(null);
        return;
      }

      const next: Announcement = {
        viewerId: data.viewerId,
        releaseId: data.releaseId,
        preview: Boolean(data.preview),
      };

      const key = announcementKey(next);

      if (dismissed.current.has(key)) {
        setAnnouncement(null);
        return;
      }

      // Browser storage is used only for harmless local previews.
      // Production always consults the account's database record.
      if (next.preview) {
        try {
          if (window.sessionStorage.getItem(key) === "1") {
            setAnnouncement(null);
            return;
          }
        } catch {
          // Restricted browser storage must not break admin.
        }
      }

      setAnnouncement(next);
    } catch {
      // An unavailable release endpoint must not block the store.
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
      }
    }
  }, [pathname]);

  useEffect(() => {
    void load();

    const refresh = () => {
      if (document.visibilityState === "visible") {
        void load();
      }
    };

    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);

    return () => {
      requestRef.current?.abort();

      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  if (
    !announcement ||
    orderModalOpen ||
    pathname === "/admin/login" ||
    dismissed.current.has(announcementKey(announcement))
  ) {
    return null;
  }

  const active = announcement;
  const key = announcementKey(active);

  async function acknowledge() {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        viewerId: active.viewerId,
        releaseId: active.releaseId,
      }),
    });

    const data = await response.json();

    if (
      !response.ok ||
      !data.success ||
      data.releaseId !== active.releaseId ||
      Boolean(data.preview) !== active.preview
    ) {
      throw new Error("Acknowledgment failed.");
    }

    dismissed.current.add(key);

    if (active.preview) {
      try {
        window.sessionStorage.setItem(key, "1");
      } catch {
        // Preview remains dismissed until the next page reload.
      }
    }
  }

  return (
    <ReleaseDialog
      key={key}
      announcement={active}
      acknowledge={acknowledge}
      onDone={() => {
        setAnnouncement((current) =>
          current && announcementKey(current) === key
            ? null
            : current,
        );
      }}
    />
  );
}
