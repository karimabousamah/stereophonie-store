"use client";

import {
  Bell, Bot, Mail, Store, Truck, ShieldCheck,
  Save, Loader2, Volume2, VolumeX, Play, RotateCcw,
} from "lucide-react";
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";

import ProductActionNotice from
  "@/components/admin/products/product-action-notice";

import {
  type OrderAlertPreferences,
  ORDER_ALERT_PREFERENCES_EVENT,
  defaultOrderAlertPreferences,
  matchesOrderAlertStorageKey,
  readOrderAlertPreferences,
  saveOrderAlertPreferences,
  testOrderAlertSound,
  getOrderAlertAudioContext,
} from "@/components/admin/admin-order-alert-preferences";

import { saveStoreSettings, type SaveSettingsResult } from "./actions";
import {
  countryOptions,
  normalizeDeliveryCountries,
} from "@/lib/store-settings-options";
import ProductDirectoryPopup from "@/components/admin/product-directory-popup";
import { createPortal } from "react-dom";
import { ChevronDown, Search } from "lucide-react";

export type StoreSettings = {
  store_name: string;
  support_email: string;
  whatsapp_number: string;
  instagram_handle: string;
  tiktok_handle: string;
  facebook_handle: string;
  x_handle: string;
  location_url: string;

  delivery_fee: number;
  free_delivery_threshold: number;
  delivery_estimate: string;
  delivery_country: string;
  delivery_countries: string[];

  cod_enabled: boolean;
  order_prefix: string;

  order_confirmation_emails_enabled: boolean;
  stock_alert_emails_enabled: boolean;

  assistant_enabled: boolean;
  assistant_model: string;
  assistant_languages: string;
  assistant_welcome_message: string;

  store_status: "operational" | "maintenance" | "closed";

  maintenance_message: string;
};

type Props = {
  initialSettings: StoreSettings;
  databaseReady: boolean;
  socialReady: boolean;
  countryReady: boolean;
  viewerId: string;
};

const sections = [
  { id: "identity", label: "Store identity", icon: Store },
  { id: "delivery", label: "Delivery & orders", icon: Truck },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "communication", label: "Communication", icon: Mail },
  { id: "assistant", label: "AI assistant", icon: Bot },
  { id: "availability", label: "Store availability", icon: ShieldCheck },
];

function Panel({
  id, title, description, children,
}: {
  id: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section id={`settings-${id}`} className="sv2-panel">
      <div className="sv2-panel-head">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="sv2-panel-body">{children}</div>
    </section>
  );
}

