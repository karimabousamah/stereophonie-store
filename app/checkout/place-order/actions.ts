"use server";

import { randomBytes } from "node:crypto";

import { processStockNotificationsForVariants } from "@/lib/email/process-stock-notifications";
import { sendAdminOrderNotificationEmail } from "@/lib/email/send-admin-order-notification";
import { sendOrderConfirmationEmail } from "@/lib/email/send-order-confirmation";
import { getPublicStoreSettings } from "@/lib/store-settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { storefrontPrimaryImageForVariant } from "@/lib/storefront-product-media";

type CustomerDetails = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  country: string;
  city: string;
  area: string;
  address: string;
  building: string;
  floor: string;
  deliveryNotes: string;
};

type CustomerAccountDetails = {
  signedIn?: boolean;
  email?: string;
  savedAddressId?: string | null;
};

type PlaceOrderItem = {
  variantId: string;
  quantity: number;
  name?: string;
  size?: string;
  imageUrl?: string | null;
  unitPrice?: number;
};

type FulfillmentMethod = "delivery" | "pickup";
type PaymentMethod = "cash_on_delivery";

type PlaceOrderInput = {
  customer: CustomerDetails;
  fulfillmentMethod?: FulfillmentMethod;
  customerAccount?: CustomerAccountDetails;
  couponCode?: string | null;
  paymentMethod?: PaymentMethod;
  giftWrappingRequested?: boolean;
  items: PlaceOrderItem[];
};

type PlaceOrderResult = {
  success: boolean;
  order_id?: string;
  order_number?: string;
  receipt_token?: string | null;
  subtotal?: number;
  discount_amount?: number;
  delivery_fee?: number;
  total?: number;
  coupon_code?: string | null;
  confirmation_email_sent?: boolean;
  confirmation_email_message?: string;
  message?: string;
};

type SavedAddressRow = {
  id: string;
  user_id: string;
  label: string | null;
  country: string | null;
  city: string | null;
  area: string | null;
  address_line: string | null;
  building: string | null;
  floor: string | null;
  apartment: string | null;
  landmark: string | null;
  delivery_instructions: string | null;
  is_default: boolean;
};

