import type {
  AdminElectronicsVariant,
} from "@/components/admin/products/electronics-variant-editor";

type Placement = {
  featured: boolean;
  trending: boolean;
  newArrival: boolean;
};

type DuplicateInput = {
  name: string;
  description: string;
  brandId: string;
  categoryIds: string[];
  subcategoryIds: string[];
  placement: Placement;
  variants: Pick<
    AdminElectronicsVariant,
    "attributes" | "display_position" | "availability_status"
  >[];
};

export type DuplicateProductSnapshot = {
  name: string;
  description: string;
  brandId: string;
  categoryIds: string[];
  subcategoryIds: string[];
  placement: Placement;
  variants: AdminElectronicsVariant[];
};

const storagePrefix =
  "stereophonie:admin:duplicate-product:v1:";

const excludedAttributes = new Set([
  "image",
  "images",
  "image_id",
  "image_ids",
  "image_url",
  "image_urls",
  "photo",
  "photos",
  "photo_url",
  "photo_urls",
  "thumbnail",
  "thumbnail_url",
  "primary_image",
  "primary_image_url",
  "storage_path",
  "configuration_image",
  "configuration_image_url",
  "sku",
  "barcode",
  "regular_price",
  "sale_price",
  "stock_quantity",
  "low_stock_threshold",
]);

function copyAttributes(
  attributes: Record<string, string>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(attributes ?? {}).filter(([key, value]) => {
      const normalized = key
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");

      return (
        typeof value === "string" &&
        !excludedAttributes.has(normalized)
      );
    }),
  );
}

export function createDuplicateProductSnapshot(
  input: DuplicateInput,
  createId: () => string = () => crypto.randomUUID(),
): DuplicateProductSnapshot {
  const ordered = [...input.variants].sort(
    (first, second) =>
      Number(first.display_position ?? 0) -
      Number(second.display_position ?? 0),
  );

  const variants: AdminElectronicsVariant[] =
    ordered.map((variant, index) => ({
      clientId: createId(),
      id: null,
      variant_name: "",
      display_position: index,
      attributes: copyAttributes(variant.attributes),
      sku: "",
      barcode: "",
      regular_price: "",
      sale_price: "",
      stock_quantity: "",
      low_stock_threshold: 1,
      availability_status:
        variant.availability_status === "coming_soon" ||
        variant.availability_status === "ask_for_price"
          ? variant.availability_status
          : "in_stock",
    }));

  if (variants.length === 0) {
    variants.push({
      clientId: createId(),
      id: null,
      variant_name: "",
      display_position: 0,
      attributes: {},
      sku: "",
      barcode: "",
      regular_price: "",
      sale_price: "",
      stock_quantity: "",
      low_stock_threshold: 1,
      availability_status: "in_stock",
    });
  }

  return {
    name: input.name,
    description: input.description,
    brandId: input.brandId,
    categoryIds: [...new Set(input.categoryIds)],
    subcategoryIds: [...new Set(input.subcategoryIds)],
    placement: {
      featured: Boolean(input.placement.featured),
      trending: Boolean(input.placement.trending),
      newArrival: Boolean(input.placement.newArrival),
    },
    variants,
  };
}

export function openDuplicateProduct(
  input: DuplicateInput,
): void {
  const token = crypto.randomUUID();
  const snapshot = createDuplicateProductSnapshot(input);

  const tab = window.open("about:blank", "_blank");

  if (!tab) {
    throw new Error(
      "Allow pop-ups for this website and try duplicating again.",
    );
  }

  try {
    tab.sessionStorage.setItem(
      storagePrefix + token,
      JSON.stringify(snapshot),
    );

    tab.opener = null;

    tab.location.replace(
      `/admin/products/new?duplicate=${encodeURIComponent(token)}`,
    );
  } catch {
    tab.close();

    throw new Error(
      "The duplicate could not be opened. Your original product is unchanged.",
    );
  }
}

export function readDuplicateProduct(
  token: string,
): DuplicateProductSnapshot {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      token,
    )
  ) {
    throw new Error("Invalid duplicate product reference.");
  }

  const raw = window.sessionStorage.getItem(
    storagePrefix + token,
  );

  if (!raw) {
    throw new Error(
      "This duplicate is no longer available. Return to the original product and try again.",
    );
  }

  const snapshot = JSON.parse(raw);

  if (
    !snapshot ||
    typeof snapshot.name !== "string" ||
    typeof snapshot.description !== "string" ||
    typeof snapshot.brandId !== "string" ||
    !Array.isArray(snapshot.categoryIds) ||
    !snapshot.categoryIds.every(
      (id: unknown) => typeof id === "string",
    ) ||
    !Array.isArray(snapshot.subcategoryIds) ||
    !snapshot.subcategoryIds.every(
      (id: unknown) => typeof id === "string",
    ) ||
    !snapshot.placement ||
    typeof snapshot.placement !== "object" ||
    !Array.isArray(snapshot.variants) ||
    !snapshot.variants.every(
      (variant: unknown) =>
        variant !== null &&
        typeof variant === "object",
    )
  ) {
    throw new Error("The duplicate information is invalid.");
  }

  return createDuplicateProductSnapshot(snapshot);
}
