"use server";

import { revalidatePath, updateTag } from "next/cache";

import {
  SHOP_CATALOGUE_CACHE_TAG,
  STOREFRONT_CATEGORY_CACHE_TAG,
  STOREFRONT_RECOMMENDATION_CACHE_TAG,
} from "@/lib/storefront-cache-tags";


import { createClient } from "@/lib/supabase/server";

export type InlineCategoryResult =
  | {
      ok: true;
      category: {
        id: string;
        name: string;
      };
      created: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export type InlineCategoryHierarchyResult =
  | {
      ok: true;
      categories: {
        id: string;
        name: string;
      }[];
      subcategories: {
        id: string;
        category_id: string;
        parent_subcategory_id: string | null;
        name: string;
      }[];
    }
  | {
      ok: false;
      error: string;
    };

export type InlineSubcategoryResult =
  | {
      ok: true;
      category: {
        id: string;
        name: string;
        categoryId: string;
        parentSubcategoryId: string | null;
      };
      created: true;
    }
  | {
      ok: false;
      error: string;
    };


/*
 * ADMIN V94.6 — Shared organization records.
 *
 * A rename changes the label of an existing record.
 * It does not create a replacement record, change its ID,
 * remove product assignments or change its storefront URL.
 */
function refreshRenamedOrganization() {
  updateTag(SHOP_CATALOGUE_CACHE_TAG);
  updateTag(STOREFRONT_CATEGORY_CACHE_TAG);
  updateTag(STOREFRONT_RECOMMENDATION_CACHE_TAG);
  updateTag("storefront-shop-category-filters");
  updateTag("storefront-shop-brand-filters");

  revalidatePath("/admin/brands");
  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  revalidatePath("/admin/products/new");
  revalidatePath("/admin/products/[productId]", "page");
  revalidatePath("/shop");
  revalidatePath("/shop/[slug]", "page");
  revalidatePath("/api/storefront/header-categories");
  revalidatePath("/");
}

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

async function requireAdministrator() {
  const supabase = await createClient();

  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) {
    return null;
  }

  const { data: administrator, error } = await supabase
    .from("admin_users")
    .select("is_active")
    .eq("user_id", userId)
    .single();

  if (error || !administrator?.is_active) {
    return null;
  }

  return supabase;
}

export type InlineCategoryRenameResult =
  | {
      ok: true;
      category: {
        id: string;
        name: string;
      };
    }
  | {
      ok: false;
      error: string;
    };

