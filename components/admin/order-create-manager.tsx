"use client";

import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Gift,
  Loader2,
  Mail,
  MapPin,
  Minus,
  Package,
  Phone,
  Plus,
  Search,
  Store,
  Truck,
  UserRound,
  UserRoundPlus,
  X,
} from "lucide-react";
import Link from "next/link";
import OrderProductPhoto from "@/app/admin/orders/[id]/order-product-photo";
import { loadCreateOrderProductPhotos } from "@/app/admin/orders/new/product-photo-action";
import { useRouter } from "next/navigation";

import { createAdminOrder, previewAdminOrderCoupon } from "@/app/admin/orders/new/actions";
import ProductActionNotice from "@/components/admin/products/product-action-notice";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";

export type AdminCreateOrderAddress = {
  id: string;
  label: string;
  country: string;
  city: string;
  area: string;
  addressLine: string;
  building: string;
  floor: string;
  apartment: string;
  landmark: string;
  deliveryInstructions: string;
  isDefault: boolean;
};

export type AdminCreateOrderCustomer = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  addresses: AdminCreateOrderAddress[];
};

export type AdminCreateOrderVariant = {
  id: string;
  name: string;
  size: string;
  sku: string;
  barcode: string;
  regularPrice: number;
  salePrice: number | null;
  stockQuantity: number;
  availabilityStatus: string;
};

export type AdminCreateOrderProduct = {
  id: string;
  name: string;
  slug: string;
  variants: AdminCreateOrderVariant[];
};

type Props = {
  customers: AdminCreateOrderCustomer[];
  products: AdminCreateOrderProduct[];
  loadingWarnings: string[];
};

type AppliedAdminCoupon = {
  code: string;
  fingerprint: string;
  discountType: "percentage" | "fixed";
  discountValue: number;
  discountAmount: number;
};

type Step = 1 | 2 | 3 | 4;

type CustomerMode =
  | "existing"
  | "guest";

type FulfillmentMethod =
  | "pickup"
  | "delivery";

type PaymentStatus =
  | "unpaid"
  | "paid";

type CartLine = {
  productId: string;
  productName: string;
  variant: AdminCreateOrderVariant;
  quantity: number;
};

const GUEST_CALLING_CODES = [
  ["Lebanon", "+961"], ["United States / Canada", "+1"],
  ["United Kingdom", "+44"], ["France", "+33"],
  ["United Arab Emirates", "+971"], ["Saudi Arabia", "+966"],
  ["Qatar", "+974"], ["Kuwait", "+965"], ["Bahrain", "+973"],
  ["Oman", "+968"], ["Jordan", "+962"], ["Egypt", "+20"],
  ["Syria", "+963"], ["Iraq", "+964"], ["Turkey", "+90"],
  ["Cyprus", "+357"], ["Greece", "+30"], ["Italy", "+39"],
  ["Germany", "+49"], ["Spain", "+34"], ["Portugal", "+351"],
  ["Switzerland", "+41"], ["Belgium", "+32"],
  ["Netherlands", "+31"], ["Sweden", "+46"],
  ["Norway", "+47"], ["Denmark", "+45"],
  ["Australia", "+61"], ["New Zealand", "+64"],
  ["India", "+91"], ["Pakistan", "+92"],
  ["Bangladesh", "+880"], ["China", "+86"],
  ["Japan", "+81"], ["South Korea", "+82"],
  ["Brazil", "+55"], ["Mexico", "+52"],
  ["South Africa", "+27"], ["Nigeria", "+234"],
  ["Morocco", "+212"], ["Tunisia", "+216"],
] as const;

type GuestCustomer = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
};

type ManualAddress = {
  city: string;
  area: string;
  addressLine: string;
  building: string;
  floor: string;
  apartment: string;
  notes: string;
};

const STEP_LABELS: {
  value: Step;
  label: string;
}[] = [
  {
    value: 1,
    label: "Customer",
  },
  {
    value: 2,
    label: "Products",
  },
  {
    value: 3,
    label: "Order details",
  },
  {
    value: 4,
    label: "Review",
  },
];

const STEP_HINTS = [
  "Identify the buyer",
  "Build the cart",
  "Delivery and payment",
  "Verify and create",
] as const;

function normalize(
  value: string,
) {
  return value
    .trim()
    .toLowerCase();
}

/* ST ADMIN CREATE ORDER V54 SEARCH AND PHOTO RELIABILITY
 * Product-only search normalization, common terminology, and typo tolerance.
 * No external search service, database mutation, or extra UI dependencies.
 */