function textIsPresent(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function emailIsValid(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function customerIsValid(
  customer: CustomerDetails,
  fulfillmentMethod: FulfillmentMethod,
) {
  const required = [
    customer.firstName,
    customer.lastName,
    customer.email,
    customer.phone,
  ];

  if (fulfillmentMethod === "delivery") {
    required.push(customer.city, customer.address);
  }

  return required.every(textIsPresent);
}

function buildFloorValue(address: SavedAddressRow) {
  return [
    address.floor ? `Floor ${address.floor}` : "",
    address.apartment ? `Apartment ${address.apartment}` : "",
  ]
    .filter(Boolean)
    .join(", ");
}

function buildDeliveryNotes(address: SavedAddressRow) {
  return [
    address.landmark ? `Landmark: ${address.landmark}` : "",
    address.delivery_instructions ?? "",
  ]
    .filter(Boolean)
    .join("\n");
}

function normalizeCustomer(customer: CustomerDetails): CustomerDetails {
  return {
    firstName: cleanText(customer.firstName),

    lastName: cleanText(customer.lastName),

    email: cleanText(customer.email).toLowerCase(),

    phone: cleanText(customer.phone),

    country: cleanText(customer.country),

    city: cleanText(customer.city),

    area: cleanText(customer.area),

    address: cleanText(customer.address),

    building: cleanText(customer.building),

    floor: cleanText(customer.floor),

    deliveryNotes: cleanText(customer.deliveryNotes),
  };
}

function applySavedAddress(
  customer: CustomerDetails,
  savedAddress: SavedAddressRow,
): CustomerDetails {
  return {
    ...customer,

    country: cleanText(savedAddress.country),

    city: cleanText(savedAddress.city),

    area: cleanText(savedAddress.area),

    address: cleanText(savedAddress.address_line),

    building: cleanText(savedAddress.building),

    floor: buildFloorValue(savedAddress),

    deliveryNotes: buildDeliveryNotes(savedAddress),
  };
}


/* ST_CONFIRMATION_VARIANTS_RECEIPTS_V1 */

const confirmationReceiptPattern = /^[a-f0-9]{64}$/i;

const confirmationUuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Issue a strong receipt token only when one is missing.
 *
 * The conditional update prevents an existing valid token
 * from being overwritten by a concurrent request.
 */
async function ensureConfirmedReceiptToken(
  admin: ReturnType<typeof createAdminClient>,
  orderId: string,
  existingToken: unknown,
): Promise<string | null> {
  const existing =
    typeof existingToken === "string"
      ? existingToken.trim()
      : "";

  if (confirmationReceiptPattern.test(existing)) {
    return existing;
  }

  try {
    const minted = randomBytes(32).toString("hex");

    const update = existing
      ? admin
          .from("orders")
          .update({ receipt_token: minted })
          .eq("id", orderId)
          .eq("receipt_token", existing)
      : admin
          .from("orders")
          .update({ receipt_token: minted })
          .eq("id", orderId)
          .is("receipt_token", null);

    const { data, error } = await update
      .select("receipt_token")
      .maybeSingle();

    if (error) {
      console.error(
        "Confirmed order receipt issuance failed:",
        error.message,
      );
    }

    const issued = String(data?.receipt_token ?? "").trim();

    if (confirmationReceiptPattern.test(issued)) {
      return issued;
    }

    // If another request issued the token first, use it.
    const { data: latest } = await admin
      .from("orders")
      .select("receipt_token")
      .eq("id", orderId)
      .maybeSingle();

    const recovered = String(latest?.receipt_token ?? "").trim();

    return confirmationReceiptPattern.test(recovered)
      ? recovered
      : null;
  } catch (error) {
    console.error(
      "Receipt issuance could not complete:",
      error instanceof Error ? error.message : "Unknown error",
    );
    return null;
  }
}

export async function submitOrder(
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  const storeSettings = await getPublicStoreSettings();

  if (storeSettings.storeStatus !== "operational") {
    return {
      success: false,
      message: storeSettings.maintenanceMessage ||
        "The store is temporarily unavailable.",
    };
  }

  if (!input?.customer) {
    return {
      success: false,
      message: "Customer information is missing.",
    };
  }

  if (!storeSettings.codEnabled) {
    return {
      success: false,
      message: "Cash on Delivery is currently unavailable.",
    };
  }

  const fulfillmentMethod: FulfillmentMethod =
    input.fulfillmentMethod === "pickup" ? "pickup" : "delivery";

  if (input.paymentMethod !== "cash_on_delivery") {
    return {
      success: false,
      message:
        fulfillmentMethod === "pickup"
          ? "Please select Cash at Pickup before submitting your order."
          : "Please select Cash on Delivery before submitting your order.",
    };
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return {
      success: false,
      message: "Your cart is empty.",
    };
  }

  const invalidItem = input.items.some(
    (item) =>
      !textIsPresent(item.variantId) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1,
  );

  if (invalidItem) {
    return {
      success: false,
      message: "One or more cart items are invalid.",
    };
  }

  const supabase = await createClient();

  /*
   * The regular Supabase client keeps the current guest/auth session
   * and is used for authentication plus checkout RPC calls.
   *
   * Trusted post-order reads/updates use the server-only admin client
   * because orders/order_items intentionally have no public read policy.
   */
  const admin = createAdminClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  const claimedSignedIn = input.customerAccount?.signedIn === true;

  const savedAddressId = textIsPresent(input.customerAccount?.savedAddressId)
    ? String(input.customerAccount?.savedAddressId).trim()
    : null;

  if (claimedSignedIn && (userError || !user)) {
    return {
      success: false,
      message:
        "Your customer session has expired. Please sign in again before placing the order.",
    };
  }

  if (savedAddressId && !user) {
    return {
      success: false,
      message: "Please sign in again to use this saved address.",
    };
  }

  let verifiedCustomer = {
    ...normalizeCustomer(input.customer),
  };

  if (user) {
    if (!user.email) {
      return {
        success: false,
        message:
          "The signed-in customer account does not have a valid email address.",
      };
    }

    verifiedCustomer = {
      ...verifiedCustomer,

      email: user.email.trim().toLowerCase(),
    };

    if (savedAddressId) {
      const { data: savedAddressData, error: savedAddressError } =
        await supabase
          .from("customer_addresses")
          .select(
            `
            id,
            user_id,
            label,
            country,
            city,
            area,
            address_line,
            building,
            floor,
            apartment,
            landmark,
            delivery_instructions,
            is_default
          `,
          )
          .eq("id", savedAddressId)
          .eq("user_id", user.id)
          .maybeSingle();

      if (savedAddressError) {
        return {
          success: false,
          message: "The selected saved address could not be verified.",
        };
      }

      if (!savedAddressData) {
        return {
          success: false,
          message:
            "The selected saved address does not exist or does not belong to your account.",
        };
      }

      verifiedCustomer = {
        ...applySavedAddress(
          verifiedCustomer,
          savedAddressData as SavedAddressRow,
        ),
      };
    }
  }

  if (fulfillmentMethod === "pickup") {
    verifiedCustomer = {
      ...verifiedCustomer,
      country: storeSettings.deliveryCountry,
      city: verifiedCustomer.city || "Store pickup",
      area: verifiedCustomer.area || "Stereophonie Store",
      address: verifiedCustomer.address || "Pick up in store",
      building: "",
      floor: "",
      deliveryNotes: verifiedCustomer.deliveryNotes,
    };
  }

  if (
    fulfillmentMethod === "delivery" &&
    !storeSettings.deliveryCountries.includes(
      verifiedCustomer.country
    )
  ) {
    return {
      success: false,
      message: "Delivery is unavailable in the selected country.",
    };
  }

  if (!emailIsValid(verifiedCustomer.email)) {
    return {
      success: false,
      message: "A valid customer email address is required.",
    };
  }

  if (!customerIsValid(verifiedCustomer, fulfillmentMethod)) {
    return {
      success: false,
      message: "Some required customer or delivery information is missing.",
    };
  }

  /*
   * ST_GIFT_WRAP_PERSISTENCE_V2
   *
   * Prevent creating a gift-wrapping order unless
   * the database has the required column.
   *
   * Regular orders preserve the existing path.
   */
  if (input.giftWrappingRequested === true) {
    const { error: giftCapabilityError } = await admin
      .from("orders")
      .select("gift_wrapping_requested")
      .limit(1);

    if (giftCapabilityError) {
      console.error(
        "Gift wrapping capability is unavailable:",
        giftCapabilityError,
      );

      return {
        success: false,
        message:
          "Gift wrapping is temporarily unavailable. No order was placed. Please try again later or continue without gift wrapping.",
      };
    }
  }

  const { data, error } = await supabase.rpc("place_order", {
    coupon_code: cleanText(input.couponCode) || null,

    customer_data: verifiedCustomer,

    cart_items: input.items.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
    })),
  });

  if (error) {
    return {
      success: false,
      message: error.message || "The order could not be submitted.",
    };
  }

  const result = data as PlaceOrderResult | null;

  if (!result?.success || !result.order_id || !result.order_number) {
    return {
      success: false,
      message: result?.message || "The order could not be confirmed.",
    };
  }

  const { error: fulfillmentError } = await supabase.rpc(
    "set_order_fulfillment",
    {
      target_order_id: result.order_id,
      requested_fulfillment_method: fulfillmentMethod,
    },
  );

  if (fulfillmentError) {
    console.error(
      `Order fulfillment could not be finalized for ${result.order_number}:`,
      fulfillmentError,
    );

    return {
      success: false,
      message:
        "Your order was created, but its fulfillment method could not be confirmed.",
    };
  }

  /*
   * ST_GIFT_WRAP_ORDER_WRITE_V2
   *
   * Persist the optional choice using the trusted
   * server-only admin client.
   *
   * A failed post-creation write must never encourage
   * the customer to submit a duplicate order.
   */
  if (input.giftWrappingRequested === true) {
    const saveGiftWrapping = () =>
      admin
        .from("orders")
        .update({ gift_wrapping_requested: true })
        .eq("id", result.order_id)
        .select("id")
        .single();

    let giftWrite = await saveGiftWrapping();

    if (giftWrite.error || !giftWrite.data) {
      giftWrite = await saveGiftWrapping();
    }

    if (giftWrite.error || !giftWrite.data) {
      console.error(
        `Gift wrapping could not be saved for ${result.order_number}:`,
        giftWrite.error,
      );

      return {
        success: false,
        order_id: result.order_id,
        order_number: result.order_number,
        message:
          `Order ${result.order_number} was created, but gift wrapping could not be confirmed. Contact Stereophonie about this existing order. Please do not submit another order.`,
      };
    }
  }

  const { data: authoritativeOrder, error: authoritativeOrderError } =
    await admin
      .from("orders")
      .select(
        "order_number, subtotal, discount_amount, delivery_fee, total, coupon_code, created_at, receipt_token",
      )
      .eq("id", result.order_id)
      .single();

  if (authoritativeOrderError || !authoritativeOrder) {
    console.error(
      "Authoritative order totals could not be reloaded:",
      authoritativeOrderError,
    );

    return {
      success: false,
      message:
        "Your order was created, but its final totals could not be verified.",
    };
  }

  // Ensure a newly confirmed order has a usable PDF receipt.
  // A receipt-token failure never changes the order's result.
  const issuedReceiptToken = await ensureConfirmedReceiptToken(
    admin,
    result.order_id,
    authoritativeOrder.receipt_token,
  );

  if (issuedReceiptToken) {
    authoritativeOrder.receipt_token = issuedReceiptToken;
  }

  const subtotal = Number(authoritativeOrder.subtotal ?? 0);

  const discountAmount = Number(authoritativeOrder.discount_amount ?? 0);

  let deliveryFee = Number(authoritativeOrder.delivery_fee ?? 0);

  let total = Number(authoritativeOrder.total ?? 0);

  const authoritativeOrderNumber = String(
    authoritativeOrder.order_number ?? result.order_number,
  ).trim();

  /*
   * ST_FREE_DELIVERY_THRESHOLD_SERVER_V1
   *
   * Security / accounting authority lives on the server.
   *
   * Never rely only on the browser's checkout total.
   * If a delivery order reaches the live configured threshold,
   * force the persisted order delivery fee to zero before:
   *
   * - confirmation email
   * - admin notification
   * - receipt
   * - final response
   */
  const qualifiesForFreeDelivery =
    fulfillmentMethod === "delivery" &&
    Number.isFinite(storeSettings.freeDeliveryThreshold) &&
    storeSettings.freeDeliveryThreshold > 0 &&
    subtotal >= storeSettings.freeDeliveryThreshold;

  if (
    qualifiesForFreeDelivery &&
    deliveryFee !== 0
  ) {
    const correctedTotal =
      Math.max(
        0,
        subtotal - discountAmount,
      );

    const { error: freeDeliveryUpdateError } =
      await admin
        .from("orders")
        .update({
          delivery_fee: 0,
          total: correctedTotal,
        })
        .eq("id", result.order_id);

    if (freeDeliveryUpdateError) {
      console.error(
        `Free delivery could not be applied to order ${authoritativeOrderNumber}:`,
        freeDeliveryUpdateError,
      );

      return {
        success: false,
        order_id: result.order_id,
        order_number: authoritativeOrderNumber,
        message:
          `Order ${authoritativeOrderNumber} was created, but its free-delivery total could not be finalized. Please contact Stereophonie about this existing order and do not submit another order.`,
      };
    }

    deliveryFee = 0;
    total = correctedTotal;

    authoritativeOrder.delivery_fee = 0;
    authoritativeOrder.total = correctedTotal;
  }

  const receiptVariantIds = Array.from(
    new Set(
      input.items.map((item) => cleanText(item.variantId)).filter(Boolean),
    ),
  );

  const receiptSkuByVariantId = new Map<string, string>();

  const receiptImageByVariantId =
    new Map<string, string | null>();

  if (receiptVariantIds.length > 0) {
    const { data: receiptVariants, error: receiptVariantsError } =
      await admin
        .from("product_variants")
        .select(
          `
            id,
            sku,
            product_id,
            products (
              product_images (
                id,
                image_url,
                position,
                is_primary,
                variant_id,
                variant_position,
                is_variant_primary,
                product_image_variants (
                  variant_id,
                  position,
                  is_primary
                )
              )
            )
          `,
        )
        .in("id", receiptVariantIds);

    if (receiptVariantsError) {
      console.error(
        `Receipt SKU lookup failed for order ${authoritativeOrderNumber}:`,
        receiptVariantsError.message,
      );
    } else {
      for (const variant of receiptVariants ?? []) {
        const variantId = cleanText(variant.id);
        const sku = cleanText(variant.sku);

        if (variantId) {
          receiptSkuByVariantId.set(
            variantId,
            sku,
          );

          const productRelation =
            Array.isArray(variant.products)
              ? variant.products[0]
              : variant.products;

          const productImages =
            productRelation?.product_images ?? [];

          const primaryImage =
            storefrontPrimaryImageForVariant(
              productImages,
              variantId,
            );

          receiptImageByVariantId.set(
            variantId,
            cleanText(
              primaryImage?.image_url,
            ) || null,
          );
        }
      }
    }
  }

  /*
   * ST AUTHORITATIVE ORDER IMAGE SNAPSHOT
   *
   * The secure place_order RPC creates the order first.
   *
   * We then correct the order-item thumbnail from the
   * authoritative Admin-selected configuration Main image.
   *
   * Later order-status emails read this stored snapshot.
   */
  try {
    for (const item of input.items) {
      const variantId =
        cleanText(item.variantId);

      const authoritativeImageUrl =
        receiptImageByVariantId.get(
          variantId,
        );

      if (
        !variantId ||
        !authoritativeImageUrl
      ) {
        continue;
      }

      const { error: orderImageError } =
        await admin
          .from("order_items")
          .update({
            product_image_url:
              authoritativeImageUrl,
          })
          .eq(
            "order_id",
            result.order_id,
          )
          .eq(
            "variant_id",
            variantId,
          );

      if (orderImageError) {
        console.error(
          `Order-item image could not be refreshed for ${variantId}:`,
          orderImageError.message,
        );
      }
    }
  } catch (error) {
    console.error(
      `Order-item image snapshots could not be refreshed for ${authoritativeOrderNumber}:`,
      error,
    );
  }

  let emailResult:
    | {
        success: true;
        emailId: string | null;
      }
    | {
        success: false;
        message: string;
      };

  try {
    emailResult = await sendOrderConfirmationEmail({
      orderNumber: authoritativeOrderNumber,

      fulfillmentMethod,

      customer: verifiedCustomer,

      subtotal,

      discountAmount,

      deliveryFee,

      total,

      couponCode: cleanText(authoritativeOrder.coupon_code) || null,

      createdAt: cleanText(authoritativeOrder.created_at) || null,

      paymentMethod: input.paymentMethod ?? null,

      receiptToken: cleanText(authoritativeOrder.receipt_token) || null,

      items: input.items.map((item) => ({
        name: cleanText(item.name) || "Product",

        size: cleanText(item.size),

        sku: receiptSkuByVariantId.get(cleanText(item.variantId)) || null,

        quantity: item.quantity,

        imageUrl:
          receiptImageByVariantId.get(
            cleanText(item.variantId),
          ) ??
          cleanText(item.imageUrl) ??
          null,

        unitPrice:
          typeof item.unitPrice === "number" && Number.isFinite(item.unitPrice)
            ? Math.max(0, item.unitPrice)
            : 0,
      })),
    });
  } catch (error) {
    console.error(
      `Order confirmation email threw after order ${authoritativeOrderNumber} was created:`,
      error,
    );

    emailResult = {
      success: false,
      message:
        "Your order was created successfully, but the confirmation email could not be sent.",
    };
  }

  if (!emailResult.success) {
    console.error(
      `Order confirmation email failed for order ${authoritativeOrderNumber}:`,
      emailResult.message,
    );
  }

  try {
    const adminEmailResult = await sendAdminOrderNotificationEmail({
      orderId: result.order_id,

      orderNumber: authoritativeOrderNumber,

      fulfillmentMethod,

      customer: verifiedCustomer,

      subtotal,

      discountAmount,

      deliveryFee,

      total,

      couponCode: cleanText(authoritativeOrder.coupon_code) || null,

      createdAt: cleanText(authoritativeOrder.created_at) || null,

      paymentMethod: input.paymentMethod ?? null,

      items: input.items.map((item) => ({
        name: cleanText(item.name) || "Product",

        size: cleanText(item.size),

        sku: receiptSkuByVariantId.get(cleanText(item.variantId)) || null,

        quantity: item.quantity,

        unitPrice:
          typeof item.unitPrice === "number" && Number.isFinite(item.unitPrice)
            ? Math.max(0, item.unitPrice)
            : 0,
      })),
    });

    if (!adminEmailResult.success) {
      console.error(
        `Admin order notification failed for order ${authoritativeOrderNumber}:`,
        adminEmailResult.message,
      );
    }
  } catch (error) {
    console.error(
      `Admin order notification could not be processed for order ${authoritativeOrderNumber}:`,
      error,
    );
  }

  try {
    const stockNotificationResults = await processStockNotificationsForVariants(
      input.items.map((item) => item.variantId),
    );

    const stockNotificationErrors = stockNotificationResults.flatMap(
      (notificationResult) => notificationResult.errors,
    );

    if (stockNotificationErrors.length > 0) {
      console.error(
        `Some stock notifications failed after order ${authoritativeOrderNumber}:`,
        stockNotificationErrors,
      );
    }
  } catch (error) {
    console.error(
      `Stock notifications could not be processed after order ${authoritativeOrderNumber}:`,
      error,
    );
  }
  return {
    success: true,

    order_id: result.order_id,

    order_number: authoritativeOrderNumber,

    // ST_CONFIRMATION_MINIMAL_RECEIPT_V1
    receipt_token: /^[a-f0-9]{64}$/i.test(
      String(authoritativeOrder.receipt_token ?? "").trim(),
    )
      ? String(authoritativeOrder.receipt_token).trim()
      : null,

    subtotal,

    discount_amount: discountAmount,

    delivery_fee: deliveryFee,

    total,

    coupon_code: cleanText(authoritativeOrder.coupon_code) || null,

    confirmation_email_sent: emailResult.success,

    confirmation_email_message: emailResult.success
      ? undefined
      : emailResult.message,
  };
}