export async function renameCategoryInline(
  categoryId: string,
  rawName: string,
): Promise<InlineCategoryRenameResult> {
  const supabase = await requireAdministrator();

  if (!supabase) {
    return {
      ok: false,
      error: "Administrator authentication is required.",
    };
  }

  const id = categoryId.trim();
  const name = rawName.replace(/\s+/g, " ").trim();

  if (!id) {
    return {
      ok: false,
      error: "Category could not be identified.",
    };
  }

  if (!name) {
    return {
      ok: false,
      error: "Enter a category name.",
    };
  }

  if (name.length > 120) {
    return {
      ok: false,
      error: "Category name is too long.",
    };
  }

  const slug = slugify(name);

  if (!slug) {
    return {
      ok: false,
      error: "Enter a valid category name.",
    };
  }

  const { data: duplicate, error: duplicateError } = await supabase
    .from("categories")
    .select("id")
    .ilike("name", name)
    .neq("id", id)
    .limit(1)
    .maybeSingle();

  if (duplicateError) {
    return {
      ok: false,
      error: duplicateError.message,
    };
  }

  if (duplicate) {
    return {
      ok: false,
      error: "A category with this name already exists.",
    };
  }

  const { data: updatedCategory, error } = await supabase
    .from("categories")
    .update({
      name,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id, name")
    .single();

  if (error || !updatedCategory) {
    return {
      ok: false,
      error: error?.message ?? "The category could not be renamed.",
    };
  }

  refreshRenamedOrganization();

  return {
    ok: true,
    category: updatedCategory,
  };
}

export async function renameSubcategoryInline(
  subcategoryId: string,
  rawName: string,
): Promise<InlineCategoryRenameResult> {
  const supabase =
    await requireAdministrator();

  if (!supabase) {
    return {
      ok: false,
      error:
        "Administrator authentication is required.",
    };
  }

  const id =
    subcategoryId.trim();

  const name =
    rawName
      .replace(/\s+/g, " ")
      .trim();

  if (!id) {
    return {
      ok: false,
      error:
        "Subcategory could not be identified.",
    };
  }

  if (!name) {
    return {
      ok: false,
      error:
        "Enter a subcategory name.",
    };
  }

  if (name.length > 120) {
    return {
      ok: false,
      error:
        "Subcategory name is too long.",
    };
  }

  const slug =
    slugify(name);

  if (!slug) {
    return {
      ok: false,
      error:
        "Enter a valid subcategory name.",
    };
  }

  /*
   * Load the current hierarchy location so duplicate checking
   * is limited to this exact sibling directory.
   *
   * Example:
   *
   * Gaming
   *   Gaming Headsets
   *
   * Audio
   *   Headsets
   *
   * Similar names in unrelated branches are allowed.
   */
  const {
    data: currentSubcategory,
    error: currentError,
  } = await supabase
    .from("subcategories")
    .select(
      "id, category_id, parent_subcategory_id",
    )
    .eq("id", id)
    .single();

  if (
    currentError ||
    !currentSubcategory
  ) {
    return {
      ok: false,
      error:
        currentError?.message ??
        "The subcategory could not be loaded.",
    };
  }

  const duplicateQuery =
    supabase
      .from("subcategories")
      .select("id")
      .eq(
        "category_id",
        currentSubcategory.category_id,
      )
      .ilike("name", name)
      .neq("id", id)
      .limit(1);

  const {
    data: duplicate,
    error: duplicateError,
  } =
    currentSubcategory.parent_subcategory_id
      ? await duplicateQuery
          .eq(
            "parent_subcategory_id",
            currentSubcategory.parent_subcategory_id,
          )
          .maybeSingle()
      : await duplicateQuery
          .is(
            "parent_subcategory_id",
            null,
          )
          .maybeSingle();

  if (duplicateError) {
    return {
      ok: false,
      error:
        duplicateError.message,
    };
  }

  if (duplicate) {
    return {
      ok: false,
      error:
        "A subcategory with this name already exists in this directory.",
    };
  }

  /*
   * Match the existing Category inline-rename behavior:
   * change the display name while preserving the stored slug.
   *
   * This avoids unexpectedly changing Storefront URLs merely
   * because an administrator corrected a display name.
   */
  const {
    data: updatedSubcategory,
    error,
  } = await supabase
    .from("subcategories")
    .update({
      name,
    })
    .eq("id", id)
    .select("id, name")
    .single();

  if (
    error ||
    !updatedSubcategory
  ) {
    return {
      ok: false,
      error:
        error?.message ??
        "The subcategory could not be renamed.",
    };
  }

  /*
   * Refresh every surface that can display Category hierarchy
   * names without navigating the Product editor away.
   */
  refreshRenamedOrganization();

  return {
    ok: true,
    category: updatedSubcategory,
  };
}


export async function loadCategoryCreationHierarchyInline(): Promise<InlineCategoryHierarchyResult> {
  const supabase = await requireAdministrator();

  if (!supabase) {
    return {
      ok: false,
      error: "Administrator authentication is required.",
    };
  }

  const [categoriesResult, subcategoriesResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name")
      .order("name", {
        ascending: true,
      }),

    supabase
      .from("subcategories")
      .select("id, category_id, parent_subcategory_id, name")
      .eq("is_active", true)
      .order("sort_order", {
        ascending: true,
      })
      .order("name", {
        ascending: true,
      }),
  ]);

  if (categoriesResult.error || subcategoriesResult.error) {
    return {
      ok: false,
      error:
        categoriesResult.error?.message ??
        subcategoriesResult.error?.message ??
        "The category hierarchy could not be loaded.",
    };
  }

  return {
    ok: true,
    categories: categoriesResult.data ?? [],
    subcategories: subcategoriesResult.data ?? [],
  };
}

export async function createSubcategoryInline(
  rawName: string,
  rawCategoryId: string,
  rawParentSubcategoryId: string | null,
): Promise<InlineSubcategoryResult> {
  const supabase = await requireAdministrator();

  if (!supabase) {
    return {
      ok: false,
      error: "Administrator authentication is required.",
    };
  }

  const name = rawName.replace(/\s+/g, " ").trim();
  const categoryId = rawCategoryId.trim();
  const parentSubcategoryId =
    rawParentSubcategoryId?.trim() || null;

  if (!name) {
    return {
      ok: false,
      error: "Enter a subcategory name.",
    };
  }

  if (name.length > 120) {
    return {
      ok: false,
      error: "Subcategory name is too long.",
    };
  }

  if (!categoryId) {
    return {
      ok: false,
      error: "Choose the category this subcategory belongs to.",
    };
  }

  const slug = slugify(name);

  if (!slug) {
    return {
      ok: false,
      error: "Enter a valid subcategory name.",
    };
  }

  const { data: rootCategory, error: rootError } =
    await supabase
      .from("categories")
      .select("id")
      .eq("id", categoryId)
      .maybeSingle();

  if (rootError || !rootCategory) {
    return {
      ok: false,
      error:
        rootError?.message ??
        "The selected category could not be loaded.",
    };
  }

  if (parentSubcategoryId) {
    const { data: parent, error: parentError } =
      await supabase
        .from("subcategories")
        .select("id, category_id")
        .eq("id", parentSubcategoryId)
        .maybeSingle();

    if (parentError || !parent) {
      return {
        ok: false,
        error:
          parentError?.message ??
          "The selected parent subcategory could not be loaded.",
      };
    }

    if (parent.category_id !== categoryId) {
      return {
        ok: false,
        error:
          "The selected parent belongs to another category.",
      };
    }
  }

  const duplicateQuery = supabase
    .from("subcategories")
    .select("id")
    .eq("category_id", categoryId)
    .ilike("name", name)
    .limit(1);

  const {
    data: duplicate,
    error: duplicateError,
  } = parentSubcategoryId
    ? await duplicateQuery
        .eq(
          "parent_subcategory_id",
          parentSubcategoryId,
        )
        .maybeSingle()
    : await duplicateQuery
        .is(
          "parent_subcategory_id",
          null,
        )
        .maybeSingle();

  if (duplicateError) {
    return {
      ok: false,
      error: duplicateError.message,
    };
  }

  if (duplicate) {
    return {
      ok: false,
      error:
        "A subcategory with this name already exists in this location.",
    };
  }

  const siblingOrderQuery = supabase
    .from("subcategories")
    .select("sort_order")
    .eq("category_id", categoryId)
    .order("sort_order", {
      ascending: false,
    })
    .limit(1);

  const {
    data: siblingRows,
    error: siblingError,
  } = parentSubcategoryId
    ? await siblingOrderQuery.eq(
        "parent_subcategory_id",
        parentSubcategoryId,
      )
    : await siblingOrderQuery.is(
        "parent_subcategory_id",
        null,
      );

  if (siblingError) {
    return {
      ok: false,
      error: siblingError.message,
    };
  }

  const sortOrder =
    Number(siblingRows?.[0]?.sort_order ?? 0) + 1;

  const {
    data: createdSubcategory,
    error: createError,
  } = await supabase
    .from("subcategories")
    .insert({
      category_id: categoryId,
      parent_subcategory_id: parentSubcategoryId,
      name,
      slug,
      description: null,
      sort_order: sortOrder,
      is_active: true,
    })
    .select(
      "id, name, category_id, parent_subcategory_id",
    )
    .single();

  if (createError || !createdSubcategory) {
    return {
      ok: false,
      error:
        createError?.message ??
        "The subcategory could not be created.",
    };
  }

  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  revalidatePath("/shop");
  revalidatePath("/");
  revalidatePath("/api/storefront/header-categories");

  return {
    ok: true,
    category: {
      id: createdSubcategory.id,
      name: createdSubcategory.name,
      categoryId: createdSubcategory.category_id,
      parentSubcategoryId:
        createdSubcategory.parent_subcategory_id,
    },
    created: true,
  };
}


export async function createCategoryInline(
  rawName: string,
): Promise<InlineCategoryResult> {
  const supabase = await requireAdministrator();

  if (!supabase) {
    return {
      ok: false,
      error: "Administrator authentication is required.",
    };
  }

  const name = rawName.replace(/\s+/g, " ").trim();

  if (!name) {
    return {
      ok: false,
      error: "Enter a category name.",
    };
  }

  if (name.length > 120) {
    return {
      ok: false,
      error: "Category name is too long.",
    };
  }

  const slug = slugify(name);

  if (!slug) {
    return {
      ok: false,
      error: "Enter a valid category name.",
    };
  }

  const { data: existingCategory, error: existingError } = await supabase
    .from("categories")
    .select("id, name")
    .eq("slug", slug)
    .maybeSingle();

  if (existingError) {
    return {
      ok: false,
      error: existingError.message,
    };
  }

  if (existingCategory) {
    return {
      ok: true,
      category: existingCategory,
      created: false,
    };
  }

  const { data: createdCategory, error: createError } = await supabase
    .from("categories")
    .insert({
      name,
      slug,
      description: null,
      sort_order: 0,
      is_active: true,
      show_on_homepage: false,
    })
    .select("id, name")
    .single();

  if (createError || !createdCategory) {
    const { data: raceExisting } = await supabase
      .from("categories")
      .select("id, name")
      .eq("slug", slug)
      .maybeSingle();

    if (raceExisting) {
      return {
        ok: true,
        category: raceExisting,
        created: false,
      };
    }

    return {
      ok: false,
      error: createError?.message ?? "The category could not be created.",
    };
  }

  revalidatePath("/admin/categories");
  revalidatePath("/admin/products");
  revalidatePath("/shop");
  revalidatePath("/");

  return {
    ok: true,
    category: createdCategory,
    created: true,
  };
}