function normalizeOrderProductSearch(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ORDER_PRODUCT_ALIASES: readonly (readonly string[])[] = [
  ["earbuds", "earbud", "earphones", "earphone", "earpods", "earpod", "in ear", "inear"],
  ["headphones", "headphone", "headsets", "headset", "over ear", "overear"],
  ["phone", "phones", "smartphone", "smartphones", "mobile", "cellphone"],
  ["laptop", "laptops", "notebook", "notebooks", "macbook"],
  ["charger", "chargers", "charging", "adapter", "adaptor"],
  ["powerbank", "power bank", "portable battery", "battery bank"],
  ["cable", "cables", "cord", "cords", "wire", "wires"],
  ["case", "cases", "cover", "covers", "protector", "protection"],
  ["speaker", "speakers", "soundbox", "sound bar", "soundbar"],
  ["watch", "watches", "smartwatch", "smart watch"],
  ["keyboard", "keyboards", "keypad"],
  ["mouse", "mice"],
  ["printer", "printers", "printing"],
  ["screen", "display", "monitor", "monitors"],
  ["usb c", "usbc", "type c", "typec"],
  ["ps5", "playstation 5", "playstation5"],
  ["ps4", "playstation 4", "playstation4"],
  ["wireless", "bluetooth"],
];

function orderProductAlternatives(token: string): string[] {
  const result = new Set<string>([token]);
  for (const aliases of ORDER_PRODUCT_ALIASES) {
    if (aliases.includes(token)) {
      for (const alias of aliases) result.add(alias);
    }
  }
  return [...result];
}

function orderProductNearWord(query: string, word: string): boolean {
  if (query.length < 5 || word.length < 4 || query[0] !== word[0]) return false;
  const limit = query.length >= 8 ? 2 : 1;
  if (Math.abs(query.length - word.length) > limit) return false;
  let previous = Array.from({ length: word.length + 1 }, (_, i) => i);
  for (let i = 1; i <= query.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= word.length; j += 1) {
      current[j] = Math.min(
        current[j - 1] + 1,
        previous[j] + 1,
        previous[j - 1] + (query[i - 1] === word[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[word.length] <= limit;
}

function orderProductTokenScore(
  token: string,
  name: string,
  configuration: string,
  codes: string,
): number {
  const words = `${name} ${configuration}`.split(" ").filter(Boolean);
  const compactCodes = codes.replace(/\s+/g, "");
  let score = 0;
  for (const alternate of orderProductAlternatives(token)) {
    const compactAlternate = alternate.replace(/\s+/g, "");
    if (compactAlternate.length > 1 && compactCodes.includes(compactAlternate)) {
      score = Math.max(score, 26);
    }
    if (name === alternate) score = Math.max(score, 24);
    else if (name.startsWith(alternate + " ")) score = Math.max(score, 18);
    else if (name.includes(alternate)) score = Math.max(score, 13);
    if (configuration.includes(alternate)) score = Math.max(score, 9);
    if (words.some((word) => word.startsWith(alternate))) score = Math.max(score, 8);
    if (score === 0 && words.some((word) => orderProductNearWord(alternate, word))) {
      score = 4;
    }
  }
  return score;
}

function money(
  value: number,
) {
  return `$${value.toFixed(2)}`;
}

function customerName(
  customer: AdminCreateOrderCustomer,
) {
  return (
    `${customer.firstName} ${customer.lastName}`.trim() ||
    customer.email
  );
}

function variantPrice(
  variant: AdminCreateOrderVariant,
) {
  return (
    variant.salePrice ??
    variant.regularPrice
  );
}

function emailLooksValid(
  value: string,
) {
  const email =
    value.trim();

  return (
    email.includes("@") &&
    email.includes(".")
  );
}

export default function OrderCreateManager({
  customers,
  products,
  loadingWarnings,
}: Props) {
  const rootRef =
    useRef<HTMLElement | null>(
      null,
    );

  const router =
    useRouter();

  const [
    isSubmitting,
    startSubmitTransition,
  ] =
    useTransition();

  const [
    step,
    setStep,
  ] =
    useState<Step>(1);

  const [
    maxStep,
    setMaxStep,
  ] =
    useState<number>(1);

  // ST CREATE ORDER V21 RELIABILITY: trigger a fresh notice even for repeated errors.
  const [formError, setFormErrorValue] = useState("");
  const [formErrorNonce, setFormErrorNonce] = useState(0);

  function setFormError(message: string) {
    setFormErrorValue(message);
    if (message) {
      setFormErrorNonce((previous) => previous + 1);
    }
  }

  const [
    customerMode,
    setCustomerMode,
  ] =
    useState<CustomerMode>(
      "existing",
    );

  const [
    customerQuery,
    setCustomerQuery,
  ] = useState<string>("");

  const [
    selectedCustomerId,
    setSelectedCustomerId,
  ] =
    useState<string | null>(
      null,
    );

  const [
    guestCustomer,
    setGuestCustomer,
  ] =
    useState<GuestCustomer>({
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
    });

  const [guestCountryCode, setGuestCountryCode] = useState("+961");
  const [guestCustomCallingCode, setGuestCustomCallingCode] = useState("+");
  const [guestLocalPhone, setGuestLocalPhone] = useState("");
  const activeGuestCallingCode = guestCountryCode === "custom"
    ? guestCustomCallingCode : guestCountryCode;

  const [
    productQuery,
    setProductQuery,
  ] = useState<string>("");

  const [visibleProductCount, setVisibleProductCount] = useState(80);
  const productResultsRef = useRef<HTMLDivElement | null>(null);

  const [
    cartLines,
    setCartLines,
  ] =
    useState<CartLine[]>(
      [],
    );

  const [
    fulfillment,
    setFulfillment,
  ] =
    useState<FulfillmentMethod>(
      "pickup",
    );

  const [
    paymentStatus,
    setPaymentStatus,
  ] =
    useState<PaymentStatus>(
      "unpaid",
    );

  const [
    giftWrapping,
    setGiftWrapping,
  ] =
    useState(false);

  const [
    couponCode,
    setCouponCode,
  ] = useState<string>("");

  const [appliedCoupon, setAppliedCoupon] = useState<AppliedAdminCoupon | null>(null);
  const [couponFeedback, setCouponFeedback] = useState("");
  const [isCheckingCoupon, startCouponCheck] = useTransition();
  const [addressDetailsOpen, setAddressDetailsOpen] = useState(false);

  const [
    selectedAddressId,
    setSelectedAddressId,
  ] =
    useState<string | null>(
      null,
    );

  const [
    useManualAddress,
    setUseManualAddress,
  ] =
    useState(false);

  const [manualAddressExpanded, setManualAddressExpanded] = useState(false);

  const [
    manualAddress,
    setManualAddress,
  ] =
    useState<ManualAddress>({
      city: "",
      area: "",
      addressLine: "",
      building: "",
      floor: "",
      apartment: "",
      notes: "",
    });

  const selectedCustomer =
    useMemo(
      () =>
        customers.find(
          (customer) =>
            customer.id ===
            selectedCustomerId,
        ) ?? null,
      [
        customers,
        selectedCustomerId,
      ],
    );

  const selectedAddress =
    useMemo(
      () =>
        selectedCustomer?.addresses.find(
          (address) =>
            address.id ===
            selectedAddressId,
        ) ?? null,
      [
        selectedCustomer,
        selectedAddressId,
      ],
    );

  // Render large customer lists progressively; search still covers ALL users.
  const [visibleCustomerCount, setVisibleCustomerCount] = useState(80);

  const customerMatches =
    useMemo(() => {
      const query =
        normalize(
          customerQuery ?? "",
        );

      if (!query) {
        return customers;
      }

      return customers
        .filter(
          (customer) =>
            normalize(
              [
                customer.firstName,
                customer.lastName,
                customer.email,
                customer.phone,
              ].join(" "),
            ).includes(query),
        );
    }, [
      customers,
      customerQuery,
    ]);

  const productMatches = useMemo(() => {
    const rows = products.flatMap((product) =>
      product.variants.map((variant) => ({ product, variant })),
    );
    const query = normalizeOrderProductSearch(productQuery ?? "");
    if (!query) return rows;

    const tokens = query.split(" ").filter((part) => part.length > 1 || /\d/.test(part));
    if (tokens.length === 0) tokens.push(query);

    const results = rows
      .map((row, index) => {
        const name = normalizeOrderProductSearch(row.product.name);
        const configuration = normalizeOrderProductSearch(
          `${row.variant.name} ${row.variant.size}`,
        );
        const codes = normalizeOrderProductSearch(
          `${row.product.slug} ${row.variant.sku} ${row.variant.barcode}`,
        );
        const scores = tokens.map((token) =>
          orderProductTokenScore(token, name, configuration, codes),
        );
        const covered = scores.filter((score) => score > 0).length;
        const fullPhraseBonus = name.includes(query) ? 40 : 0;
        const configurationBonus = configuration.includes(query) ? 20 : 0;
        return {
          row,
          index,
          covered,
          rank: scores.reduce((sum, score) => sum + score, 0)
            + fullPhraseBonus + configurationBonus,
        };
      })
      .filter((entry) => entry.covered > 0);

    results.sort((a, b) =>
      b.covered - a.covered || b.rank - a.rank || a.index - b.index,
    );
    return results.map(({ row }) => row);
  }, [products, productQuery]);

  // ST ADMIN CREATE ORDER V53 STEP 02 PHOTOS ONLY
  // Fetch only currently rendered Step 02 configurations; never delay Step 01.
  const [photoByVariantId, setPhotoByVariantId] =
    useState<Record<string, string | null>>({});
  const requestedPhotoIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (step !== 1 && step !== 2) return;
    const waiting = productMatches
      .slice(0, step === 1 ? 80 : visibleProductCount)
      .filter(({ variant }) => !requestedPhotoIds.current.has(variant.id))
      .map(({ product, variant }) => ({
        productId: product.id,
        variantId: variant.id,
      }));
    if (!waiting.length) return;

    for (let index = 0; index < waiting.length; index += 60) {
      const group = waiting.slice(index, index + 60);
      for (const item of group) requestedPhotoIds.current.add(item.variantId);
      void loadCreateOrderProductPhotos(group)
        .then((loaded) => {
          setPhotoByVariantId((current) => ({ ...current, ...loaded }));
        })
        .catch(() => {
          // A failed image request must not leave a permanent loading placeholder.
          setPhotoByVariantId((current) => {
            const next = { ...current };
            for (const item of group) next[item.variantId] = null;
            return next;
          });
        });
    }
  }, [step, productMatches, visibleProductCount]);

  // ST ADMIN CREATE ORDER V55 REVIEW PHOTO AND CLEAN SUMMARY
  // Review uses the existing read-only, per-configuration photo lookup.
  // The Step 01/02 request path and product-selection logic are unchanged.
  useEffect(() => {
    if (step !== 4) return;
    const missing = cartLines
      .filter((line) => !requestedPhotoIds.current.has(line.variant.id))
      .map((line) => ({ productId: line.productId, variantId: line.variant.id }));
    if (missing.length === 0) return;

    for (const item of missing) requestedPhotoIds.current.add(item.variantId);
    void loadCreateOrderProductPhotos(missing)
      .then((loaded) => {
        setPhotoByVariantId((current) => ({ ...current, ...loaded }));
      })
      .catch(() => {
        setPhotoByVariantId((current) => {
          const next = { ...current };
          for (const item of missing) next[item.variantId] = null;
          return next;
        });
      });
  }, [step, cartLines]);

  const itemCount =
    cartLines.reduce(
      (
        total,
        line,
      ) =>
        total +
        line.quantity,
      0,
    );

  const subtotal =
    cartLines.reduce(
      (
        total,
        line,
      ) =>
        total +
        variantPrice(
          line.variant,
        ) *
          line.quantity,
      0,
    );

  // A validated preview only applies to the same customer and exact cart.
  // If the cart/customer changes, Apply must be clicked again.
  const couponFingerprint = JSON.stringify([
    customerMode === "existing" ? selectedCustomer?.email ?? "" : guestCustomer.email.trim().toLowerCase(),
    subtotal.toFixed(2),
    cartLines.map(line => [line.variant.id, line.quantity, variantPrice(line.variant)]),
  ]);
  const activeCoupon = appliedCoupon &&
    appliedCoupon.fingerprint === couponFingerprint &&
    appliedCoupon.code === couponCode.trim().toUpperCase()
      ? appliedCoupon : null;
  const couponDiscount = activeCoupon?.discountAmount ?? 0;

  function scrollToWizard() {
    window.setTimeout(
      () => {
        rootRef.current?.scrollIntoView(
          {
            behavior:
              "smooth",
            block: "start",
          },
        );
      },
      20,
    );
  }

  function moveToStep(
    target: Step,
  ) {
    setFormError("");
    setStep(target);

    setMaxStep(
      (current) =>
        Math.max(
          current,
          target,
        ),
    );

    scrollToWizard();
  }

  function clearSelectedCustomer() {
    setSelectedCustomerId(
      null,
    );

    setSelectedAddressId(
      null,
    );

    setUseManualAddress(
      false,
    );

    setCustomerQuery("");
  }

  function chooseCustomer(
    customer: AdminCreateOrderCustomer,
  ) {
    const defaultAddress =
      customer.addresses.find(
        (address) =>
          address.isDefault,
      ) ??
      customer.addresses[0] ??
      null;

    setAddressDetailsOpen(false);

    setSelectedCustomerId(
      customer.id,
    );

    setSelectedAddressId(
      defaultAddress?.id ??
        null,
    );

    setUseManualAddress(
      customer.addresses.length ===
        0,
    );

    // Customer selection does not modify the search query.

    setFormError("");
  }

  function switchCustomerMode(
    mode: CustomerMode,
  ) {
    setCustomerMode(mode);
    setFormError("");

    if (
      mode === "guest"
    ) {
      clearSelectedCustomer();
    }
  }

  function updateGuest(
    field: keyof GuestCustomer,
    value: string,
  ) {
    setGuestCustomer(
      (current) => ({
        ...current,
        [field]: value,
      }),
    );

    setFormError("");
  }

  function updateAddress(
    field: keyof ManualAddress,
    value: string,
  ) {
    setManualAddress(
      (current) => ({
        ...current,
        [field]: value,
      }),
    );

    setFormError("");
  }

  function addVariant(
    product: AdminCreateOrderProduct,
    variant: AdminCreateOrderVariant,
  ) {
    setCartLines(
      (current) => {
        const existing =
          current.find(
            (line) =>
              line.variant.id ===
              variant.id,
          );

        if (existing) {
          return current.map(
            (line) =>
              line.variant.id ===
              variant.id
                ? {
                    ...line,
                    quantity:
                      Math.min(
                        line.quantity +
                          1,
                        variant.stockQuantity,
                      ),
                  }
                : line,
          );
        }

        return [
          ...current,
          {
            productId:
              product.id,
            productName:
              product.name,
            variant,
            quantity: 1,
          },
        ];
      },
    );

    setFormError("");
  }

  function setQuantity(
    variantId: string,
    nextQuantity: number,
  ) {
    setCartLines(
      (current) =>
        current.flatMap(
          (line) => {
            if (
              line.variant.id !==
              variantId
            ) {
              return [line];
            }

            if (
              nextQuantity <= 0
            ) {
              return [];
            }

            return [
              {
                ...line,
                quantity:
                  Math.min(
                    nextQuantity,
                    line.variant
                      .stockQuantity,
                  ),
              },
            ];
          },
        ),
    );
  }

  function applyCoupon() {
    const code = couponCode.trim().toUpperCase();
    const email = customerMode === "existing"
      ? selectedCustomer?.email ?? ""
      : guestCustomer.email.trim().toLowerCase();

    setCouponFeedback("");
    setAppliedCoupon(null);
    if (!code) { setCouponFeedback("Enter a coupon code."); return; }
    if (!email || !emailLooksValid(email)) {
      setCouponFeedback("Select a customer with a valid email address first.");
      return;
    }
    if (subtotal <= 0) {
      setCouponFeedback("Add products to the order before applying a coupon.");
      return;
    }

    const fingerprint = couponFingerprint;
    startCouponCheck(async () => {
      const result = await previewAdminOrderCoupon({
        code,
        subtotal,
        customerEmail: email,
      });
      if (!result.success) {
        setAppliedCoupon(null);
        setCouponFeedback(result.message);
        return;
      }
      setAppliedCoupon({
        code: result.code.toUpperCase(),
        fingerprint,
        discountType: result.discountType,
        discountValue: result.discountValue,
        discountAmount: result.discountAmount,
      });
      setCouponFeedback("");
      setFormError("");
    });
  }

  function validateCustomer() {
    if (
      customerMode ===
      "existing"
    ) {
      if (
        !selectedCustomer
      ) {
        setFormError(
          "Choose a registered customer before continuing.",
        );

        return false;
      }

      return true;
    }

    if (
      !guestCustomer.firstName.trim() ||
      !guestCustomer.lastName.trim()
    ) {
      setFormError(
        "Enter the guest customer's first and last name.",
      );

      return false;
    }

    if (
      !emailLooksValid(
        guestCustomer.email,
      )
    ) {
      setFormError(
        "Enter a valid customer email address.",
      );

      return false;
    }

    if (
      guestLocalPhone.replace(/\D/g, "").length < 4 ||
      !/^\+\d{1,4}$/.test(activeGuestCallingCode)
    ) {
      setFormError("Enter a valid country code and guest phone number.");
      return false;
    }

    return true;
  }

  function validateProducts() {
    if (
      cartLines.length === 0
    ) {
      setFormError(
        "Add at least one product before continuing.",
      );

      return false;
    }

    return true;
  }

  function deliveryAddressReady() {
    if (
      fulfillment ===
      "pickup"
    ) {
      return true;
    }

    if (
      customerMode ===
        "existing" &&
      !useManualAddress &&
      selectedAddress
    ) {
      return true;
    }

    return Boolean(
      manualAddress.city.trim() &&
        manualAddress.area.trim() &&
        manualAddress.addressLine.trim(),
    );
  }

  function validateDetails() {
    if (
      !deliveryAddressReady()
    ) {
      setFormError(
        "Complete the delivery city, area and street address before continuing.",
      );

      return false;
    }

    if (couponCode.trim() && !activeCoupon) {
      setFormError("Apply the coupon code or clear it before reviewing the order.");
      return false;
    }
    return true;
  }

  function nextStep() {
    setFormError("");

    if (
      step === 1 &&
      !validateCustomer()
    ) {
      return;
    }

    if (
      step === 2 &&
      !validateProducts()
    ) {
      return;
    }

    if (
      step === 3 &&
      !validateDetails()
    ) {
      return;
    }

    if (step < 4) {
      moveToStep(
        (step + 1) as Step,
      );
    }
  }

  function previousStep() {
    if (step > 1) {
      moveToStep(
        (step - 1) as Step,
      );
    }
  }

  function submitOrder() {
    if (couponCode.trim() && !activeCoupon) {
      setStep(3);
      setFormError("Apply the coupon code again, or clear it, before creating this order.");
      return;
    }
    setFormError("");

    startSubmitTransition(
      async () => {
        const result =
          await createAdminOrder({
            customerMode,

            customerUserId:
              customerMode ===
              "existing"
                ? selectedCustomer?.id ??
                  null
                : null,

            guestCustomer:
              customerMode ===
              "guest"
                ? {
                    firstName:
                      guestCustomer.firstName,

                    lastName:
                      guestCustomer.lastName,

                    email:
                      guestCustomer.email,

                    phone:
                      guestCustomer.phone,
                  }
                : undefined,

            fulfillmentMethod:
              fulfillment,

            paymentStatus,

            giftWrappingRequested:
              giftWrapping,

            couponCode: activeCoupon?.code ?? null,

            savedAddressId:
              fulfillment ===
                "delivery" &&
              customerMode ===
                "existing" &&
              !useManualAddress
                ? selectedAddress?.id ??
                  null
                : null,

            manualAddress:
              fulfillment ===
              "delivery"
                ? {
                    city:
                      manualAddress.city,

                    area:
                      manualAddress.area,

                    addressLine:
                      manualAddress.addressLine,

                    building:
                      manualAddress.building,

                    floor:
                      manualAddress.floor,

                    apartment:
                      manualAddress.apartment,

                    notes:
                      manualAddress.notes,
                  }
                : undefined,

            items:
              cartLines.map(
                (line) => ({
                  variantId:
                    line.variant.id,

                  quantity:
                    line.quantity,
                }),
              ),
          });

        if (
          !result.success
        ) {
          setFormError(
            result.message,
          );

          return;
        }

        router.push(
          `/admin/orders/${result.order_id}?created=1`,
        );

        router.refresh();
      },
    );
  }

  const contextHasCustomer =
    customerMode === "existing"
      ? Boolean(
          selectedCustomerId,
        )
      : Boolean(
          guestCustomer.firstName.trim() &&
          guestCustomer.lastName.trim() &&
          guestCustomer.email.trim() &&
          guestLocalPhone.replace(/\D/g, "").length >= 4
        );

  const reviewCustomerName =
    customerMode ===
    "existing"
      ? selectedCustomer
        ? customerName(
            selectedCustomer,
          )
        : ""
      : `${guestCustomer.firstName} ${guestCustomer.lastName}`.trim();

  const reviewEmail =
    customerMode ===
    "existing"
      ? selectedCustomer?.email ??
        ""
      : guestCustomer.email;

  const reviewPhone =
    customerMode ===
    "existing"
      ? selectedCustomer?.phone ??
        ""
      : guestCustomer.phone;

  const reviewAddress =
    fulfillment ===
    "pickup"
      ? "Stereophonie Store - Pickup"
      : customerMode ===
          "existing" &&
        !useManualAddress &&
        selectedAddress
        ? [
            selectedAddress.city,
            selectedAddress.area,
            selectedAddress.addressLine,
            selectedAddress.building,
          ]
            .filter(Boolean)
            .join(", ")
        : [
            manualAddress.city,
            manualAddress.area,
            manualAddress.addressLine,
            manualAddress.building,
          ]
            .filter(Boolean)
            .join(", ");

  // ST CREATE ORDER V22 VISUAL REFINEMENTS: notice sits on the gray page,
  // outside the white workflow surface; the original notice is reused.
  return (
    <>
      {formError ? (
        <ProductActionNotice
          key={`create-order-error-${formErrorNonce}`}
          variant="error"
          title={step === 4 ? "Order not created" : "Action required"}
          message={formError}
          onDismiss={() => setFormErrorValue("")}
        />
      ) : null}
      <section
        ref={rootRef}
        id="st-admin-order-create-v3"
        className="st-admin-order-create-v2"
        aria-label="Create customer order"
      >
      {loadingWarnings.length >
      0 ? (
        <div className="st-admin-order-create-v2__warning">
          {loadingWarnings.map(
            (warning) => (
              <span key={warning}>
                {warning}
              </span>
            ),
          )}
        </div>
      ) : null}

      <header className="st-admin-order-create-v4__flow-header">
        <div className="st-admin-order-create-v4__flow-intro">
          <div className="st-admin-order-create-v4__flow-heading">
            <span className="st-admin-order-create-v4__eyebrow">
              ORDER WORKFLOW
            </span>
            <h2>Create a new order</h2>
            <p>
              Select a customer, build the cart, arrange fulfilment,
              then confirm the order.
            </p>
          </div>
        </div>

        <nav
          className="st-admin-order-create-v4__navigation"
          aria-label="Order creation steps"
        >
          <ol className="st-admin-order-create-v4__steps">
            {STEP_LABELS.map((item, index) => {
              const completed = item.value < step;
              const active = item.value === step;
              const accessible = item.value <= maxStep;

              return (
                <li key={item.value}>
                  <button
                    type="button"
                    className={[
                      "st-admin-order-create-v4__step-button",
                      active ? "is-active" : "",
                      completed ? "is-complete" : "",
                    ].filter(Boolean).join(" ")}
                    aria-current={active ? "step" : undefined}
                    disabled={!accessible}
                    onClick={() => {
                      if (accessible) {
                        moveToStep(item.value);
                      }
                    }}
                  >
                    <span className="st-admin-order-create-v4__step-number">
                      {completed ? (
                        <Check aria-hidden="true" />
                      ) : (
                        String(item.value).padStart(2, "0")
                      )}
                    </span>
                    <span className="st-admin-order-create-v4__step-copy">
                      <strong>{item.label}</strong>
                      <small>{STEP_HINTS[index]}</small>
                    </span>
                    {completed ? (
                      <span className="st-admin-order-create-v4__done">
                        Done
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>

          <div
            className="st-admin-order-create-v5__current-step"
            aria-label={`Current step ${step} of 4`}
          >
            <span>CURRENT</span>
            <strong>
              {String(step).padStart(2, "0")}
              <small>/04</small>
            </strong>
            <em>{STEP_LABELS[step - 1].label}</em>
          </div>
        </nav>

        <div
          className="st-admin-order-create-v4__progress-bar"
          role="progressbar"
          aria-label="Order workflow progress"
          aria-valuemin={0}
          aria-valuemax={4}
          aria-valuenow={step}
        >
          <span style={{ width: `${step * 25}%` }} />
        </div>
      </header>

      <div className={[
          "st-admin-order-create-v4__workspace",
          step === 4 ? "is-review" : "",
        ].filter(Boolean).join(" ")}>
        <div className="st-admin-order-create-v4__primary">
      <div
        key={step}
        className="st-admin-order-create-v2__stage"
      >
        {step === 1 ? (
          <div className="st-admin-order-create-v2__step">
            <div className="st-admin-order-create-v2__step-head">
              <div>
                <strong>
                  Customer
                </strong>

                <span>
                  Choose a registered
                  customer or enter a
                  guest customer
                  manually.
                </span>
              </div>

              <UserRound
                aria-hidden="true"
              />
            </div>

            <div className="st-admin-order-create-v2__customer-tabs">
              <button
                type="button"
                className={
                  customerMode ===
                  "existing"
                    ? "is-active"
                    : undefined
                }
                onClick={() =>
                  switchCustomerMode(
                    "existing",
                  )
                }
              >
                <UserRound
                  aria-hidden="true"
                />
                <span>
                  Existing customer
                </span>
              </button>

              <button
                type="button"
                className={
                  customerMode ===
                  "guest"
                    ? "is-active"
                    : undefined
                }
                onClick={() =>
                  switchCustomerMode(
                    "guest",
                  )
                }
              >
                <UserRoundPlus
                  aria-hidden="true"
                />
                <span>
                  Guest customer
                </span>
              </button>
            </div>

            {customerMode ===
            "existing" ? (
              <div className="st-admin-order-create-v2__customer-picker">
                <label className="st-admin-order-create-v2__search-control">
                  <Search
                    aria-hidden="true"
                  />

                  <input
                    id="st-admin-create-order-customer-search-input"
                    type="text"
                    value={
                      customerQuery ??
                      ""
                    }
                    onChange={(
                      event,
                    ) => {
                      const value =
                        event.currentTarget
                          .value ??
                        "";

                      setCustomerQuery(
                        value,
                      );
                      setVisibleCustomerCount(80);

                      // Keep the selected customer while searching.

                      setFormError(
                        "",
                      );
                    }}
                    placeholder="Search customer by name, email or phone"
                    autoComplete="off"
                    spellCheck={false}
                  />

                  {customerQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerQuery("");
                        setVisibleCustomerCount(80);
                      }}
                      aria-label="Clear customer search"
                    >
                      <X
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                </label>

                {selectedCustomer ? (
                  <div className="st-admin-order-create-v2__chosen-customer">
                    <span className="st-admin-order-create-v2__customer-mark">
                      <CheckCircle2
                        aria-hidden="true"
                      />
                    </span>

                    <div>
                      <strong>
                        {customerName(
                          selectedCustomer,
                        )}
                      </strong>

                      <span>
                        {
                          selectedCustomer.email
                        }
                      </span>

                      {selectedCustomer.phone ? (
                        <small>
                          {
                            selectedCustomer.phone
                          }
                        </small>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={
                        clearSelectedCustomer
                      }
                    >
                      Change
                    </button>
                  </div>
                ) : (
                <div
                    className="st-admin-order-create-v2__customer-results"
                    onScroll={(event) => {
                      const list = event.currentTarget;
                      if (
                        list.scrollTop + list.clientHeight >=
                        list.scrollHeight - 120
                      ) {
                        setVisibleCustomerCount((count) =>
                          Math.min(count + 80, customerMatches.length),
                        );
                      }
                    }}
                  >
                    {customerMatches.length >
                    0 ? (
                      customerMatches.slice(0, visibleCustomerCount).map(
                        (
                          customer,
                        ) => (
                          <button
                            type="button"
                            key={
                              customer.id
                            }
                            onClick={() =>
                              chooseCustomer(
                                customer,
                              )
                            }
                          >
                            <span className="st-admin-order-create-v2__customer-avatar">
                              <UserRound
                                aria-hidden="true"
                              />
                            </span>

                            <span className="st-admin-order-create-v2__customer-identity">
                              <strong>
                                {customerName(
                                  customer,
                                )}
                              </strong>

                              <small>
                                {
                                  customer.email
                                }
                              </small>
                            </span>

                            <span className="st-admin-order-create-v2__customer-phone">
                              {customer.phone ||
                                "No phone"}
                            </span>
                          </button>
                        ),
                      )
                    ) : (
                      <div className="st-admin-order-create-v2__empty">
                        No registered
                        customer matches
                        this search.
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="st-admin-order-create-v2__guest-form">
                <label>
                  <span>
                    First name
                  </span>

                  <div className="st-admin-order-create-v2__field">
                    <input
                      type="text"
                      value={
                        guestCustomer.firstName ??
                        ""
                      }
                      onChange={(
                        event,
                      ) =>
                        updateGuest(
                          "firstName",
                          event
                            .currentTarget
                            .value ??
                            "",
                        )
                      }
                      placeholder="First name"
                      autoComplete="given-name"
                    />
                  </div>
                </label>

                <label>
                  <span>
                    Last name
                  </span>

                  <div className="st-admin-order-create-v2__field">
                    <input
                      type="text"
                      value={
                        guestCustomer.lastName ??
                        ""
                      }
                      onChange={(
                        event,
                      ) =>
                        updateGuest(
                          "lastName",
                          event
                            .currentTarget
                            .value ??
                            "",
                        )
                      }
                      placeholder="Last name"
                      autoComplete="family-name"
                    />
                  </div>
                </label>

                <label>
                  <span>
                    Email address
                  </span>

                  <div className="st-admin-order-create-v2__field has-icon">
                    <Mail
                      aria-hidden="true"
                    />

                    <input
                      type="email"
                      value={
                        guestCustomer.email ??
                        ""
                      }
                      onChange={(
                        event,
                      ) =>
                        updateGuest(
                          "email",
                          event
                            .currentTarget
                            .value ??
                            "",
                        )
                      }
                      placeholder="customer@example.com"
                      autoComplete="email"
                    />
                  </div>
                </label>

                <div className="st-admin-order-create-v7__phone-field">
                  <span>Phone number</span>
                  <div className="st-admin-order-create-v7__phone-control">
                    <Phone aria-hidden="true" />
                    <select
                      aria-label="Phone country calling code"
                      value={guestCountryCode}
                      onChange={(event) => {
                        const code = event.currentTarget.value;
                        setGuestCountryCode(code);
                        const prefix = code === "custom" ? guestCustomCallingCode : code;
                        updateGuest("phone", `${prefix} ${guestLocalPhone}`.trim());
                      }}
                    >
                      {GUEST_CALLING_CODES.map(([country, code]) => (
                        <option key={country} value={code}>
                          {country} ({code})
                        </option>
                      ))}
                      <option value="custom">Other country code…</option>
                    </select>
                    {guestCountryCode === "custom" ? (
                      <input
                        className="st-admin-order-create-v7__custom-code"
                        type="tel"
                        aria-label="Custom international calling code"
                        value={guestCustomCallingCode}
                        onChange={(event) => {
                          const code = event.currentTarget.value;
                          setGuestCustomCallingCode(code);
                          updateGuest("phone", `${code} ${guestLocalPhone}`.trim());
                        }}
                        placeholder="+000"
                        inputMode="tel"
                      />
                    ) : null}
                    <input
                      className="st-admin-order-create-v7__national-phone"
                      type="tel"
                      aria-label="Guest phone number without country code"
                      value={guestLocalPhone}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setGuestLocalPhone(value);
                        updateGuest("phone", `${activeGuestCallingCode} ${value}`.trim());
                      }}
                      placeholder="Phone number"
                      autoComplete="tel-national"
                      inputMode="tel"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="st-admin-order-create-v2__step">
            <div className="st-admin-order-create-v2__step-head">
              <div>
                <strong>
                  Products
                </strong>

                <span>
                  Search the live
                  catalogue and add the
                  exact configurations
                  the customer wants.
                </span>
              </div>

              <Package
                aria-hidden="true"
              />
            </div>

            <div className="st-admin-order-create-v2__products-layout">
              <div className="st-admin-order-create-v2__product-picker">
                <label className="st-admin-order-create-v2__search-control">
                  <Search
                    aria-hidden="true"
                  />

                  <input
                    id="st-admin-create-order-product-search-input"
                    type="text"
                    value={
                      productQuery ??
                      ""
                    }
                    onChange={(
                      event,
                    ) => {
                      setProductQuery(event.currentTarget.value ?? "");
                      setVisibleProductCount(80);
                      if (productResultsRef.current) {
                        productResultsRef.current.scrollTop = 0;
                      }

                      setFormError(
                        "",
                      );
                    }}
                    placeholder="Search product, configuration, SKU or barcode"
                    autoComplete="off"
                    spellCheck={false}
                  />

                  {productQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setProductQuery("");
                        setVisibleProductCount(80);
                        if (productResultsRef.current) productResultsRef.current.scrollTop = 0;
                      }}
                      aria-label="Clear product search"
                    >
                      <X
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                </label>

                <div
                  ref={productResultsRef}
                  className={`st-admin-order-create-v2__product-results${
                    productMatches.length === 0 ? " st-admin-order-create-v54__results-empty" : ""
                  }`}
                  onScroll={(event) => {
                    const list = event.currentTarget;
                    if (list.scrollTop + list.clientHeight >= list.scrollHeight - 160) {
                      setVisibleProductCount((count) =>
                        Math.min(count + 80, productMatches.length),
                      );
                    }
                  }}
                >
                  {productMatches.length >
                  0 ? (
                    productMatches.slice(0, visibleProductCount).map(
                      ({
                        product,
                        variant,
                      }) => {
                        const inCart =
                          cartLines.find(
                            (
                              line,
                            ) =>
                              line
                                .variant
                                .id ===
                              variant.id,
                          );

                        return (
                          <div
                            key={
                              variant.id
                            }
                            className="st-admin-order-create-v2__product-row"
                          >
                            <span className="st-admin-order-create-v2__product-mark">
                              {Object.prototype.hasOwnProperty.call(photoByVariantId, variant.id) ? (
                                <OrderProductPhoto
                                  imageUrl={photoByVariantId[variant.id] ?? null}
                                  productName={`${product.name} — ${variant.name}`}
                                />
                              ) : (
                                <span
                                  className="st-admin-order-create-v54__photo-loading"
                                  role="img"
                                  aria-label="Loading product photo"
                                />
                              )}
                            </span>

                            <div className="st-admin-order-create-v2__product-identity">
                              <strong>
                                {
                                  product.name
                                }
                              </strong>

                              <span>
                                {
                                  variant.name
                                }
                              </span>

                              {variant.sku ? (
                                <small>
                                  SKU{" "}
                                  {
                                    variant.sku
                                  }
                                </small>
                              ) : null}
                            </div>

                            <div className="st-admin-order-create-v2__product-stock">
                              <strong>
                                {
                                  variant.stockQuantity
                                }
                              </strong>

                              <span>
                                in stock
                              </span>
                            </div>

                            <div className="st-admin-order-create-v2__product-price">
                              <strong>
                                {money(
                                  variantPrice(
                                    variant,
                                  ),
                                )}
                              </strong>

                              {variant.salePrice !==
                                null &&
                              variant.salePrice <
                                variant.regularPrice ? (
                                <small>
                                  {money(
                                    variant.regularPrice,
                                  )}
                                </small>
                              ) : null}
                            </div>

                            <button
                              type="button"
                              className={
                                inCart
                                  ? "st-admin-order-create-v2__add is-added"
                                  : "st-admin-order-create-v2__add"
                              }
                              onClick={() => inCart ? setQuantity(variant.id, 0) : addVariant(product, variant)}
                            >
                              {inCart ? (
                                <Check
                                  aria-hidden="true"
                                />
                              ) : (
                                <Plus
                                  aria-hidden="true"
                                />
                              )}

                              <span>
                                {inCart
                                  ? "Added"
                                  : "Add"}
                              </span>
                            </button>
                          </div>
                        );
                      },
                    )
                  ) : (
                    <div className="st-admin-order-create-v54__no-results" role="status">
                      <Search aria-hidden="true" />
                      <strong>No matching products</strong>
                      <span>
                        No available configuration matches “{productQuery.trim()}”.
                        Try a shorter product name, brand, model, SKU or barcode.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setProductQuery("");
                          setVisibleProductCount(80);
                          if (productResultsRef.current) productResultsRef.current.scrollTop = 0;
                        }}
                      >
                        Show all products
                      </button>
                    </div>
                  )}
                </div>
              </div>


            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="st-admin-order-create-v2__step">
            <div className="st-admin-order-create-v2__step-head">
              <div>
                <strong>
                  Order details
                </strong>

                <span>
                  Choose fulfilment,
                  payment status,
                  delivery information
                  and optional services.
                </span>
              </div>

              <Truck
                aria-hidden="true"
              />
            </div>

            <div className="st-admin-order-create-v2__details-grid">
              <section className="st-admin-order-create-v2__detail-card">
                <header>
                  <strong>
                    Fulfilment
                  </strong>

                  <span>
                    How will the customer
                    receive this order?
                  </span>
                </header>

                <div className="st-admin-order-create-v2__choice-row">
                  <button
                    type="button"
                    className={
                      fulfillment ===
                      "pickup"
                        ? "is-active"
                        : undefined
                    }
                    onClick={() => {
                      setFulfillment(
                        "pickup",
                      );

                      setFormError(
                        "",
                      );
                    }}
                  >
                    <Store
                      aria-hidden="true"
                    />

                    <span>
                      Pick up in store
                    </span>
                  </button>

                  <button
                    type="button"
                    className={
                      fulfillment ===
                      "delivery"
                        ? "is-active"
                        : undefined
                    }
                    onClick={() => {
                      setFulfillment(
                        "delivery",
                      );

                      setFormError(
                        "",
                      );
                    }}
                  >
                    <Truck
                      aria-hidden="true"
                    />

                    <span>
                      Delivery
                    </span>
                  </button>
                </div>
              </section>

              <section className="st-admin-order-create-v2__detail-card">
                <header>
                  <strong>
                    Payment
                  </strong>

                  <span>
                    Record the customer's
                    current payment
                    status.
                  </span>
                </header>

                <div className="st-admin-order-create-v2__choice-row">
                  <button
                    type="button"
                    className={
                      paymentStatus ===
                      "unpaid"
                        ? "is-active"
                        : undefined
                    }
                    onClick={() =>
                      setPaymentStatus(
                        "unpaid",
                      )
                    }
                  >
                    <span>
                      Unpaid
                    </span>
                  </button>

                  <button
                    type="button"
                    className={
                      paymentStatus ===
                      "paid"
                        ? "st-admin-order-create-v3__paid-choice is-active"
                        : "st-admin-order-create-v3__paid-choice"
                    }
                    onClick={() =>
                      setPaymentStatus(
                        "paid",
                      )
                    }
                  >
                    <CheckCircle2
                      aria-hidden="true"
                    />

                    <span>
                      Paid
                    </span>
                  </button>
                </div>
              </section>

              <section className="st-admin-order-create-v2__detail-card">
                <header>
                  <strong>
                    Gift wrap
                  </strong>

                  <span>
                    Optional wrapping
                    request for the
                    complete order.
                  </span>
                </header>

                <button
                  type="button"
                  className={giftWrapping
                    ? "st-admin-order-create-v3__gift-toggle is-active"
                    : "st-admin-order-create-v3__gift-toggle"}
                  aria-pressed={giftWrapping}
                  aria-label="Gift wrapping"
                  onClick={() => setGiftWrapping((current) => !current)}
                >
                  <span className="st-admin-order-create-v3__gift-copy">
                    <span><Gift aria-hidden="true" /></span>
                    <span className="st-admin-order-create-v7__gift-label">
                      <strong>Gift wrapping</strong>
                      <small>Optional wrapping for this order</small>
                    </span>
                  </span>
                  <span className="st-admin-order-create-v8__gift-switch" aria-hidden="true">
                    <span className="st-admin-order-create-v8__gift-thumb" />
                  </span>
                </button>
              </section>

              <section className="st-admin-order-create-v2__detail-card">
                <header>
                  <strong>Coupon</strong>
                  <span>Verify an eligible customer coupon before creating the order.</span>
                </header>
                <div className="st-admin-order-create-v2__field st-admin-order-create-v11__coupon-control">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(event) => {
                      setCouponCode(event.currentTarget.value.toUpperCase());
                      setAppliedCoupon(null);
                      setCouponFeedback("");
                      setFormError("");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        if (!isCheckingCoupon && !activeCoupon) applyCoupon();
                      }
                    }}
                    placeholder="Optional coupon code"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Coupon code"
                  />
                  {activeCoupon ? (
                    <button type="button" className="st-admin-order-create-v11__coupon-button is-remove"
                      onClick={() => {
                        setCouponCode("");
                        setAppliedCoupon(null);
                        setCouponFeedback("");
                        setFormError("");
                      }}>Remove</button>
                  ) : (
                    <button type="button" className="st-admin-order-create-v11__coupon-button"
                      disabled={isCheckingCoupon || !couponCode.trim()}
                      onClick={applyCoupon}>
                      {isCheckingCoupon ? <Loader2 className="is-loading" aria-hidden="true" /> : null}
                      {isCheckingCoupon ? "Checking" : "Apply"}
                    </button>
                  )}
                </div>
                {activeCoupon ? (
                  <div className="st-admin-order-create-v11__coupon-result is-success" role="status">
                    <Check aria-hidden="true" />
                    <span>
                      <strong>{activeCoupon.discountType === "percentage"
                        ? `${activeCoupon.discountValue}% off`
                        : `${money(activeCoupon.discountValue)} off`}</strong>
                      {` · ${money(activeCoupon.discountAmount)} discount applied`}
                    </span>
                  </div>
                ) : couponFeedback ? (
                  <div className="st-admin-order-create-v11__coupon-result is-error" role="alert">
                    {couponFeedback}
                  </div>
                ) : couponCode.trim() && appliedCoupon ? (
                  <div className="st-admin-order-create-v11__coupon-result is-error" role="status">
                    The customer or cart changed. Apply this coupon again.
                  </div>
                ) : null}
              </section>
            </div>

            {fulfillment ===
            "delivery" ? (
              <section className="st-admin-order-create-v2__delivery">
                <div className="st-admin-order-create-v2__subhead">
                  <div>
                    <strong>
                      Delivery address
                    </strong>

                    <span>
                      Choose a saved
                      customer address
                      or enter a new
                      delivery location.
                    </span>
                  </div>

                  <MapPin
                    aria-hidden="true"
                  />
                </div>

                {customerMode ===
                  "existing" &&
                selectedCustomer &&
                selectedCustomer
                  .addresses.length >
                  0 ? (
                  <>
                    <div className="st-admin-order-create-v2__address-list">
                      {selectedCustomer.addresses.map(
                        (
                          address,
                        ) => (
                          <button
                            type="button"
                            key={
                              address.id
                            }
                            className={
                              !useManualAddress &&
                              selectedAddressId ===
                                address.id
                                ? "is-active"
                                : undefined
                            }
                            aria-expanded={
                              !useManualAddress &&
                              selectedAddressId === address.id &&
                              addressDetailsOpen
                            }
                            onClick={() => {
                              setSelectedAddressId(
                                address.id,
                              );

                              setUseManualAddress(
                                false,
                              );

                              setManualAddressExpanded(false);
                              setAddressDetailsOpen(
                                !useManualAddress &&
                                selectedAddressId === address.id
                                  ? !addressDetailsOpen
                                  : false,
                              );

                              setFormError(
                                "",
                              );
                            }}
                          >
                            <span>
                              <strong>
                                {
                                  address.label
                                }
                              </strong>

                              {address.isDefault ? (
                                <small>
                                  Default
                                </small>
                              ) : null}
                            </span>

                            <p>
                              {[
                                address.city,
                                address.area,
                                address.addressLine,
                                address.building,
                              ]
                                .filter(
                                  Boolean,
                                )
                                .join(
                                  ", ",
                                )}
                            </p>
                            <span className="st-admin-order-create-v11__address-view">
                              {selectedAddressId === address.id && addressDetailsOpen && !useManualAddress
                                ? "Hide details" : "View details"}
                            </span>
                          </button>
                        ),
                      )}

                      <button
                        type="button"
                        className={
                          useManualAddress
                            ? "is-active is-manual"
                            : "is-manual"
                        }
                        onClick={() => {
                          setUseManualAddress(
                            true,
                          );

                          setManualAddressExpanded(true);
                          setAddressDetailsOpen(false);

                          setFormError(
                            "",
                          );
                        }}
                      >
                        <span className="st-admin-order-create-v11__address-plus"><Plus aria-hidden="true" /></span>
                        <span className="st-admin-order-create-v11__address-add-copy">
                          <strong>Add delivery address</strong>
                          <small>Enter a new delivery location</small>
                        </span>
                      </button>
                    </div>
                    {selectedAddress && !useManualAddress ? (
                      <div
                        className={`st-admin-order-create-v12__address-reveal${addressDetailsOpen ? " is-open" : ""}`}
                        aria-hidden={!addressDetailsOpen}
                      >
                        <div className="st-admin-order-create-v12__address-reveal-inner">
                      <div className="st-admin-order-create-v11__address-details" role="region" aria-label="Selected delivery address details">
                        <div className="st-admin-order-create-v11__address-details-heading">
                          <MapPin aria-hidden="true" />
                          <strong>Delivery address details</strong>
                        </div>
                        <dl>
                          {([
                            ["Country", selectedAddress.country],
                            ["City", selectedAddress.city],
                            ["Area", selectedAddress.area],
                            ["Street address", selectedAddress.addressLine],
                            ["Building", selectedAddress.building],
                            ["Floor", selectedAddress.floor],
                            ["Apartment", selectedAddress.apartment],
                            ["Landmark", selectedAddress.landmark],
                            ["Delivery notes", selectedAddress.deliveryInstructions],
                          ] as [string, string][]).filter(([, value]) => Boolean(value?.trim())).map(([label, value]) => (
                            <div key={label}>
                              <dt>{label}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : null}

                {(customerMode === "guest" ||
                (customerMode === "existing" &&
                 selectedCustomer?.addresses.length === 0)) &&
                !manualAddressExpanded ? (
                  <div className="st-admin-order-create-v5__address-notice st-admin-order-create-v8__address-prompt">
                    <MapPin aria-hidden="true" />
                    <div>
                      <strong>
                        {customerMode === "guest"
                          ? "Delivery address"
                          : "No saved delivery addresses"}
                      </strong>
                      <span>Enter a delivery address for this order.</span>
                    </div>
                    <button
                      type="button"
                      className="st-admin-order-create-v8__add-address"
                      onClick={() => {
                        setUseManualAddress(true);
                        setManualAddressExpanded(true);
                        setFormError("");
                      }}
                    >
                      <Plus aria-hidden="true" />
                      Add address
                    </button>
                  </div>
                ) : null}

                {manualAddressExpanded && (
customerMode ===
                  "guest" ||
                useManualAddress ||
                !selectedCustomer ||
                selectedCustomer
                  .addresses.length ===
                  0
                ) ? (
                  <div className="st-admin-order-create-v8__address-reveal">
                  <div className="st-admin-order-create-v2__address-form">
                    <label>
                      <span>
                        City
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.city ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "city",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., Beirut"
                          autoComplete="address-level2"
                        />
                      </div>
                    </label>

                    <label>
                      <span>
                        Area
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.area ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "area",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., Hamra"
                          autoComplete="address-level3"
                        />
                      </div>
                    </label>

                    <label>
                      <span>
                        Street address
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.addressLine ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "addressLine",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., Hamra Street"
                          autoComplete="street-address"
                        />
                      </div>
                    </label>

                    <label>
                      <span>
                        Building
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.building ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "building",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., Cedar Building (optional)"
                        />
                      </div>
                    </label>

                    <label>
                      <span>
                        Floor
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.floor ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "floor",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., 3 (optional)"
                        />
                      </div>
                    </label>

                    <label>
                      <span>
                        Apartment
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.apartment ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "apartment",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., 302 (optional)"
                        />
                      </div>
                    </label>

                    <label className="is-wide">
                      <span>
                        Delivery notes
                      </span>

                      <div className="st-admin-order-create-v2__field">
                        <input
                          type="text"
                          value={
                            manualAddress.notes ??
                            ""
                          }
                          onChange={(
                            event,
                          ) =>
                            updateAddress(
                              "notes",
                              event
                                .currentTarget
                                .value ??
                                "",
                            )
                          }
                          placeholder="e.g., Call upon arrival (optional)"
                        />
                      </div>
                    </label>
                  </div>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : null}

        {step === 4 ? (
          <div className="st-admin-order-create-v2__step">
            <div className="st-admin-order-create-v2__step-head">
              <div>
                <strong>
                  Review order
                </strong>

                <span>
                  Confirm the customer,
                  products and order
                  details before the
                  order is created.
                </span>
              </div>

              <CheckCircle2
                aria-hidden="true"
              />
            </div>

            <div className="st-admin-order-create-v2__review-grid">
              <section>
                <header>
                  <strong>
                    Customer
                  </strong>

                  <button
                    type="button"
                    onClick={() =>
                      moveToStep(1)
                    }
                  >
                    Edit
                  </button>
                </header>

                <div className="st-admin-order-create-v2__review-customer">
                  <div className="st-admin-order-create-v3__review-customer-copy">
                    <strong>
                      {
                        reviewCustomerName
                      }
                    </strong>

                    <span className="st-admin-order-create-v3__review-customer-email">
                      {reviewEmail}
                    </span>

                    <span className="st-admin-order-create-v3__review-customer-phone">
                      {reviewPhone}
                    </span>
                  </div>
                </div>
              </section>

              <section>
                <header>
                  <strong>
                    Order details
                  </strong>

                  <button
                    type="button"
                    onClick={() =>
                      moveToStep(3)
                    }
                  >
                    Edit
                  </button>
                </header>

                <dl className="st-admin-order-create-v2__review-list">
                  <div>
                    <dt>
                      Fulfilment
                    </dt>

                    <dd>
                      {fulfillment ===
                      "pickup"
                        ? "Pick up in store"
                        : "Delivery"}
                    </dd>
                  </div>

                  <div>
                    <dt>
                      Payment
                    </dt>

                    <dd>
                      {paymentStatus ===
                      "paid"
                        ? "Paid"
                        : "Unpaid"}
                    </dd>
                  </div>

                  <div>
                    <dt>
                      Gift wrap
                    </dt>

                    <dd>
                      {giftWrapping
                        ? "Yes"
                        : "No"}
                    </dd>
                  </div>

                  {activeCoupon ? (
                    <div>
                      <dt>Coupon</dt>
                      <dd>{activeCoupon.code}</dd>
                    </div>
                  ) : null}

                  <div className="is-address">
                    <dt>
                      {fulfillment ===
                      "pickup"
                        ? "Collection"
                        : "Address"}
                    </dt>

                    <dd>
                      {
                        reviewAddress
                      }
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="is-products">
                <header>
                  <strong>
                    Products
                  </strong>

                  <button
                    type="button"
                    onClick={() =>
                      moveToStep(2)
                    }
                  >
                    Edit
                  </button>
                </header>

                <div className="st-admin-order-create-v2__review-products">
                  {cartLines.map(
                    (line) => (
                      <div
                        key={
                          line.variant
                            .id
                        }
                      >
                        <span className="st-admin-order-create-v2__product-mark">
                          {Object.prototype.hasOwnProperty.call(photoByVariantId, line.variant.id) ? (
                            <OrderProductPhoto
                              imageUrl={photoByVariantId[line.variant.id] ?? null}
                              productName={`${line.productName} — ${line.variant.name}`}
                            />
                          ) : (
                            <span
                              className="st-admin-order-create-v54__photo-loading"
                              role="img"
                              aria-label="Loading product photo"
                            />
                          )}
                        </span>

                        <div>
                          <strong>
                            {
                              line.productName
                            }
                          </strong>

                          <span>
                            {
                              line.variant
                                .name
                            }
                          </span>

                          <small>
                            Qty{" "}
                            {
                              line.quantity
                            }
                          </small>
                        </div>

                        <strong>
                          {money(
                            variantPrice(
                              line.variant,
                            ) *
                              line.quantity,
                          )}
                        </strong>
                      </div>
                    ),
                  )}
                </div>
              </section>

              <section className="is-total">
                <header>
                  <strong>
                    Summary
                  </strong>
                </header>

                <dl className="st-admin-order-create-v2__review-list">
                  <div>
                    <dt>
                      Items
                    </dt>

                    <dd>
                      {itemCount}
                    </dd>
                  </div>

                  <div>
                    <dt>
                      Products subtotal
                    </dt>

                    <dd>
                      {money(
                        subtotal,
                      )}
                    </dd>
                  </div>

                  {activeCoupon ? (
                    <div className="st-admin-order-create-v11__review-discount">
                      <dt>Coupon discount</dt>
                      <dd>-{money(couponDiscount)}</dd>
                    </div>
                  ) : null}
                  <div className="is-final">
                    <dt>
                      Current total
                    </dt>

                    <dd>
                      {money(Math.max(0, subtotal - couponDiscount))}
                    </dd>
                  </div>
                </dl>

                <p>
                  Delivery fees and
                  coupon discounts will
                  be calculated
                  authoritatively when
                  the order is created.
                </p>
              </section>
            </div>
          </div>
        ) : null}
      </div>

        </div>

        {step < 4 ? (
        <aside
          className="st-admin-order-create-v4__summary-rail"
          aria-label="Order summary"
        >
          <div className="st-admin-order-create-v4__summary-card">
            <header className="st-admin-order-create-v4__summary-header">
              <div>

                <h2>Order summary</h2>
              </div>
            </header>

            <div className="st-admin-order-create-v4__summary-information">
              <section className="st-admin-order-create-v4__summary-field">
                <div className="st-admin-order-create-v5__summary-label-row">
                  <span className="st-admin-order-create-v4__summary-label">
                    CUSTOMER
                  </span>

                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={() => moveToStep(1)}
                    >
                      Edit
                    </button>
                  ) : null}
                </div>
                <strong>
                  {customerMode === "existing"
                    ? selectedCustomer
                      ? customerName(selectedCustomer)
                      : "Choose a customer"
                    : reviewCustomerName || "Enter guest details"}
            </strong>
                <small>
                  {customerMode === "existing"
                    ? "Registered customer"
                    : "Guest customer"}
                </small>
                {contextHasCustomer && reviewEmail ? (
                  <small className="st-admin-order-create-v4__summary-contact">
                    {reviewEmail}
                  </small>
                ) : null}
                {contextHasCustomer && reviewPhone ? (
                  <small className="st-admin-order-create-v4__summary-contact">
                    {reviewPhone}
                  </small>
                ) : null}
              </section>

              <section className="st-admin-order-create-v4__summary-field">
                <span className="st-admin-order-create-v4__summary-label">
                  FULFILMENT
                </span>
                <strong>
                  {fulfillment === "pickup"
                    ? "Pick up in store"
                    : "Delivery"}
                </strong>
                <small>
                  {step < 3
                    ? "Can be changed in order details"
                    : reviewAddress || "Delivery address required"}
                </small>
                {step >= 3 && fulfillment === "delivery" &&
                  reviewAddress ? (
                    <small className="st-admin-order-create-v4__summary-contact">
                      {reviewAddress}
                    </small>
                  ) : null}
              </section>

              <section className="st-admin-order-create-v4__summary-field">
                <span className="st-admin-order-create-v4__summary-label">
                  PAYMENT & EXTRAS
                </span>
                <div className="st-admin-order-create-v4__summary-pair">
                  <span>Payment</span>
                  <strong>
                    {paymentStatus === "paid" ? "Paid" : "Unpaid"}
                  </strong>
                </div>
                <div className="st-admin-order-create-v4__summary-pair">
                  <span>Gift wrapping</span>
                  <strong>{giftWrapping ? "Yes" : "No"}</strong>
                </div>
                {couponCode.trim() ? (
                  <div className="st-admin-order-create-v4__summary-pair">
                    <span>Coupon entered</span>
                    <strong>{couponCode.trim()}</strong>
                  </div>
                ) : null}
              </section>
            </div>

            <div className="st-admin-order-create-v4__summary-cart">
<aside className="st-admin-order-create-v2__cart-panel">
                <header>
                  <div>
                    <strong>
                      Selected items
                    </strong>

                    <span>
                      {itemCount}{" "}
                      {itemCount ===
                      1
                        ? "item"
                        : "items"}
                    </span>
                  </div>
                </header>

                {cartLines.length >
                0 ? (
                  <div className="st-admin-order-create-v2__cart-lines">
                    {cartLines.map(
                      (line) => (
                        <div
                          key={
                            line.variant
                              .id
                          }
                          className="st-admin-order-create-v2__cart-line"
                        >
                          <div className="st-admin-order-create-v2__cart-line-main">
                            <strong>
                              {
                                line.productName
                              }
                            </strong>

                            <span>
                              {
                                line.variant
                                  .name
                              }
                            </span>

                            <small>
                              {money(
                                variantPrice(
                                  line.variant,
                                ),
                              )}{" "}
                              each
                            </small>
                          </div>

                          <div className="st-admin-order-create-v2__quantity">
                            <button
                              type="button"
                              onClick={() =>
                                setQuantity(
                                  line
                                    .variant
                                    .id,
                                  line.quantity -
                                    1,
                                )
                              }
                              aria-label={`Decrease ${line.productName}`}
                            >
                              <Minus
                                aria-hidden="true"
                              />
                            </button>

                            <span>
                              {
                                line.quantity
                              }
                            </span>

                            <button
                              type="button"
                              disabled={
                                line.quantity >=
                                line
                                  .variant
                                  .stockQuantity
                              }
                              onClick={() =>
                                setQuantity(
                                  line
                                    .variant
                                    .id,
                                  line.quantity +
                                    1,
                                )
                              }
                              aria-label={`Increase ${line.productName}`}
                            >
                              <Plus
                                aria-hidden="true"
                              />
                            </button>
                          </div>

                          <strong className="st-admin-order-create-v2__cart-line-total">
                            {money(
                              variantPrice(
                                line.variant,
                              ) *
                                line.quantity,
                            )}
                          </strong>
                        </div>
                      ),
                    )}
                  </div>
                ) : (
                  <div className="st-admin-order-create-v2__cart-empty">
                    <span>No products selected</span>
                  </div>
                )}

                <footer>
                  <span>
                    Products subtotal
                  </span>

                  <strong>
                    {money(
                      subtotal,
                    )}
                  </strong>
                </footer>
              </aside>
            </div>

            <div className="st-admin-order-create-v4__summary-note">
              The amount shown is the products subtotal. Delivery fees
              and coupon discounts are calculated when the order is created.
            </div>
          </div>
        </aside>
        ) : null}
      </div>

      <footer className="st-admin-order-create-v2__footer">
        <div>
          {step === 1 ? (
            <Link
              href="/admin/orders"
              className="st-admin-order-create-v2__cancel"
            >
              Cancel
            </Link>
          ) : (
            <button
              type="button"
              className="st-admin-order-create-v2__back-button"
              onClick={
                previousStep
              }
            >
              <ArrowLeft
                aria-hidden="true"
              />

              <span>
                Back
              </span>
            </button>
          )}

        </div>

        {step < 4 ? (
          <button
            type="button"
            className="st-admin-order-create-v2__next"
            onClick={nextStep}
          >
            <span>
              {step === 3
                ? "Review order"
                : "Next"}
            </span>

            <ArrowRight
              aria-hidden="true"
            />
          </button>
        ) : (
          <button
            type="button"
            className="st-admin-order-create-v2__create"
            disabled={isSubmitting}
            onClick={submitOrder}
          >
            {isSubmitting ? (
              <span className="st-admin-order-create-v22__spinner-wrap" aria-hidden="true">
                <Loader2 className="st-admin-order-create-v22__spinner-icon" />
              </span>
            ) : (
              <Check
                aria-hidden="true"
              />
            )}

            <span>
              {isSubmitting
                ? "Creating order"
                : "Create order"}
            </span>
          </button>
        )}
      </footer>
      </section>
    </>
  );
}
