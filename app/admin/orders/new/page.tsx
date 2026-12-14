import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";
import OrderCreateManager, {
  type AdminCreateOrderCustomer,
  type AdminCreateOrderProduct,
} from "@/components/admin/order-create-manager";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type ProfileRow = {
  user_id: string;
  first_name: string;
  last_name: string;
  phone_country_code: string;
  phone_number: string;
};

type AddressRow = {
  id: string;
  user_id: string;
  label: string;
  country: string;
  city: string;
  area: string;
  address_line: string;
  building: string | null;
  floor: string | null;
  apartment: string | null;
  landmark: string | null;
  delivery_instructions: string | null;
  is_default: boolean;
  created_at: string;
};

type AdminUserRow = {
  user_id: string;
  is_active: boolean;
};

function clean(value: unknown) {
  return typeof value === "string"
    ? value.trim()
    : "";
}

function normalizeEmail(value: unknown) {
  return clean(value).toLowerCase();
}

function metadataText(
  metadata: Record<string, unknown>,
  key: string,
) {
  return clean(metadata[key]);
}


/*
 * Fetch every registered account, not just Auth page one. Fail visibly
 * if the service cannot return a complete list; do not silently truncate.
 */
async function loadAllCreateOrderAuthUsers(
  admin: ReturnType<typeof createAdminClient>,
) {
  const allUsers: User[] = [];
  const pageSize = 1000;

  for (let page = 1; page <= 200; page += 1) {
    const response = await admin.auth.admin.listUsers({
      page,
      perPage: pageSize,
    });

    if (response.error) {
      return { data: { users: allUsers }, error: response.error };
    }

    const batch = response.data?.users ?? [];
    allUsers.push(...batch);

    if (batch.length < pageSize) {
      return { data: { users: allUsers }, error: null };
    }
  }

  return {
    data: { users: allUsers },
    error: new Error("Customer list exceeded the pagination safety limit."),
  };
}

/* Keep profile and saved-address lookups complete for later Auth pages. */
async function loadAllCreateOrderProfiles(
  admin: ReturnType<typeof createAdminClient>,
) {
  const rows: ProfileRow[] = [];
  const pageSize = 1000;

  for (let page = 0; page < 200; page += 1) {
    const response = await admin
      .from("customer_profiles")
      .select(`
        user_id,
        first_name,
        last_name,
        phone_country_code,
        phone_number
      `)
      .order("user_id", { ascending: true })
      .range(page * pageSize, (page + 1) * pageSize - 1);

    if (response.error) {
      return { data: rows, error: response.error };
    }

    const batch = (response.data ?? []) as ProfileRow[];
    rows.push(...batch);
    if (batch.length < pageSize) return { data: rows, error: null };
  }

  return {
    data: rows,
    error: new Error("Customer profiles exceeded the pagination safety limit."),
  };
}

async function loadAllCreateOrderAddresses(
  admin: ReturnType<typeof createAdminClient>,
) {
  const rows: AddressRow[] = [];
  const pageSize = 1000;

  for (let page = 0; page < 200; page += 1) {
    const response = await admin
      .from("customer_addresses")
      .select(`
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
        is_default,
        created_at
      `)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(page * pageSize, (page + 1) * pageSize - 1);

    if (response.error) {
      return { data: rows, error: response.error };
    }

    const batch = (response.data ?? []) as AddressRow[];
    rows.push(...batch);
    if (batch.length < pageSize) return { data: rows, error: null };
  }

  return {
    data: rows,
    error: new Error("Customer addresses exceeded the pagination safety limit."),
  };
}