function Field({
  label, children, wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`sv2-field${wide ? " is-wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Toggle({
  label, description, children,
}: {
  label: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <label className="sv2-toggle">
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
      {children}
    </label>
  );
}



const supportedLanguageOptions = [
  "English", "French", "Arabic",
] as const;

function LanguageSwitches({
  initialValue,
  onChange,
}: {
  initialValue: string;
  onChange: () => void;
}) {
  const [selected, setSelected] = useState<string[]>(() =>
    supportedLanguageOptions.filter(language =>
      initialValue.split(",").some(
        value => value.trim().toLowerCase() === language.toLowerCase()
      )
    )
  );

  return (
    <div className="sv2-wide">
      <span className="sv2-picker-label">Supported languages</span>

      <input type="hidden" name="assistant_languages"
        value={selected.join(", ")} />

      <div className="sv2-language-grid">
        {supportedLanguageOptions.map(language => (
          <label className="sv2-language-option" key={language}>
            <span>
              <strong>{language}</strong>
              <small>
                {selected.includes(language) ? "Enabled" : "Disabled"}
              </small>
            </span>

            <input
              type="checkbox"
              data-st-admin-switch="true"
              checked={selected.includes(language)}
              disabled={
                selected.length === 1 &&
                selected.includes(language)
              }
              onChange={event => {
                const checked = event.target.checked;
                setSelected(current =>
                  supportedLanguageOptions.filter(
                    item => item === language
                      ? checked
                      : current.includes(item)
                  )
                );
                onChange();
              }}
            />
          </label>
        ))}
      </div>

      <small className="sv2-setting-help">
        Keep at least one language enabled.
      </small>
    </div>
  );
}



function DeliveryEstimatePicker({
  initialValue,
  onChange,
}: {
  initialValue: string;
  onChange: () => void;
}) {
  const [value, setValue] = useState(initialValue);

  const [minimum, setMinimum] = useState(1);
  const [maximum, setMaximum] = useState(4);

  const [open, setOpen] = useState(false);
  const [present, setPresent] = useState(false);

  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    width: 320,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const formatted = minimum === maximum
    ? `${minimum} working ${minimum === 1 ? "day" : "days"}`
    : `${minimum}–${maximum} working days`;

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;

    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();

    const width = Math.min(
      340,
      window.innerWidth - 24
    );

    const height =
      panelRef.current?.offsetHeight || 330;

    const left = Math.max(
      12,
      Math.min(
        rect.left,
        window.innerWidth - width - 12
      )
    );

    const fitsBelow =
      rect.bottom + height + 8 <= window.innerHeight - 12;

    const fitsAbove =
      rect.top - height - 8 >= 12;

    const top = !fitsBelow && fitsAbove
      ? rect.top - height - 8
      : Math.max(
          12,
          Math.min(
            rect.bottom + 8,
            window.innerHeight - height - 12
          )
        );

    setPosition({ top, left, width });
  }, []);

  function showPicker() {
    const numbers = value.match(/\d+/g)?.map(Number) || [];

    const first = Math.min(
      30,
      Math.max(1, numbers[0] || 1)
    );

    const last = Math.min(
      30,
      Math.max(first, numbers[1] || numbers[0] || 4)
    );

    setMinimum(first);
    setMaximum(last);

    updatePosition();
    setPresent(true);
    setOpen(true);
  }

  function closePicker(restoreFocus = false) {
    setOpen(false);

    if (restoreFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }

  function applyEstimate() {
    if (formatted !== value) {
      setValue(formatted);
      onChange();
    }

    closePicker(true);
  }

  useEffect(() => {
    if (open || !present) return;

    const timer = window.setTimeout(
      () => setPresent(false),
      280
    );

    return () => window.clearTimeout(timer);
  }, [open, present]);

  useEffect(() => {
    if (!open) return;

    const frame = window.requestAnimationFrame(() => {
      updatePosition();

      panelRef.current
        ?.querySelector<HTMLInputElement>("input[type=range]")
        ?.focus({ preventScroll: true });
    });

    function outside(event: PointerEvent) {
      const target = event.target;

      if (
        target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !panelRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open, updatePosition]);

  return (
    <div className="sv2-estimate-field">
      <span className="sv2-picker-label">
        Delivery estimate *
      </span>

      <input
        type="hidden"
        name="delivery_estimate"
        value={value}
      />

      <button data-sv2-delivery-trigger="estimate"
        ref={triggerRef}
        type="button"
        className="sv2-estimate-trigger"
        aria-label={`Delivery estimate: ${value}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            closePicker();
          } else {
            showPicker();
          }
        }}
      >
        <span>{value}</span>
        <span data-sv2-chevron="" aria-hidden="true" />
      </button>

      {present && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              className="sv2-estimate-popup"
              data-open={open}
              role="dialog"
              aria-label="Select delivery estimate"
              aria-hidden={!open}
              style={{
                top: position.top,
                left: position.left,
                width: position.width,
              }}
            >
              <header>
                <div>
                  <strong>Delivery estimate</strong>
                  <small>Select expected working days.</small>
                </div>


              </header>

              <div className="sv2-estimate-options">
                <label>
                  <span>
                    Minimum working days
                    <strong>{minimum}</strong>
                  </span>

                  <input
                    type="range"
                    min={1}
                    max={30}
                    step={1}
                    value={minimum}
                    disabled={!open}
                    onChange={event => {
                      const next = Number(event.target.value);

                      setMinimum(next);

                      if (next > maximum) {
                        setMaximum(next);
                      }
                    }}
                  />
                </label>

                <label>
                  <span>
                    Maximum working days
                    <strong>{maximum}</strong>
                  </span>

                  <input
                    type="range"
                    min={1}
                    max={30}
                    step={1}
                    value={maximum}
                    disabled={!open}
                    onChange={event => {
                      const next = Number(event.target.value);

                      setMaximum(next);

                      if (next < minimum) {
                        setMinimum(next);
                      }
                    }}
                  />
                </label>

                <div className="sv2-estimate-preview">
                  <small>Customer-facing estimate</small>
                  <strong>{formatted}</strong>
                </div>
              </div>

              <footer>
                <button
                  type="button"
                  className="sv2-estimate-apply"
                  disabled={!open}
                  onClick={applyEstimate}
                >
                  Apply estimate
                </button>
              </footer>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

function CountryPicker({
  initialValue,
  onChange,
}: {
  initialValue: string[];
  onChange: () => void;
}) {
  const [storedSelection, setSelection] = useState<string[]>(
    () => normalizeDeliveryCountries(initialValue)
  );

  const selected = Array.isArray(storedSelection) &&
    storedSelection.length
      ? storedSelection
      : normalizeDeliveryCountries(initialValue);

  const [open, setOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  const [position, setPosition] = useState({
    top: 0,
    left: 0,
    width: 320,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const options = countryOptions
    .filter(country =>
      country.name.toLowerCase().includes(
        query.trim().toLowerCase()
      ) ||
      country.code.toLowerCase() === query.trim().toLowerCase()
    )
    .map(country => ({
      key: country.name,
      label: `${country.flag}  ${country.name}`,
      selected: selected.includes(country.name),
    }))
    .sort((a, b) => Number(b.selected) - Number(a.selected));

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;

    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();

    const width = Math.min(
      320,
      window.innerWidth - 32
    );

    const left = Math.max(
      16,
      Math.min(rect.left, window.innerWidth - width - 16)
    );

    const popupHeight =
      dropdownRef.current?.offsetHeight || 330;

    const fitsBelow =
      rect.bottom + 8 + popupHeight <= window.innerHeight - 12;

    const fitsAbove =
      rect.top - popupHeight - 8 >= 12;

    const top = !fitsBelow && fitsAbove
      ? rect.top - popupHeight - 8
      : Math.max(
          12,
          Math.min(
            rect.bottom + 8,
            window.innerHeight - popupHeight - 12
          )
        );

    setPosition({ top, left, width });
  }, []);

  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }

    const timer = window.setTimeout(
      () => setPresent(false),
      280
    );

    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || !present) return;

    const frame = window.requestAnimationFrame(() => {
      updatePosition();
      searchRef.current?.focus({ preventScroll: true });
    });

    function outside(event: PointerEvent) {
      const target = event.target;

      if (
        target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !dropdownRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }

    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    }

    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("pointerdown", outside);
      window.removeEventListener("keydown", escape);
    };
  }, [open, present, updatePosition]);

  function choose(name: string) {
    const alreadySelected = selected.includes(name);

    // Preserve at least one permitted country.
    if (alreadySelected && selected.length === 1) return;

    const next = alreadySelected
      ? selected.filter(country => country !== name)
      : [...selected, name];

    setSelection(next);
    onChange();
  }

  const label = selected.length > 1
    ? `${selected[0]} +${selected.length - 1}`
    : selected[0] || "Select countries";

  return (
    <div className="sv2-country-field">
      <span className="sv2-picker-label">
        Delivery countries *
      </span>

      <input
        type="hidden"
        name="delivery_country"
        value={selected[0] || ""}
      />

      <input
        type="hidden"
        name="delivery_countries"
        value={JSON.stringify(selected)}
      />

      <div className="st-admin-category-picker">
        <button data-sv2-delivery-trigger="country"
          type="button"
          ref={triggerRef}
          className={`st-admin-category-picker__trigger ${
            open ? "is-open" : ""
          }`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              setQuery("");
              setActiveIndex(-1);
              updatePosition();
              setOpen(true);
            }
          }}
        >
          <span className="st-admin-category-picker__trigger-icon">
            <Search className="h-4 w-4" />
          </span>

          <span className="st-admin-category-picker__trigger-copy">
            <strong>{label}</strong>
          </span>

          <span data-sv2-chevron="" aria-hidden="true" />
        </button>
      </div>

      {present && typeof document !== "undefined"
        ? createPortal(
            <ProductDirectoryPopup
              open={open}
              dropdownRef={dropdownRef}
              searchRef={searchRef}
              position={position}
              ariaLabel="Choose delivery countries"
              directoryLabel="Country directory"
              countLabelSingular="country"
              countLabelPlural="countries"
              multiselect
              preserveOptionOrder
              options={options}
              activeIndex={activeIndex}
              onActiveIndexChange={setActiveIndex}
              onChoose={option => choose(option.key)}
              query={query}
              onQueryChange={value => {
                setQuery(value);
                setActiveIndex(-1);
              }}
              searchPlaceholder="Search countries..."
              searchAriaLabel="Search delivery countries"
              emptyTitle="No countries found"
              emptyDescription="Try another country name."
              onSearchKeyDown={event => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();

                  setActiveIndex(current =>
                    Math.min(current + 1, options.length - 1)
                  );
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setActiveIndex(current =>
                    Math.max(0, current - 1)
                  );
                } else if (
                  event.key === "Enter" &&
                  options[activeIndex]
                ) {
                  event.preventDefault();
                  choose(options[activeIndex].key);
                }
              }}
            />,
            document.body
          )
        : null}
    </div>
  );
}

