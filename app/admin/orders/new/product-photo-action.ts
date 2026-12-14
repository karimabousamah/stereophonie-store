"use server";

// ST ADMIN CREATE ORDER V53 STEP 02 PHOTOS ONLY
// Read-only, administrator-authenticated and loaded only for visible Step 02 rows.
// No changes to existing order creation, products loading, or checkout actions.

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { storefrontPrimaryImageForVariant } from "@/lib/storefront-product-media";

type PhotoRequest = {
  productId: string;
  variantId: string;
};

type ImageRow = {
  id: string;
  product_id: string;
  image_url: string | null;
  storage_path: string | null;
  position: number | null;
  is_primary: boolean | null;
};

type AssignmentRow = {
  image_id: string;
  variant_id: string;
  position: number | null;
  is_primary: boolean | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }
  return result;
}

export async function loadCreateOrderProductPhotos(
  input: PhotoRequest[],
): Promise<Record<string, string | null>> {
  if (!Array.isArray(input) || input.length === 0 || input.length > 80) {
    return {};
  }

  const requested = input.filter(
    (item) => item && UUID.test(item.productId) && UUID.test(item.variantId),
  );
  if (!requested.length) return {};

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId || typeof userId !== "string") {
    throw new Error("Administrator authentication required.");
  }

  const { data: administrator, error: adminError } = await supabase
    .from("admin_users")
    .select("is_active")
    .eq("user_id", userId)
    .single();
  if (adminError || administrator?.is_active !== true) {
    throw new Error("Administrator access required.");
  }

  const admin = createAdminClient();
  const productIds = [...new Set(requested.map((item) => item.productId))];
  const variantIds = [...new Set(requested.map((item) => item.variantId))];
  const images: ImageRow[] = [];
  const assignments: AssignmentRow[] = [];

  // Small batches avoid long PostgREST URLs, and pagination avoids the 1,000-row cap.
  for (const productBatch of chunks(productIds, 25)) {
    for (let from = 0; ; from += 400) {
      const result = await admin
        .from("product_images")
        .select("id, product_id, image_url, storage_path, position, is_primary")
        .in("product_id", productBatch)
        .order("product_id", { ascending: true })
        .order("position", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + 399);
      if (result.error) throw new Error("Unable to load product photographs.");
      const batch = (result.data ?? []) as ImageRow[];
      images.push(...batch);
      if (batch.length < 400) break;
    }
  }

  // Fetch only media assignments for requested configurations, not other products.
  for (const variantBatch of chunks(variantIds, 25)) {
    for (let from = 0; ; from += 400) {
      const result = await admin
        .from("product_image_variants")
        .select("image_id, variant_id, position, is_primary")
        .in("variant_id", variantBatch)
        .order("variant_id", { ascending: true })
        .order("position", { ascending: true })
        .order("image_id", { ascending: true })
        .range(from, from + 399);
      if (result.error) throw new Error("Unable to load product photo assignments.");
      const batch = (result.data ?? []) as AssignmentRow[];
      assignments.push(...batch);
      if (batch.length < 400) break;
    }
  }

  const assignmentsByImageId = new Map<string, AssignmentRow[]>();
  for (const assignment of assignments) {
    const list = assignmentsByImageId.get(assignment.image_id) ?? [];
    list.push(assignment);
    assignmentsByImageId.set(assignment.image_id, list);
  }

  const imagesByProductId = new Map<string, ImageRow[]>();
  for (const image of images) {
    const list = imagesByProductId.get(image.product_id) ?? [];
    list.push(image);
    imagesByProductId.set(image.product_id, list);
  }

  const answer: Record<string, string | null> = {};
  for (const { productId, variantId } of requested) {
    const variantsImages = (imagesByProductId.get(productId) ?? []).map(
      (image) => ({
        ...image,
        position: image.position ?? 0,
        is_primary: image.is_primary ?? false,
        product_image_variants: (assignmentsByImageId.get(image.id) ?? []).map(
          (assignment) => ({
            variant_id: assignment.variant_id,
            position: assignment.position ?? 0,
            is_primary: assignment.is_primary ?? false,
          }),
        ),
      }),
    );

    // Uses the same configuration-first image selection as the storefront.
    const best = storefrontPrimaryImageForVariant(variantsImages, variantId);
    let imageUrl = best?.image_url?.trim() || null;
    if (!imageUrl && best?.storage_path) {
      imageUrl = admin.storage
        .from("product-images")
        .getPublicUrl(best.storage_path).data.publicUrl || null;
    }
    answer[variantId] = imageUrl;
  }
  return answer;
}
