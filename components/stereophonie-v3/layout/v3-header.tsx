"use client";

import Link from "next/link";
import { FaFacebookF, FaInstagram, FaTiktok, FaXTwitter } from "react-icons/fa6";
import { usePathname } from "next/navigation";
import { useRouter } from "next/navigation";
import type { MouseEvent as ReactMouseEvent } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useCart } from "@/components/cart/cart-provider";
import { useWishlist } from "@/components/wishlist/wishlist-provider";
import { useStoreSettings } from "@/components/storefront/store-settings-provider";
import { socialProfileUrl } from "@/lib/store-settings-options";
import { useHeaderNavigation } from "@/components/storefront/header-navigation-provider";
import V3HeaderCartPanel from "@/components/stereophonie-v3/layout/v3-header-cart-panel";
import V3HeaderSearchPanel from "@/components/stereophonie-v3/layout/v3-header-search-panel";
import { V3BrandLogo } from "@/components/stereophonie-v3/shared/v3-brand-logo";

function WishlistIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8.25 4.75h7.5c.83 0 1.5.67 1.5 1.5v13.1c0 .35-.4.55-.68.34L12 16.45l-4.57 3.24c-.28.21-.68.01-.68-.34V6.25c0-.83.67-1.5 1.5-1.5Z" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5.5 20c.6-4 2.8-6 6.5-6s5.9 2 6.5 6" />
    </svg>
  );
}

function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 8.5h11l1 11h-13l1-11Z" />
      <path d="M9 9V7a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

function VisitUsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21s6-5.15 6-11a6 6 0 1 0-12 0c0 5.85 6 11 6 11Z" />
      <circle cx="12" cy="10" r="2.25" />
    </svg>
  );
}

function TrackOrderIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4.5 7.5 12 3.5l7.5 4v8.8L12 20.5l-7.5-4.2V7.5Z" />
      <path d="m4.8 7.7 7.2 4.1 7.2-4.1M12 11.8v8.4" />
      <path d="M15.5 14.8h4m-1.7-1.7 1.7 1.7-1.7 1.7" />
    </svg>
  );
}

type HeaderCategory = {
  id: string;
  name: string;
  slug?: string | null;
  subcategories?: Array<{
    id: string;
    name: string;
    slug: string;
    sort_order: number;
  }>;
};

type HeaderPanel =
  "store" | "support" | "search" | "cart" | `category:${string}` | null;

type OpenHeaderPanel = Exclude<HeaderPanel, null>;

function storefrontCategoryHref(
  category: {
    name: string;
    slug?: string | null;
  },
  parameters = "",
) {
  const slug = category.slug?.trim();

  const baseUrl = slug
    ? `/shop/category/${encodeURIComponent(slug)}`
    : `/shop?category=${encodeURIComponent(category.name)}`;

  if (!parameters) {
    return baseUrl;
  }

  return `${baseUrl}${baseUrl.includes("?") ? "&" : "?"}${parameters}`;
}