export default function SettingsForm({
  initialSettings: s,
  databaseReady,
  socialReady,
  countryReady,
  viewerId,
}: Props) {
  const [pending, startTransition] = useTransition();

  const [result, setResult] =
    useState<SaveSettingsResult | null>(null);

  const [noticeId, setNoticeId] = useState(0);

  const dismissNotice = useCallback(
    () => setResult(null),
    []
  );

  const settingsToolbarRef = useRef<HTMLDivElement>(null);

  const [dirty, setDirty] = useState(false);

  const [activeSection, setActiveSection] =
    useState("identity");

  const [audio, setAudio] = useState<OrderAlertPreferences>(
    () => ({ ...defaultOrderAlertPreferences })
  );

  const [ready, setReady] = useState(false);
  const [testing, setTesting] = useState(false);
  const [personalMessage, setPersonalMessage] = useState("");
  const [personalError, setPersonalError] = useState(false);
  const [permission, setPermission] = useState("unsupported");

  const updatePermission = useCallback(() => {
    setPermission(
      "Notification" in window
        ? Notification.permission
        : "unsupported"
    );
  }, []);

  useEffect(() => {
    function synchronize(event?: Event) {
      if (
        event instanceof StorageEvent &&
        !matchesOrderAlertStorageKey(viewerId, event.key)
      ) return;

      if (
        event instanceof CustomEvent &&
        event.detail !== viewerId
      ) return;

      setAudio(readOrderAlertPreferences(viewerId));
      updatePermission();
    }

    synchronize();
    setReady(true);

    window.addEventListener("storage", synchronize);
    window.addEventListener(
      ORDER_ALERT_PREFERENCES_EVENT, synchronize
    );
    window.addEventListener("focus", updatePermission);

    return () => {
      window.removeEventListener("storage", synchronize);
      window.removeEventListener(
        ORDER_ALERT_PREFERENCES_EVENT, synchronize
      );
      window.removeEventListener("focus", updatePermission);
    };
  }, [viewerId, updatePermission]);

  function savePersonal(
    change: Partial<OrderAlertPreferences>
  ) {
    try {
      const next = {
        ...readOrderAlertPreferences(viewerId),
        ...change,
      };

      saveOrderAlertPreferences(viewerId, next);
      setAudio(next);
      setPersonalError(false);
      setPersonalMessage("Preferences saved on this browser.");
      return true;
    } catch {
      setAudio(readOrderAlertPreferences(viewerId));
      setPersonalError(true);
      setPersonalMessage(
        "Preferences could not be saved. Check browser storage permissions."
      );
      return false;
    }
  }

  function changeNewOrderSound(enabled: boolean) {
    const saved = savePersonal({ soundEnabled: enabled });

    if (!saved || !enabled) return;

    // Resume directly from the administrator's interaction.
    // System notification permission is not required.
    try {
      const context = getOrderAlertAudioContext();

      if (context.state !== "running") {
        void context.resume().catch(error => {
          console.warn("Order audio activation failed:", error);
        });
      }
    } catch {
      setPersonalError(true);
      setPersonalMessage(
        "Sound preference saved. Tap Test sound to check audio playback."
      );
    }
  }

  async function testSound() {
    if (testing || !audio.volume) return;

    setTesting(true);
    setPersonalError(false);
    setPersonalMessage("");

    try {
      await testOrderAlertSound(audio.volume);
      setPersonalMessage("");
    } catch (error) {
      setPersonalError(true);
      setPersonalMessage(
        error instanceof Error
          ? error.message
          : "Sound could not be played."
      );
    } finally {
      setTesting(false);
    }
  }

  async function enableDesktop() {
    try {
      if (!("Notification" in window)) {
        throw new Error("Unsupported browser.");
      }

      const next = await Notification.requestPermission();
      setPermission(next);

      setPersonalError(next !== "granted");

      setPersonalMessage(
        next === "granted"
          ? "Desktop notification permission granted."
          : "Desktop notifications require permission in your browser settings."
      );
    } catch {
      setPersonalError(true);
      setPersonalMessage(
        "Desktop notification permission is unavailable."
      );
    }
  }


  useEffect(() => {
    const toolbar = settingsToolbarRef.current;
    const root = document.getElementById(
      "st-admin-settings-v2"
    );

    if (!toolbar || !root) return;

    const header = document.querySelector<HTMLElement>(
      ".st-admin-v2-page-header"
    );

    let scrollParent: HTMLElement | null =
      toolbar.parentElement;

    while (
      scrollParent &&
      scrollParent !== document.body &&
      scrollParent !== document.documentElement
    ) {
      const overflow =
        window.getComputedStyle(scrollParent).overflowY;

      if (/^(auto|scroll|overlay|hidden)$/.test(overflow)) {
        break;
      }

      scrollParent = scrollParent.parentElement;
    }

    let frame = 0;


    function measure() {
      if (!toolbar || !root) return;

      // Measure the visible toolbar against the real
      // header, not an estimated scroll position.
      const toolbarRow =
        toolbar.querySelector<HTMLElement>(
          ".sv2-toolbar-row"
        );

      const actualHeader =
        root.closest(".st3-admin")
          ?.querySelector<HTMLElement>(
            ".st-admin-v2-page-header"
          );

      if (toolbarRow && actualHeader) {
        const headerBottom =
          actualHeader.getBoundingClientRect().bottom;

        const toolbarTop =
          toolbarRow.getBoundingClientRect().top;

        const isDocked =
          Math.abs(toolbarTop - headerBottom) <= 2;

        toolbar.dataset.sv2Docked = String(isDocked);
      } else {
        toolbar.dataset.sv2Docked = "false";
      }


      // Match the approved Products directory offsets.
      const mobile = window.matchMedia(
        "(max-width: 760px)"
      ).matches;

      const inset = mobile ? 56 : 64;

      // Detect the actual sticky position without changing
      // the approved toolbar positioning.
      const scrollportTop =
        scrollParent &&
        scrollParent !== document.body &&
        scrollParent !== document.documentElement
          ? scrollParent.getBoundingClientRect().top +
            scrollParent.clientTop
          : 0;

      const computedTop = Number.parseFloat(
        window.getComputedStyle(toolbar).top
      );

      const stickyEdge =
        scrollportTop +
        (Number.isFinite(computedTop) ? computedTop : inset);

      const pinned =
        Math.abs(
          toolbar.getBoundingClientRect().top - stickyEdge
        ) <= 1.5;

      toolbar.dataset.pinned = String(pinned);


      root.style.setProperty(
        "--sv2-sticky-top",
        `${inset}px`
      );

      toolbar.style.removeProperty("top");
      toolbar.style.removeProperty("translate");

      root.style.setProperty(
        "--sv2-section-scroll-offset",
        `${inset + toolbar.offsetHeight + 14}px`
      );
    }

    function scheduleMeasure() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    }

    const observer = new ResizeObserver(scheduleMeasure);

    observer.observe(toolbar);

    if (header) observer.observe(header);
    if (scrollParent) observer.observe(scrollParent);

    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("scroll", scheduleMeasure, true);

    measure();

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);

      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener(
        "scroll", scheduleMeasure, true
      );
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (pending || !databaseReady) return;

    const formData = new FormData(event.currentTarget);

    setResult(null);

    startTransition(async () => {
      try {
        const response = await saveStoreSettings(formData);
        setResult(response);

        if (response.success) setDirty(false);
      } catch {
        setResult({
          success: false,
          message: "Store settings could not be saved. Please try again.",
        });
      }

      setNoticeId(current => current + 1);
    });
  }

  return (
    <div id="st-admin-settings-v2">
      <div className="sv2-inner">



        {!databaseReady && (
          <div className="sv2-warning" role="alert">
            Store settings could not be loaded. Saving is disabled
            until the database is available.
          </div>
        )}



        <div className="sv2-layout">


          <form
            className="sv2-form"
            onSubmit={handleSubmit}
            onChange={event => {
              const target = event.target;

              if (
                target instanceof HTMLInputElement ||
                target instanceof HTMLSelectElement ||
                target instanceof HTMLTextAreaElement
              ) {
                if (target.name) setDirty(true);
              }
            }}
          >

            <div
              ref={settingsToolbarRef}
              className="sv2-sticky-toolbar"
            >
              <div className="sv2-notice-slot">
                {result && (
          <ProductActionNotice
            key={noticeId}
            variant={result.success ? "success" : "error"}
            title={result.success
              ? "Settings saved"
              : "Settings update failed"}
            message={result.message}
            onDismiss={dismissNotice}
          />
        )}
              </div>
              <div className="sv2-toolbar-row">
                <nav
                  className="sv2-top-navigation"
                  aria-label="Settings sections"
                >
                  {sections.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      className={
                        activeSection === id
                          ? "is-active"
                          : ""
                      }
                      aria-current={
                        activeSection === id
                          ? "location"
                          : undefined
                      }
                      onClick={() => {
                        setActiveSection(id);

                        document
                          .getElementById(`settings-${id}`)
                          ?.scrollIntoView({
                            behavior: window.matchMedia(
                              "(prefers-reduced-motion: reduce)"
                            ).matches
                              ? "auto"
                              : "smooth",
                            block: "start",
                          });
                      }}
                    >
                      <Icon aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  ))}
                </nav>

                <div className="sv2-toolbar-save">
                  <span
                    className="sv2-unsaved-indicator"
                    aria-live="polite"
                  >
                    {dirty ? "Unsaved changes" : ""}
                  </span>

                  <button type="submit"
                className="sv2-button sv2-primary"
                disabled={pending || !databaseReady || !dirty}>
                {pending
                  ? <Loader2 className="sv2-spin" aria-hidden="true" />
                  : <Save aria-hidden="true" />}
                {pending ? "Saving settings" : "Save settings"}
              </button>
                </div>
              </div>


            </div>

            <fieldset className="sv2-fieldset" disabled={pending}>

              <Panel
                id="identity"
                title="Store identity"
                description="Public contact and brand information."
              >
                <div className="sv2-grid">
                  <Field label="Store name *">
                    <input name="store_name" required
                      defaultValue={s.store_name} />
                  </Field>

                  <Field label="Support email *">
                    <input name="support_email" type="email" required
                      defaultValue={s.support_email} />
                  </Field>

                  <Field label="WhatsApp number *">
                    <input name="whatsapp_number" type="tel" required
                      defaultValue={s.whatsapp_number} />
                  </Field>

                  <Field label="Store location URL">
                    <input name="location_url"
                      placeholder="Paste Google Maps or location link"
                      defaultValue={s.location_url} />
                  </Field>

                  <div className="sv2-social-fields sv2-wide">
                    <div className="sv2-social-intro">
                      <strong>Social media accounts</strong>
                      <small>
                        Paste a profile URL or enter an account handle.
                      </small>

                      {databaseReady && !socialReady && (
                        <small className="sv2-field-availability">
                          Additional account and location changes
                          are unavailable until storage is updated.
                        </small>
                      )}

                    </div>

                    <div className="sv2-grid">
                      <Field label="Instagram handle or profile URL">
                        <input name="instagram_handle"
                          placeholder="https://www.instagram.com/..."
                          defaultValue={s.instagram_handle} />
                      </Field>

                      <Field label="TikTok handle or profile URL">
                        <input name="tiktok_handle"
                          placeholder="https://www.tiktok.com/@..."
                          defaultValue={s.tiktok_handle} />
                      </Field>

                      <Field label="Facebook handle or profile URL">
                        <input name="facebook_handle"
                          placeholder="https://www.facebook.com/..."
                          defaultValue={s.facebook_handle} />
                      </Field>

                      <Field label="X (Twitter) handle or profile URL">
                        <input name="x_handle"
                          placeholder="https://x.com/..."
                          defaultValue={s.x_handle} />
                      </Field>
                    </div>
                  </div>
                </div>
              </Panel>

              <Panel
                id="delivery"
                title="Delivery & orders"
                description="Delivery pricing, payment options and order defaults."
              >
                <div className="sv2-grid sv2-delivery-grid">
                  <Field label="Delivery fee (USD)">
                    <input name="delivery_fee" type="number"
                      min="0" step="0.01" required
                      defaultValue={s.delivery_fee} />
                  </Field>

                  <Field label="Free delivery threshold (USD)">
                    <input name="free_delivery_threshold" type="number"
                      min="0" step="0.01" required
                      defaultValue={s.free_delivery_threshold} />
                  </Field>

                  <DeliveryEstimatePicker
                    initialValue={s.delivery_estimate}
                    onChange={() => setDirty(true)}
                  />

                  <div className="sv2-country-settings">
                    <CountryPicker
                      initialValue={s.delivery_countries}
                      onChange={() => setDirty(true)}
                    />


                  </div>

                  <Field label="Order prefix *">
                    <input name="order_prefix" required maxLength={12}
                      defaultValue={s.order_prefix} />
                  </Field>

                  <div className="sv2-wide">
                    <Toggle
                      label="Cash on delivery"
                      description="Allow customers to select COD at checkout."
                    >
                      <input type="checkbox" name="cod_enabled"
                        data-st-admin-switch="true"
                        defaultChecked={s.cod_enabled} />
                    </Toggle>
                  </div>
                </div>
              </Panel>

              <Panel
                id="notifications"
                title="Notification preferences"
                description="Personalize incoming order alerts on this browser."
              >
                <div className="sv2-personal-label">
                  Personal preferences · Saved automatically
                </div>

                <Toggle
                  label="New order sound"
                  description="Play a chime when a new order arrives."
                >
                  <input type="checkbox" data-st-admin-switch="true"
                    checked={audio.soundEnabled}
                    disabled={!ready}
                    onChange={event =>
                      changeNewOrderSound(event.target.checked)
                    } />
                </Toggle>

                <div className="sv2-volume">
                  <div className="sv2-volume-head">
                    <strong>Notification volume</strong>
                    <span>{audio.volume}%</span>
                  </div>

                  <div className="sv2-volume-control">
                    <VolumeX aria-hidden="true" />

                    <input type="range" min={0} max={100} step={1}
                      aria-label="New order notification volume"
                      disabled={!ready}
                      value={audio.volume}
                      onChange={event => savePersonal({
                        volume: Number(event.target.value),
                      })} />

                    <Volume2 aria-hidden="true" />
                  </div>

                  <small>
                    100% is the maximum new-order chime volume.
                    {audio.soundEnabled
                      ? "Muting does not disable visual order alerts."
                      : "Sound is off. Your preferred volume is preserved. You can still test the chime."}
                  </small>

                  <button type="button" className="sv2-button"
                    disabled={
                      !ready || testing ||
                      audio.volume === 0
                    }
                    onClick={testSound}>
                    {testing
                      ? <Loader2 className="sv2-spin" aria-hidden="true" />
                      : <Play aria-hidden="true" />}
                    {testing ? "Playing sound" : "Test sound"}
                  </button>
                </div>

                <Toggle
                  label="Repeat new order sound"
                  description="Repeat the chime until the order alert is acknowledged."
                >
                  <input type="checkbox" data-st-admin-switch="true"
                    checked={audio.repeat}
                    disabled={!ready}
                    onChange={event => savePersonal({
                      repeat: event.target.checked,
                    })} />
                </Toggle>

                <Toggle
                  label="Desktop notifications"
                  description="Allow browser alerts for new orders when this tab is hidden."
                >
                  <input type="checkbox" data-st-admin-switch="true"
                    checked={audio.desktop}
                    disabled={!ready}
                    onChange={event => savePersonal({
                      desktop: event.target.checked,
                    })} />
                </Toggle>

                <div className="sv2-permission">
                  <div>
                    <strong>System notification permission</strong>
                    <small>
                      {permission === "granted" ? "Allowed" :
                        permission === "denied" ? "Blocked" :
                        permission === "unsupported"
                          ? "Unavailable in this browser. Dashboard sound is independent." :
                        "Not yet granted"}
                    </small>
                  </div>

                  <button type="button" className="sv2-button"
                    disabled={
                      !ready || !audio.desktop ||
                      permission !== "default"
                    }
                    onClick={enableDesktop}>
                    Allow notifications
                  </button>
                </div>

                <div className="sv2-personal-footer">
                  <span
                    role={personalError ? "alert" : "status"}
                    data-error={personalError}
                    data-feedback={Boolean(personalMessage)}
                  >
                    {personalMessage}
                  </span>

                  <button type="button" className="sv2-button"
                    disabled={!ready}
                    onClick={() => savePersonal(
                      defaultOrderAlertPreferences
                    )}>
                    <RotateCcw aria-hidden="true" />
                    Reset preferences
                  </button>
                </div>
              </Panel>

              <Panel
                id="communication"
                title="Customer communication"
                description="Manage automatic emails sent to customers."
              >
                <Toggle
                  label="Order confirmation emails"
                  description="Send confirmation after a customer submits an order."
                >
                  <input name="order_confirmation_emails_enabled"
                    type="checkbox" data-st-admin-switch="true"
                    defaultChecked={s.order_confirmation_emails_enabled} />
                </Toggle>

                <Toggle
                  label="Restock alert emails"
                  description="Notify customers when requested configurations become available."
                >
                  <input name="stock_alert_emails_enabled"
                    type="checkbox" data-st-admin-switch="true"
                    defaultChecked={s.stock_alert_emails_enabled} />
                </Toggle>
              </Panel>

              <Panel
                id="assistant"
                title="AI shopping assistant"
                description="Manage the customer-facing shopping assistant."
              >
                <Toggle
                  label="Enable AI assistant"
                  description="Show the assistant on the customer storefront."
                >
                  <input name="assistant_enabled" type="checkbox"
                    data-st-admin-switch="true"
                    defaultChecked={s.assistant_enabled} />
                </Toggle>

                <div className="sv2-grid">
                  <LanguageSwitches
                    initialValue={s.assistant_languages}
                    onChange={() => setDirty(true)}
                  />

                  <Field label="Welcome message" wide>
                    <textarea name="assistant_welcome_message"
                      rows={4}
                      defaultValue={s.assistant_welcome_message} />
                  </Field>
                </div>
              </Panel>

              <Panel
                id="availability"
                title="Store availability"
                description="Manage the operational state of the online store."
              >
                <div className="sv2-grid">
                  <div className="sv2-status-field sv2-wide">
                    <span className="sv2-picker-label">
                      Store status
                    </span>

                    <div className="sv2-status-options"
                      role="radiogroup"
                      aria-label="Store status">

                      {([
                        {
                          value: "operational",
                          label: "Operational",
                          description: "Store is open and accepting orders.",
                        },
                        {
                          value: "maintenance",
                          label: "Maintenance mode",
                          description: "Temporarily restrict storefront availability.",
                        },
                        {
                          value: "closed",
                          label: "Temporarily closed",
                          description: "Suspend new storefront orders.",
                        },
                      ] as const).map(option => (
                        <label
                          className="sv2-status-option"
                          data-status={option.value}
                          key={option.value}
                        >
                          <input
                            type="radio"
                            name="store_status"
                            value={option.value}
                            defaultChecked={s.store_status === option.value}
                            required
                          />

                          <span className="sv2-status-copy">
                            <strong>{option.label}</strong>
                            <small>{option.description}</small>
                          </span>


                        </label>
                      ))}
                    </div>
                  </div>

                  <Field label="Maintenance or closure message" wide>
                    <textarea name="maintenance_message"
                      rows={4}
                      defaultValue={s.maintenance_message} />
                  </Field>
                </div>
              </Panel>

            </fieldset>

            </form>
        </div>
      </div>
    </div>
  );
}