/**
 * Read-only product configuration counts, plus authenticated
 * receipt recovery for the current user's confirmed order.
 *
 * Configuration counts are not sensitive customer data.
 * Receipt tokens are returned only for an order whose
 * customer email matches the verified signed-in user.
 */
export async function getConfirmationExtras(
  orderId: string,
  variantIds: string[],
): Promise<{
  variantCounts: Record<string, number>;
  receiptToken: string | null;
}> {
  const result: {
    variantCounts: Record<string, number>;
    receiptToken: string | null;
  } = {
    variantCounts: {},
    receiptToken: null,
  };

  const validVariantIds = Array.from(
    new Set(
      (Array.isArray(variantIds) ? variantIds : [])
        .filter(
          (value): value is string =>
            typeof value === "string" &&
            confirmationUuidPattern.test(value),
        )
        .slice(0, 32),
    ),
  );

  const admin = createAdminClient();

  if (validVariantIds.length > 0) {
    const { data: selected, error: selectedError } =
      await admin
        .from("product_variants")
        .select("id, product_id")
        .in("id", validVariantIds);

    if (selectedError) {
      console.error(
        "Configuration count lookup failed:",
        selectedError.message,
      );
    } else {
      const productIds = Array.from(
        new Set(
          (selected ?? [])
            .map((variant) => String(variant.product_id ?? ""))
            .filter(Boolean),
        ),
      );

      if (productIds.length > 0) {
        const { data: siblings, error: siblingsError } =
          await admin
            .from("product_variants")
            .select("product_id")
            .in("product_id", productIds);

        if (siblingsError) {
          console.error(
            "Configuration count lookup failed:",
            siblingsError.message,
          );
        } else {
          const counts = new Map<string, number>();

          for (const sibling of siblings ?? []) {
            const productId = String(sibling.product_id ?? "");

            counts.set(
              productId,
              (counts.get(productId) ?? 0) + 1,
            );
          }

          for (const variant of selected ?? []) {
            const id = String(variant.id ?? "");
            const productId = String(variant.product_id ?? "");

            if (id) {
              result.variantCounts[id] = counts.get(productId) ?? 0;
            }
          }
        }
      }
    }
  }

  // Never recover a receipt from an unverified order ID.
  if (
    typeof orderId !== "string" ||
    !confirmationUuidPattern.test(orderId)
  ) {
    return result;
  }

  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    const verifiedEmail =
      !authError && user?.email
        ? user.email.trim().toLowerCase()
        : null;

    if (!verifiedEmail) {
      return result;
    }

    const { data: order, error: orderError } =
      await admin
        .from("orders")
        .select("id, customer_email, receipt_token")
        .eq("id", orderId)
        .maybeSingle();

    if (orderError || !order) {
      return result;
    }

    const ownerEmail = String(
      order.customer_email ?? "",
    ).trim().toLowerCase();

    // Compare exact normalized email strings.
    if (ownerEmail !== verifiedEmail) {
      return result;
    }

    result.receiptToken = await ensureConfirmedReceiptToken(
      admin,
      orderId,
      order.receipt_token,
    );
  } catch (error) {
    console.error(
      "Confirmed receipt recovery failed:",
      error instanceof Error ? error.message : "Unknown error",
    );
  }

  return result;
}