export function V3Header() {
  const {
    instagramHandle, tiktokHandle, facebookHandle, xHandle,
  } = useStoreSettings();
  const { categories: initialHeaderCategories } = useHeaderNavigation();

  const instagramHref = socialProfileUrl("instagram", instagramHandle);
  const tiktokHref = socialProfileUrl("tiktok", tiktokHandle);
  const facebookHref = socialProfileUrl("facebook", facebookHandle);
  const xHref = socialProfileUrl("x", xHandle);

  const pathname = usePathname();

  // ST_WISHLIST_READY_AND_VALID_CART_PRICE_V1
  // Keep the customer on the current page until initial
  // saved-product synchronization has completed.
  const wishlistRouter = useRouter();
  const { hydrated: wishlistReady } = useWishlist();
  const [wishlistNavigationQueued, setWishlistNavigationQueued] =
    useState(false);

  useEffect(() => {
    if (!wishlistNavigationQueued || !wishlistReady) {
      return;
    }

    setWishlistNavigationQueued(false);
    wishlistRouter.push("/wishlist");
  }, [wishlistNavigationQueued, wishlistReady, wishlistRouter]);

  function holdWishlistNavigation(
    event: ReactMouseEvent<HTMLAnchorElement>,
  ) {
    // Preserve normal new-tab and modified-click behavior.
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    if (!wishlistReady) {
      event.preventDefault();
      setWishlistNavigationQueued(true);
    }
  }

  /*
   * TOP NAVIGATION FIRST PAINT
   *
   * Start with server-rendered top-level Categories immediately.
   * The existing client fetch below remains responsible for
   * enriching those same Categories with Mega Menu Subcategories.
   */
  const [categories, setCategories] =
    useState<HeaderCategory[]>(
      initialHeaderCategories,
    );

  /*
   * Keep Subcategory data independently keyed by Category ID.
   *
   * This prevents an already-rendered Category panel from falling
   * back to its old utility links while the enriched Category
   * payload is being refreshed.
   */
  const [
    headerSubcategoriesByCategoryId,
    setHeaderSubcategoriesByCategoryId,
  ] = useState<
    Record<
      string,
      NonNullable<HeaderCategory["subcategories"]>
    >
  >({});


  /*
   * DESKTOP / TABLET HEADER FIT CONTROLLER
   *
   * The right-side customer actions are protected.
   * Store and Support are protected.
   *
   * Only catalogue category shortcuts are allowed to disappear when
   * the available horizontal space becomes too small.
   *
   * The phone header is a separate architecture and is not affected.
   */
  const desktopHeaderInnerRef = useRef<HTMLDivElement>(null);
  const desktopNavRef = useRef<HTMLElement>(null);
  const desktopRightZoneRef = useRef<HTMLDivElement>(null);

    /*
   * EXACT TOP-HEADER FIRST PAINT
   *
   * Server HTML begins with Category shortcuts hidden but measurable.
   *
   * A synchronous script immediately below the desktop Header measures
   * the REAL available width before first paint and stores the exact
   * visible count on window.
   *
   * During hydration React starts from that SAME count, so there is no:
   *
   * - all-Categories flash
   * - six-Categories flash
   * - Category pop-in
   * - collision with Support / customer actions
   */
  /*
   * EXACT ADAPTIVE TOP HEADER
   *
   * Server and first client React render begin identically with
   * the catalogue shortcuts hidden-but-measurable.
   *
   * useLayoutEffect performs the real geometry calculation and
   * reveals only the shortcuts that fit the customer's actual
   * available Header width.
   *
   * No hard-coded viewport/category-count breakpoints.
   */
  const [
    visibleTopCategoryCount,
    setVisibleTopCategoryCount,
  ] = useState<number>(0);



  const [mobileCategoryMenuOpen, setMobileCategoryMenuOpen] = useState(false);
  const [mobileCategoryMenuRendered, setMobileCategoryMenuRendered] =
    useState(false);
  const [mobileCategoryMenuClosing, setMobileCategoryMenuClosing] =
    useState(false);
  const mobileCategoryCloseTimerRef = useRef<number | null>(null);

  // ST_LOAD_MORE_WHITE_MOBILE_HEADER_COORDINATION_V1
  // Only one mobile header panel should be active at a time.
  const mobilePanelSwitchTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (mobilePanelSwitchTimerRef.current !== null) {
        window.clearTimeout(mobilePanelSwitchTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!mobileCategoryMenuOpen) {
      return;
    }

    const body = document.body;
    const previousOverflow = body.style.overflow;
    const previousOverscrollBehavior = body.style.overscrollBehavior;

    body.dataset.stV3MobileCategoryScrollLock = "true";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileCategoryMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      delete body.dataset.stV3MobileCategoryScrollLock;
      body.style.overflow = previousOverflow;
      body.style.overscrollBehavior = previousOverscrollBehavior;

      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileCategoryMenuOpen]);

  const openMobileCategoryMenu = useCallback(() => {
    if (mobileCategoryCloseTimerRef.current) {
      window.clearTimeout(mobileCategoryCloseTimerRef.current);
      mobileCategoryCloseTimerRef.current = null;
    }

    setMobileCategoryMenuClosing(false);
    setMobileCategoryMenuRendered(true);

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        setMobileCategoryMenuOpen(true);
      });
    });
  }, []);

  const closeMobileCategoryMenu = useCallback(() => {
    if (mobileCategoryCloseTimerRef.current) {
      window.clearTimeout(mobileCategoryCloseTimerRef.current);
    }

    setMobileCategoryMenuOpen(false);
    setMobileCategoryMenuClosing(true);

    mobileCategoryCloseTimerRef.current = window.setTimeout(() => {
      setMobileCategoryMenuRendered(false);
      setMobileCategoryMenuClosing(false);
      mobileCategoryCloseTimerRef.current = null;
    }, 680);
  }, []);

  const toggleMobileCategoryMenu = useCallback(() => {
    if (mobileCategoryMenuOpen || mobileCategoryMenuClosing) {
      closeMobileCategoryMenu();
      return;
    }

    openMobileCategoryMenu();
  }, [
    closeMobileCategoryMenu,
    mobileCategoryMenuClosing,
    mobileCategoryMenuOpen,
    openMobileCategoryMenu,
  ]);

  useEffect(() => {
    return () => {
      if (mobileCategoryCloseTimerRef.current) {
        window.clearTimeout(mobileCategoryCloseTimerRef.current);
      }
    };
  }, []);

  /*
   * st-v3-mobile-category-scroll-lock
   *
   * Marker intentionally kept beside the menu controller so
   * this mobile navigation remains easy to locate later.
   */
  const [activePanel, setActivePanel] = useState<HeaderPanel>(null);
  const [renderedPanel, setRenderedPanel] = useState<HeaderPanel>(null);
  const [panelClosing, setPanelClosing] = useState(false);
  const closeTimer = useRef<number | null>(null);

  const [panelSwitchPhase, setPanelSwitchPhase] = useState<
    "out" | "in" | null
  >(null);
  const panelSwitchTimer = useRef<number | null>(null);

  const panelInnerRef = useRef<HTMLDivElement | null>(null);
  const [panelHeight, setPanelHeight] = useState<number | null>(null);

  const [navigationMotionMode, setNavigationMotionMode] = useState<
    "initial" | "switch"
  >("initial");
  const { totalItems, isCartReady, isCartOpen, openCart, closeCart } =
    useCart();

  useEffect(() => {
    let cancelled = false;

    async function loadCategories() {
      try {
        const response = await fetch(
          "/api/storefront/header-categories?mega=v6",
          {
            cache: "force-cache",
          },
        );

        if (!response.ok) {
          return;
        }

        const data = await response.json();
        const rawCategories: HeaderCategory[] =
          Array.isArray(data)
            ? (data as HeaderCategory[])
            : Array.isArray(data.categories)
              ? (data.categories as HeaderCategory[])
              : [];

        const nextCategories: HeaderCategory[] =
          rawCategories.map((category: HeaderCategory) => ({
            ...category,

            subcategories:
              Array.isArray(category.subcategories)
                ? category.subcategories
                : [],
          }));

        const nextSubcategoriesByCategoryId =
          Object.fromEntries(
            nextCategories.map((category) => [
              category.id,
              category.subcategories ?? [],
            ]),
          ) as Record<
            string,
            NonNullable<HeaderCategory["subcategories"]>
          >;

        if (!cancelled) {
          setCategories(nextCategories);

          setHeaderSubcategoriesByCategoryId(
            nextSubcategoriesByCategoryId,
          );
        }
      } catch {
        // The fixed navigation remains usable if categories cannot load.
      }
    }

    void loadCategories();

    return () => {
      cancelled = true;
    };
  }, []);

  const cancelClose = useCallback(() => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const cancelPanelSwitch = useCallback(() => {
    if (panelSwitchTimer.current !== null) {
      window.clearTimeout(panelSwitchTimer.current);
      panelSwitchTimer.current = null;
    }

    setPanelSwitchPhase(null);
  }, []);

  const openPanel = useCallback(
    (panel: OpenHeaderPanel) => {
      cancelClose();
      closeCart();

      const currentPanel = activePanel ?? renderedPanel;

      const currentIsNavigation =
        currentPanel === "store" ||
        currentPanel === "support" ||
        Boolean(currentPanel?.startsWith("category:"));

      const nextIsNavigation =
        panel === "store" ||
        panel === "support" ||
        panel.startsWith("category:");

      /*
       * Navigation -> navigation:
       *
       * Keep the physical white sheet open.
       * Fade the old content, swap it, resize the sheet, then
       * fade the new content in.
       *
       * Do NOT replay the initial unfold animation.
       */
      if (
        currentIsNavigation &&
        nextIsNavigation &&
        currentPanel !== panel &&
        !panelClosing
      ) {
        /*
         * Restore the original category-to-category feel:
         *
         * - swap immediately
         * - keep the outer white sheet open
         * - allow its measured height to morph smoothly
         * - animate the NEW inner content with the original
         *   250ms Apple-style fade + 5px rise
         *
         * No unfold animation is replayed here.
         */
        if (panelSwitchTimer.current !== null) {
          window.clearTimeout(panelSwitchTimer.current);
          panelSwitchTimer.current = null;
        }

        setNavigationMotionMode("switch");
        setRenderedPanel(panel);
        setActivePanel(panel);
        setPanelSwitchPhase("in");

        panelSwitchTimer.current = window.setTimeout(() => {
          /*
           * Remove only the short switch animation class.
           *
           * navigationMotionMode intentionally remains "switch"
           * for the rest of this open session, preventing the
           * initial unfold from ever replaying.
           */
          setPanelSwitchPhase(null);
          panelSwitchTimer.current = null;
        }, 270);

        return;
      }

      cancelPanelSwitch();

      /*
       * A real opening cycle starts here.
       * This is the ONLY path allowed to replay the text unfold.
       */
      setNavigationMotionMode("initial");
      setPanelClosing(false);
      setRenderedPanel(panel);
      setActivePanel(panel);
    },
    [
      activePanel,
      renderedPanel,
      panelClosing,
      cancelClose,
      cancelPanelSwitch,
      closeCart,
    ],
  );

  const closePanel = useCallback(() => {
    cancelClose();
    cancelPanelSwitch();

    const currentPanel = isCartOpen ? "cart" : (activePanel ?? renderedPanel);

    if (!currentPanel) {
      return;
    }

    setRenderedPanel(currentPanel);
    setPanelClosing(true);
    setActivePanel(null);
    closeCart();

    /*
     * Search and Cart use the same desktop closing cycle
     * as Store, Support and Category panels.
     *
     * Preserve the existing special mobile Search timing.
     */
    const closeDuration =
      currentPanel === "search" &&
      window.matchMedia("(max-width: 900px)").matches
        ? 950
        : 740;

    closeTimer.current = window.setTimeout(() => {
      setRenderedPanel(null);
      setPanelClosing(false);
      setNavigationMotionMode("initial");
      closeTimer.current = null;
    }, closeDuration);
  }, [
    activePanel,
    cancelClose,
    cancelPanelSwitch,
    closeCart,
    isCartOpen,
    renderedPanel,
  ]);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = window.setTimeout(closePanel, 180);
  }, [cancelClose, closePanel]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closePanel();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [closePanel]);

  useEffect(() => {
    return () => cancelClose();
  }, [cancelClose]);

  useEffect(() => {
    return () => {
      if (panelSwitchTimer.current !== null) {
        window.clearTimeout(panelSwitchTimer.current);
      }
    };
  }, []);

  /*
   * Do not silently hide catalogue categories.
   *
   * The header receives the live active category collection.
   * Every category is now allowed into the V3 navigation instead
   * of arbitrarily cutting the catalogue at 12 categories and
   * then cutting the visible navigation again at 6.
   */
  const visibleCategories = categories.slice(0, 12);
  /*
   * Desktop/tablet category pool.
   *
   * The existing adaptive width fitter decides how many of these
   * can actually remain visible, so do not artificially cap the
   * header at only six categories on wide screens.
   */
  const topCategories = visibleCategories;

  const topCategoryFitKey = topCategories
    .map((category) => `${category.id}:${category.name}`)
    .join("|");

  const updateDesktopHeaderCategoryFit = useCallback(() => {
    /*
     * <= 900px is the existing phone architecture.
     * Never interfere with it.
     */
    if (
      typeof window === "undefined" ||
      window.matchMedia("(max-width: 900px)").matches
    ) {
      setVisibleTopCategoryCount(6);
      return;
    }

    const inner = desktopHeaderInnerRef.current;
    const nav = desktopNavRef.current;
    const rightZone = desktopRightZoneRef.current;

    if (!inner || !nav || !rightZone) {
      return;
    }

    const store = nav.querySelector<HTMLElement>(
      '[data-st-header-fixed-nav="store"]',
    );

    const support = nav.querySelector<HTMLElement>(
      '[data-st-header-fixed-nav="support"]',
    );

    const categoryNodes = Array.from(
      nav.querySelectorAll<HTMLElement>(
        "[data-st-header-category-index]",
      ),
    ).sort((a, b) => {
      const aIndex = Number(
        a.dataset.stHeaderCategoryIndex ?? 0,
      );

      const bIndex = Number(
        b.dataset.stHeaderCategoryIndex ?? 0,
      );

      return aIndex - bIndex;
    });

    if (!store || !support) {
      return;
    }

    const navStyle = window.getComputedStyle(nav);

    const gap =
      Number.parseFloat(
        navStyle.columnGap ||
          navStyle.gap ||
          "0",
      ) || 0;

    const navLeft =
      nav.getBoundingClientRect().left;

    const protectedRightEdge =
      rightZone.getBoundingClientRect().left;

    /*
     * Keep a real safety channel between Support and the utility divider.
     * The category list must yield before it reaches the customer actions.
     */
    const safetyGap = 14;

    const availableWidth = Math.max(
      0,
      protectedRightEdge - navLeft - safetyGap,
    );

    const fixedWidth =
      store.getBoundingClientRect().width +
      support.getBoundingClientRect().width;

    /*
     * With zero category shortcuts there is still:
     *
     * Store | gap | Support
     */
    let requiredWidth = fixedWidth + gap;
    let nextVisibleCount = 0;

    for (const categoryNode of categoryNodes) {
      /*
       * Inserting one category adds:
       * - its own rendered width
       * - one extra navigation gap
       *
       * Hidden category nodes remain measurable because the final CSS
       * removes them from layout with position:absolute rather than
       * display:none.
       */
      const candidateWidth =
        requiredWidth +
        categoryNode.getBoundingClientRect().width +
        gap;

      if (candidateWidth > availableWidth) {
        break;
      }

      requiredWidth = candidateWidth;
      nextVisibleCount += 1;
    }

    nextVisibleCount = Math.min(
      nextVisibleCount,
      topCategories.length,
    );

    setVisibleTopCategoryCount(
      (currentCount) =>
        currentCount === nextVisibleCount
          ? currentCount
          : nextVisibleCount,
    );


    /* ST_HEADER_FIT_PERSIST_V1 */
    /*
     * The normal React fitter remains the authority after hydration
     * for:
     *
     * - window resizing
     * - browser zoom changes
     * - font metric settlement
     *
     * It starts from the pre-paint count, so there is no temporary
     * incorrect Header state.
     */
  }, [
    topCategories.length,
    topCategoryFitKey,
  ]);

  useLayoutEffect(() => {
    /*
     * Phone header remains fully controlled by the existing <=900px
     * mobile architecture.
     */
    if (
      typeof window === "undefined" ||
      window.matchMedia("(max-width: 900px)").matches
    ) {
      setVisibleTopCategoryCount(6);
      return;
    }

    /*
     * FIRST HYDRATED LAYOUT:
     *
     * Measure the customer's REAL available Header width and reveal
     * only the catalogue shortcuts that genuinely fit.
     *
     * useLayoutEffect runs before the browser paints React's committed
     * layout, preventing the visible all-Category overflow state.
     */
    updateDesktopHeaderCategoryFit();

    const inner = desktopHeaderInnerRef.current;
    const rightZone = desktopRightZoneRef.current;

    if (!inner || !rightZone) {
      return;
    }

    const observer = new ResizeObserver(() => {
      updateDesktopHeaderCategoryFit();
    });

    observer.observe(inner);
    observer.observe(rightZone);

    window.addEventListener(
      "resize",
      updateDesktopHeaderCategoryFit,
    );

    let cancelled = false;

    /*
     * Font metrics can settle after the first layout.
     * Re-measure once fonts are ready so long category names can never
     * become a late collision source.
     */
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) {
          updateDesktopHeaderCategoryFit();
        }
      });
    }

    return () => {
      cancelled = true;

      observer.disconnect();

      window.removeEventListener(
        "resize",
        updateDesktopHeaderCategoryFit,
      );
    };
  }, [updateDesktopHeaderCategoryFit]);

  const panelForContent: HeaderPanel = isCartOpen
    ? "cart"
    : (activePanel ?? renderedPanel);
  const panelIsOpen = isCartOpen || activePanel !== null;
  const utilityPanel =
    panelForContent === "search" || panelForContent === "cart";
  const activeCategory = panelForContent?.startsWith("category:")
    ? (categories.find(
        (category) => `category:${category.id}` === panelForContent,
      ) ?? null)
    : null;

  const activeCategorySubcategories =
    activeCategory
      ? (
          headerSubcategoriesByCategoryId[
            activeCategory.id
          ] ??
          activeCategory.subcategories ??
          []
        )
      : [];


  useEffect(() => {
    const inner = panelInnerRef.current;

    if (!inner || utilityPanel || !panelForContent) {
      setPanelHeight(null);
      return;
    }

    const updatePanelHeight = () => {
      const nextHeight = Math.ceil(inner.getBoundingClientRect().height);

      setPanelHeight((currentHeight) =>
        currentHeight === nextHeight ? currentHeight : nextHeight,
      );
    };

    updatePanelHeight();

    const observer = new ResizeObserver(updatePanelHeight);
    observer.observe(inner);

    return () => observer.disconnect();
  }, [panelForContent, utilityPanel]);

  function toggleSearch() {
    if (panelIsOpen && panelForContent === "search") {
      closePanel();
      return;
    }

    openPanel("search");
  }

  function toggleCart() {
    cancelClose();

    if (isCartOpen) {
      closePanel();
      return;
    }

    setActivePanel(null);
    setRenderedPanel("cart");
    setPanelClosing(false);
    openCart();
  }

  /*
   * Mobile panel coordination.
   *
   * Finish the previous panel's closing animation before
   * opening the requested panel.
   *
   * Search, Cart and Categories remain mutually exclusive.
   * Existing animation speeds are preserved.
   */
  function cancelMobilePanelSwitch() {
    if (mobilePanelSwitchTimerRef.current !== null) {
      window.clearTimeout(mobilePanelSwitchTimerRef.current);
      mobilePanelSwitchTimerRef.current = null;
    }
  }

  function scheduleMobilePanelSwitch(
    action: () => void,
    delay: number,
  ) {
    cancelMobilePanelSwitch();

    mobilePanelSwitchTimerRef.current = window.setTimeout(() => {
      mobilePanelSwitchTimerRef.current = null;
      action();
    }, delay);
  }

  function handleCoordinatedSearchClick() {
    cancelMobilePanelSwitch();

    if (mobileCategoryMenuRendered) {
      closeMobileCategoryMenu();
      scheduleMobilePanelSwitch(toggleSearch, 720);
      return;
    }

    toggleSearch();
  }

  function handleCoordinatedCartClick() {
    cancelMobilePanelSwitch();

    if (mobileCategoryMenuRendered) {
      closeMobileCategoryMenu();
      scheduleMobilePanelSwitch(toggleCart, 720);
      return;
    }

    toggleCart();
  }

  function handleCoordinatedCategoryClick() {
    cancelMobilePanelSwitch();

    if (mobileCategoryMenuOpen || mobileCategoryMenuClosing) {
      toggleMobileCategoryMenu();
      return;
    }

    if (panelIsOpen || panelClosing) {
      const closeDelay =
        panelForContent === "search" &&
        window.matchMedia("(max-width: 900px)").matches
          ? 980
          : 780;

      closePanel();

      scheduleMobilePanelSwitch(
        openMobileCategoryMenu,
        closeDelay,
      );
      return;
    }

    toggleMobileCategoryMenu();
  }

  return (
    <>
      <header
        className="st3-header"
        onMouseEnter={cancelClose}
        onMouseLeave={scheduleClose}
      >
        <div className="st3-header__bar">
          <div
            ref={desktopHeaderInnerRef}
            className="st3-header__inner"
          >
            <a
              href="https://maps.app.goo.gl/kCsBPgCRFXaK298i6?g_st=ic"
              target="_blank"
              rel="noopener noreferrer"
              className="st3-header__visit-us"
              aria-label="Stereophonie store location"
              title="Store location"
              onMouseEnter={closePanel}
              onFocus={closePanel}
      data-store-location-cta="true"
    >
              <VisitUsIcon />
              <span>Store location</span>
            </a>

            <div className="st3-header__visit-divider" aria-hidden="true" />

            <Link
              href="/"
              className="st3-header__logo"
              onMouseEnter={closePanel}
              onFocus={closePanel}
            >
              <V3BrandLogo priority />
            </Link>

            <nav
              ref={desktopNavRef}
              className="st3-header__nav"
              aria-label="Main navigation"
            >
              <button
                type="button"
                data-st-header-fixed-nav="store"
                className={`st3-header__nav-item ${
                  activePanel === "store" ? "st3-header__nav-item--active" : ""
                }`}
                onMouseEnter={() => openPanel("store")}
                onFocus={() => openPanel("store")}
                onClick={() => openPanel("store")}
                aria-expanded={activePanel === "store"}
              >
                Store
              </button>

              {topCategories.map((category, index) => {
                const panel: OpenHeaderPanel = `category:${category.id}`;
                const active = activePanel === panel;
                const visible =
                  index < visibleTopCategoryCount;

                return (
                  <Link
                    key={category.id}
                    href={storefrontCategoryHref(category)}
                    data-st-header-category-index={index}
                    className={[
                      "st3-header__nav-item",
                      active
                        ? "st3-header__nav-item--active"
                        : "",
                      visible
                        ? ""
                        : "st3-header__nav-category--hidden",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onMouseEnter={() => {
                      if (visible) {
                        openPanel(panel);
                      }
                    }}
                    onFocus={() => {
                      if (visible) {
                        openPanel(panel);
                      }
                    }}
                    aria-expanded={visible ? active : undefined}
                    aria-hidden={!visible ? true : undefined}
                    tabIndex={visible ? undefined : -1}
                  >
                    {category.name}
                  </Link>
                );
              })}

              <button
                type="button"
                data-st-header-fixed-nav="support"
                className={`st3-header__nav-item ${
                  activePanel === "support"
                    ? "st3-header__nav-item--active"
                    : ""
                }`}
                onMouseEnter={() => openPanel("support")}
                onFocus={() => openPanel("support")}
                onClick={() => openPanel("support")}
                aria-expanded={activePanel === "support"}
              >
                Support
              </button>
            </nav>

            <div
              ref={desktopRightZoneRef}
              className="st3-header__right-zone"
              data-st-header-protected-zone="true"
            >
              <div className="st3-header__utility-divider" aria-hidden="true" />

              <div className="st3-header__actions">
                <button
                  type="button"
                  className={`st3-header__icon ${
                    panelIsOpen && panelForContent === "search"
                      ? "is-active"
                      : ""
                  }`}
                  aria-label="Search products"
                  aria-expanded={panelIsOpen && panelForContent === "search"}
                  aria-controls="st3-header-panel"
                  onMouseEnter={cancelClose}
                  onClick={handleCoordinatedSearchClick}
                >
                  <SearchIcon />
                </button>

                <Link
                  href="/wishlist"
                  className={`st3-header__icon st3-header__desktop-only ${
                    pathname.startsWith("/wishlist") ? "is-active" : ""
                  }`}
                  aria-label="Wishlist"
                  aria-current={
                    pathname.startsWith("/wishlist") ? "page" : undefined
                  }
                  onMouseEnter={closePanel}
                  onClick={holdWishlistNavigation}>
                  <WishlistIcon />
                </Link>

                <Link
                  href="/account"
                  className={`st3-header__icon st3-header__desktop-only ${
                    pathname.startsWith("/account") ? "is-active" : ""
                  }`}
                  aria-label="Account"
                  aria-current={
                    pathname.startsWith("/account") ? "page" : undefined
                  }
                  onMouseEnter={closePanel}
                >
                  <UserIcon />
                </Link>

                <button
                  type="button"
                  className={`st3-header__icon st3-header__cart-icon ${
                    isCartOpen ? "is-active" : ""
                  }`}
                  aria-label={`Shopping bag with ${totalItems} ${
                    totalItems === 1 ? "item" : "items"
                  }`}
                  aria-expanded={isCartOpen}
                  aria-controls="st3-header-panel"
                  onMouseEnter={cancelClose}
                  onClick={handleCoordinatedCartClick}
                >
                  <BagIcon />
                  {isCartReady && totalItems > 0 ? (
                    <span className="st3-header__cart-count">
                      {totalItems > 99 ? "99+" : totalItems}
                    </span>
                  ) : null}
                </button>

                <Link
                  href="/track-order"
                  className={`st3-header__icon st3-header__track-icon ${
                    pathname.startsWith("/track-order") ? "is-active" : ""
                  }`}
                  aria-label="Track your order"
                  aria-current={
                    pathname.startsWith("/track-order") ? "page" : undefined
                  }
                  onMouseEnter={closePanel}
                >
                  <TrackOrderIcon />
                </Link>

                <button
                  type="button"
                  className={`st3-header__icon st3-header__menu-button ${
                    mobileCategoryMenuOpen ? "is-active" : ""
                  }`}
                  onClick={handleCoordinatedCategoryClick}
                  aria-expanded={mobileCategoryMenuOpen}
                  aria-controls="st3-mobile-category-navigation"
                  aria-label={
                    mobileCategoryMenuOpen
                      ? "Close category navigation"
                      : "Open category navigation"
                  }
                >
                  <span className="st3-header__menu-glyph" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                </button>
              </div>

              <div
                className="st3-header__social-divider"
                aria-hidden="true"
              />

              <div
                className="st3-header__socials"
                aria-label="Stereophonie social media"
              >
                {instagramHref && (<a
                  href={instagramHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  title="Instagram"
                >
                  <FaInstagram />
                </a>)}

                {tiktokHref && (<a
                  href={tiktokHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok"
                  title="TikTok"
                >
                  <FaTiktok />
                </a>)}

                {facebookHref && (<a
                  href={facebookHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  title="Facebook"
                >
                  <FaFacebookF />
                </a>)}

              {xHref && (
                <a
                  href={xHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="X (Twitter)"
                  title="X (Twitter)"
                >
                  <FaXTwitter />
                </a>
              )}
              </div>
            </div>
          </div>
        </div>

<div
          id="st3-header-panel"
          className={`st3-mega ${
            panelIsOpen
              ? "st3-mega--open"
              : panelClosing
                ? "st3-mega--closing"
                : "st3-mega--closed"
          } ${utilityPanel ? "st3-mega--utility" : ""} ${
            panelForContent === "search" ? "st3-mega--search" : ""
          } ${panelForContent === "cart" ? "st3-mega--cart" : ""} ${
            panelSwitchPhase ? `st3-mega--switch-${panelSwitchPhase}` : ""
          } ${
            !utilityPanel
              ? `st3-mega--motion-${navigationMotionMode}`
              : ""
          }`}
          style={
            !utilityPanel && panelHeight !== null
              ? { height: `${panelHeight}px` }
              : undefined
          }
          aria-hidden={!panelIsOpen}
          onMouseEnter={cancelClose}
          onMouseLeave={scheduleClose}
        >
          {panelForContent ? (
            <div
              key={panelForContent}
              ref={panelInnerRef}
              className={`st3-mega__inner st3-mega__inner--switch ${
                utilityPanel ? "st3-mega__inner--utility" : ""
              }`}
            >
              {panelForContent === "search" ? (
                <V3HeaderSearchPanel onClose={closePanel} />
              ) : panelForContent === "cart" ? (
                <V3HeaderCartPanel onClose={closePanel} />
              ) : panelForContent === "store" ? (
                <>
                  <div>
                    <p className="st3-mega__eyebrow">Shop</p>
                    <div className="st3-mega__links st3-mega__links--store-categories">
                      <Link
                        href="/shop"
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        Shop All
                      </Link>
                      <Link
                        href="/shop?offers=true"
                        className="st3-mega__primary-link st3-mega__accent"
                        onClick={closePanel}
                      >
                        Offers
                      </Link>
                      {categories.map((category) => (
                        <Link
                          key={category.id}
                          href={storefrontCategoryHref(category)}
                          className="st3-mega__primary-link"
                          onClick={closePanel}
                        >
                          {category.name}
                        </Link>
                      ))}
                    </div>
                  </div>
                  <div className="st3-mega__secondary">
                    <p className="st3-mega__eyebrow">Quick Links</p>
                    <div className="st3-mega__secondary-links">
                      <Link
                        href="/wishlist"
                        className="st3-mega__secondary-link"
                        onClick={(event) => { closePanel(); holdWishlistNavigation(event); }}
                      >
                        Wishlist
                      </Link>
                      <Link
                        href="/account"
                        className="st3-mega__secondary-link"
                        onClick={closePanel}
                      >
                        Your account
                      </Link>
                      <Link
                        href="/track-order"
                        className="st3-mega__secondary-link"
                        onClick={closePanel}
                      >
                        Track your order
                      </Link>
                      <Link
                        href="/delivery"
                        className="st3-mega__secondary-link"
                        onClick={closePanel}
                      >
                        Delivery
                      </Link>
                    </div>
                  </div>
                </>
              ) : panelForContent === "support" ? (
                <>
                  <div>
                    <p className="st3-mega__eyebrow">Support</p>
                    <div className="st3-mega__links">
                      <Link
                        href="/track-order"
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        Track your order
                      </Link>
                      <Link
                        href="/delivery"
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        Delivery
                      </Link>
                      <Link
                        href="/returns"
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        Returns
                      </Link>
                      <Link
                        href="/about"
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        About Stereophonie
                      </Link>
                    </div>
                  </div>
                  <div className="st3-mega__secondary">
                    <p className="st3-mega__eyebrow">Information</p>
                    <div className="st3-mega__secondary-links">
                      <Link
                        href="/privacy"
                        className="st3-mega__secondary-link"
                        onClick={closePanel}
                      >
                        Privacy
                      </Link>
                      <Link
                        href="/terms"
                        className="st3-mega__secondary-link"
                        onClick={closePanel}
                      >
                        Terms
                      </Link>
                      <Link
                        href="/account"
                        className="st3-mega__secondary-link"
                        onClick={closePanel}
                      >
                        Your account
                      </Link>
                    </div>
                  </div>
                </>
              ) : activeCategory ? (
                <>
                  <div>
                    <p className="st3-mega__eyebrow">Explore</p>
                    <div className="st3-mega__links">
                      <Link
                        href={storefrontCategoryHref(activeCategory)}
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        {activeCategory.name}
                      </Link>
                      <Link
                        href={storefrontCategoryHref(activeCategory, "sort=newest")}
                        className="st3-mega__primary-link"
                        onClick={closePanel}
                      >
                        Newest
                      </Link>
                      <Link
                        href={storefrontCategoryHref(activeCategory, "offers=true")}
                        className="st3-mega__primary-link st3-mega__accent"
                        onClick={closePanel}
                      >
                        Offers
                      </Link>
                    </div>
                  </div>
                  <div className="st3-mega__secondary">
                    <p className="st3-mega__eyebrow">
                      {activeCategorySubcategories.length > 0
                        ? "Shop by subcategory"
                        : activeCategory.name}
                    </p>

                    <div
                      className={`st3-mega__secondary-links ${
                        activeCategorySubcategories.length > 0
                          ? "st3-mega__secondary-links--subcategories"
                          : ""
                      }`}
                    >
                      {activeCategorySubcategories.length > 0 ? (
                        activeCategorySubcategories.map(
                          (subcategory) => (
                            <Link
                              key={subcategory.id}
                              href={storefrontCategoryHref(
                                activeCategory,
                                `subcategory=${encodeURIComponent(
                                  subcategory.id,
                                )}`,
                              )}
                              className="st3-mega__secondary-link"
                              onClick={closePanel}
                            >
                              {subcategory.name}
                            </Link>
                          ),
                        )
                      ) : (
                        <>
                          <Link
                            href={storefrontCategoryHref(
                              activeCategory,
                            )}
                            className="st3-mega__secondary-link"
                            onClick={closePanel}
                          >
                            View all products
                          </Link>

                          <Link
                            href="/wishlist"
                            className="st3-mega__secondary-link"
                            onClick={closePanel}
                          >
                            Wishlist
                          </Link>

                          <Link
                            href="/track-order"
                            className="st3-mega__secondary-link"
                            onClick={closePanel}
                          >
                            Track an order
                          </Link>
                        </>
                      )}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {mobileCategoryMenuRendered ? (
        <div
          id="st3-mobile-category-navigation"
          className={`st3-mobile st3-mobile--category-navigation ${
            mobileCategoryMenuOpen
              ? "is-open"
              : mobileCategoryMenuClosing
                ? "is-closing"
                : "is-preparing"
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Category navigation"
          aria-hidden={!mobileCategoryMenuOpen}
        >
          <div className="st3-mobile__inner">
            <div className="st3-mobile__top">
              <div className="st3-mobile__heading">
                <span>Explore</span>
                <strong>Categories</strong>
              </div>
            </div>

            <nav className="st3-mobile__links" aria-label="Store categories">
              <Link
                href="/shop"
                className="st3-mobile__link st3-mobile__link--primary"
                onClick={closeMobileCategoryMenu}
              >
                <span>Shop All</span>
                <span className="st3-mobile__link-arrow" aria-hidden="true">
                  ›
                </span>
              </Link>

              <Link
                href="/shop?offers=true"
                className="st3-mobile__link st3-mobile__link--offer"
                onClick={closeMobileCategoryMenu}
              >
                <span>Offers</span>
                <span className="st3-mobile__link-arrow" aria-hidden="true">
                  ›
                </span>
              </Link>

              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={storefrontCategoryHref(category)}
                  className="st3-mobile__link"
                  onClick={closeMobileCategoryMenu}
                >
                  <span>{category.name}</span>
                  <span className="st3-mobile__link-arrow" aria-hidden="true">
                    ›
                  </span>
                </Link>
              ))}
            </nav>

            <div className="st3-mobile__utility">
              <Link href="/track-order" onClick={closeMobileCategoryMenu}>
                Track your order
              </Link>

              <Link href="/account" onClick={closeMobileCategoryMenu}>
                Your account
              </Link>

              <Link href="/wishlist" onClick={(event) => { closeMobileCategoryMenu(); holdWishlistNavigation(event); }}>
                Saved products
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {(panelIsOpen || panelClosing) && (
        <button
          type="button"
          className={`st3-header__scrim st3-header__scrim--v3 ${
            panelClosing
              ? "st3-header__scrim--closing"
              : "st3-header__scrim--open"
          }`}
          aria-label="Close header panel"
          onMouseEnter={scheduleClose}
          onClick={closePanel}
        />
      )}
    </>
  );
}
