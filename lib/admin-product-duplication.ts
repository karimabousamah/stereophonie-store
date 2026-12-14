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

/*
 * ADMIN V94.7 — Organization-only duplication.
 *
 * Retain only brand, category and subcategory selections.
 * Never retain information from the source configuration.
 */

type ProductOrganization = Pick<
  DuplicateInput,
  "brandId" | "categoryIds" | "subcategoryIds"
>;

export function createDuplicateProductSnapshot(
  input: ProductOrganization,
  createId: () => string = () => crypto.randomUUID(),
): DuplicateProductSnapshot {
  return {
    name: "",
    description: "",

    brandId: input.brandId,
    categoryIds: [...new Set(input.categoryIds)],
    subcategoryIds: [...new Set(input.subcategoryIds)],

    placement: {
      featured: false,
      trending: false,
      newArrival: false,
    },

    // Use a fresh blank configuration, equivalent
    // to starting a normal new product.
    variants: [
      {
        clientId: createId(),
        id: null,
        variant_name: "",
        display_position: 0,
        attributes: {},
        sku: "",
        barcode: "",
        regular_price: "",
        sale_price: "",
        stock_quantity: 0,
        low_stock_threshold: 1,
        availability_status: "in_stock",
      },
    ],
  };
}

export function openDuplicateProduct(
  input: DuplicateInput,
): void {
  const token = crypto.randomUUID();
  const snapshot: ProductOrganization = {
    brandId: input.brandId,
    categoryIds: [...new Set(input.categoryIds)],
    subcategoryIds: [...new Set(input.subcategoryIds)],
  };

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
    typeof snapshot.brandId !== "string" ||
    !Array.isArray(snapshot.categoryIds) ||
    !snapshot.categoryIds.every(
      (id: unknown) => typeof id === "string",
    ) ||
    !Array.isArray(snapshot.subcategoryIds) ||
    !snapshot.subcategoryIds.every(
      (id: unknown) => typeof id === "string",
    )
  ) {
    throw new Error("The duplicate information is invalid.");
  }

  return createDuplicateProductSnapshot(snapshot);
}