export default async function AdminCreateOrderPage() {
  const supabase = await createClient();

  const { data: claimsData } =
    await supabase.auth.getClaims();

  const administratorUserId =
    claimsData?.claims?.sub;

  if (!administratorUserId) {
    redirect("/admin/login");
  }

  const {
    data: administrator,
    error: administratorError,
  } = await supabase
    .from("admin_users")
    .select("role, is_active")
    .eq("user_id", administratorUserId)
    .single();

  if (
    administratorError ||
    !administrator?.is_active
  ) {
    redirect("/admin/login");
  }

  const admin = createAdminClient();

  const [
    usersResult,
    adminUsersResult,
    profilesResult,
    addressesResult,
    productsResult,
  ] = await Promise.all([
    loadAllCreateOrderAuthUsers(admin),

    admin
      .from("admin_users")
      .select("user_id, is_active"),

    loadAllCreateOrderProfiles(admin),

    loadAllCreateOrderAddresses(admin),

    (async () => {
      // Query every published product in stable, 1000-row batches.
      // Keep the existing variant/stock eligibility filtering below unchanged.
      const pageSize = 1000;
      const first = await (
        admin
      .from("products")
      .select(`
        id,
        name,
        slug,
        status,
        availability,
        product_variants (
          id,
          variant_name,
          size,
          display_position,
          sku,
          barcode,
          regular_price,
          sale_price,
          stock_quantity,
          availability_status
        )
      `)
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      )
        .order("id", { ascending: true })
        .range(0, pageSize - 1);
      if (first.error || !first.data || first.data.length < pageSize) return first;

      const allRows = [...first.data];
      for (let pageNumber = 1; ; pageNumber += 1) {
        const response = await (
          admin
      .from("products")
      .select(`
        id,
        name,
        slug,
        status,
        availability,
        product_variants (
          id,
          variant_name,
          size,
          display_position,
          sku,
          barcode,
          regular_price,
          sale_price,
          stock_quantity,
          availability_status
        )
      `)
      .eq("status", "published")
      .order("published_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
        )
          .order("id", { ascending: true })
          .range(pageNumber * pageSize, (pageNumber + 1) * pageSize - 1);
        if (response.error) return response;
        allRows.push(...(response.data ?? []));
        if ((response.data?.length ?? 0) < pageSize) {
          return { ...response, data: allRows };
        }
      }
    })(),
  ]);

  const adminUserIds =
    new Set(
      (
        (adminUsersResult.data ??
          []) as AdminUserRow[]
      )
        .filter(
          (row) =>
            row.is_active === true,
        )
        .map((row) => row.user_id),
    );

  const profiles =
    (profilesResult.data ??
      []) as ProfileRow[];

  const profileByUserId =
    new Map(
      profiles.map((profile) => [
        profile.user_id,
        profile,
      ]),
    );

  const addresses =
    (addressesResult.data ??
      []) as AddressRow[];

  const addressesByUserId =
    new Map<string, AddressRow[]>();

  for (const address of addresses) {
    const existing =
      addressesByUserId.get(
        address.user_id,
      ) ?? [];

    existing.push(address);

    addressesByUserId.set(
      address.user_id,
      existing,
    );
  }

  // ST CREATE ORDER V18: AUTH ACCOUNT CREATION ORDER
  // Use signup time, not profile edits, account logins or alphabetic order.
  const customerCreatedAt = new Map(
    (usersResult.data?.users ?? []).map((user) => [
      user.id,
      Date.parse(user.created_at ?? "") || 0,
    ]),
  );

  const customers:
    AdminCreateOrderCustomer[] =
    (
      usersResult.data?.users ?? []
    )
      .filter((user) => {
        const email =
          normalizeEmail(user.email);

        if (!email) {
          return false;
        }

        /*
         * Do not offer active administrator
         * accounts as normal order customers.
         */
        return !adminUserIds.has(user.id);
      })
      .map((user) => {
        const profile =
          profileByUserId.get(
            user.id,
          );

        const metadata =
          (user.user_metadata ??
            {}) as Record<
            string,
            unknown
          >;

        const firstName =
          clean(
            profile?.first_name,
          ) ||
          metadataText(
            metadata,
            "first_name",
          );

        const lastName =
          clean(
            profile?.last_name,
          ) ||
          metadataText(
            metadata,
            "last_name",
          );

        const countryCode =
          clean(
            profile?.phone_country_code,
          ) ||
          metadataText(
            metadata,
            "phone_country_code",
          );

        const phoneNumber =
          clean(
            profile?.phone_number,
          ) ||
          metadataText(
            metadata,
            "phone",
          );

        const phone = [
          countryCode,
          phoneNumber,
        ]
          .filter(Boolean)
          .join(" ")
          .trim();

        const customerAddresses =
          addressesByUserId.get(
            user.id,
          ) ?? [];

        return {
          id: user.id,
          firstName,
          lastName,
          email:
            normalizeEmail(
              user.email,
            ),
          phone,
          addresses:
            customerAddresses.map(
              (address) => ({
                id: address.id,
                label:
                  clean(
                    address.label,
                  ) ||
                  "Address",
                country:
                  clean(
                    address.country,
                  ) ||
                  "Lebanon",
                city:
                  clean(
                    address.city,
                  ),
                area:
                  clean(
                    address.area,
                  ),
                addressLine:
                  clean(
                    address.address_line,
                  ),
                building:
                  clean(
                    address.building,
                  ),
                floor:
                  clean(
                    address.floor,
                  ),
                apartment:
                  clean(
                    address.apartment,
                  ),
                landmark:
                  clean(
                    address.landmark,
                  ),
                deliveryInstructions:
                  clean(
                    address.delivery_instructions,
                  ),
                isDefault:
                  Boolean(
                    address.is_default,
                  ),
              }),
            ),
        };
      })
      .sort((first, second) => {
        const firstSignup = customerCreatedAt.get(first.id) ?? 0;
        const secondSignup = customerCreatedAt.get(second.id) ?? 0;
        // Newest accounts first; ID breaks ties deterministically.
        return secondSignup - firstSignup || second.id.localeCompare(first.id);
      });

  const products:
    AdminCreateOrderProduct[] =
    (
      productsResult.data ?? []
    )
      .map((product) => {
        const variants =
          [
            ...(
              product.product_variants ??
              []
            ),
          ]
            .sort(
              (
                first,
                second,
              ) => {
                const position =
                  Number(
                    first.display_position ??
                      0,
                  ) -
                  Number(
                    second.display_position ??
                      0,
                  );

                if (position !== 0) {
                  return position;
                }

                return String(
                  first.variant_name ??
                    first.size ??
                    "",
                ).localeCompare(
                  String(
                    second.variant_name ??
                      second.size ??
                      "",
                  ),
                  undefined,
                  {
                    numeric: true,
                  },
                );
              },
            )
            .filter(
              (variant) =>
                (
                  variant.availability_status ===
                    "in_stock" ||
                  variant.availability_status ===
                    "low_stock"
                ) &&
                Number(
                  variant.stock_quantity ??
                    0,
                ) > 0,
            )
            .map(
              (
                variant,
                index,
              ) => ({
                id:
                  String(
                    variant.id,
                  ),
                name:
                  clean(
                    variant.variant_name,
                  ) ||
                  clean(
                    variant.size,
                  ) ||
                  `Configuration ${index + 1}`,
                size:
                  clean(
                    variant.size,
                  ),
                sku:
                  clean(
                    variant.sku,
                  ),
                barcode:
                  clean(
                    variant.barcode,
                  ),
                regularPrice:
                  Number(
                    variant.regular_price ??
                      0,
                  ),
                salePrice:
                  variant.sale_price ===
                    null ||
                  variant.sale_price ===
                    undefined
                    ? null
                    : Number(
                        variant.sale_price,
                      ),
                stockQuantity:
                  Number(
                    variant.stock_quantity ??
                      0,
                  ),
                availabilityStatus:
                  String(
                    variant.availability_status ??
                      "",
                  ),
              }),
            );

        return {
          id:
            String(
              product.id,
            ),
          name:
            clean(
              product.name,
            ),
          slug:
            clean(
              product.slug,
            ),
          variants,
        };
      })
      .filter(
        (product) =>
          product.variants.length > 0,
      );

  const loadingWarnings = [
    usersResult.error
      ? "Registered customers could not be loaded completely."
      : "",
    profilesResult.error
      ? "Customer profiles could not be loaded completely."
      : "",
    addressesResult.error
      ? "Customer addresses could not be loaded completely."
      : "",
    productsResult.error
      ? "Products could not be loaded completely."
      : "",
  ].filter(Boolean);

  return (
    <AdminShell
      role={administrator.role}
      pageTitle="Create order"
      pageDescription="Create an order on behalf of an existing customer or enter a guest customer manually."
    >
      <main className="st-admin-order-create-page st-admin-fluid-workspace">
        <div className="st-admin-order-create-page__inner">
          <OrderCreateManager
            customers={customers}
            products={products}
            loadingWarnings={
              loadingWarnings
            }
          />
        </div>
      </main>
    </AdminShell>
  );
}
