"use client";

import "./duplicate-product-loading.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Save,
  Send,
  Diamond,
  Star,
  TrendingUp,
} from "lucide-react";

import { createProduct } from "./actions";
import {
  openDuplicateProduct,
  readDuplicateProduct,
  type DuplicateProductSnapshot,
} from "@/lib/admin-product-duplication";
import {
  uploadImagesBeforeProductSubmission,
  type DirectUploadSelectedImage,
} from "./direct-upload-client";
import ImageUploader from "./image-uploader";

import ProductBrandPicker from "@/components/admin/product-brand-picker";
import ProductOrganizationMultiPicker from "@/components/admin/product-organization-multi-picker";
import ElectronicsVariantEditor, {
  type AdminElectronicsVariant,
} from "@/components/admin/products/electronics-variant-editor";

import ProductSaveBar from "@/components/admin/products/v2/product-save-bar";
import {
  ProductCard,
  ProductSidebarCard,
  ProductWorkspace,
} from "@/components/admin/products/v2/product-workspace";
import { smoothScrollProductResultToTop } from "@/components/admin/product-save-result-scroll";
import ProductActionNotice from "@/components/admin/products/product-action-notice";

type Category = {
  id: string;
  name: string;
};

type Subcategory = {
  id: string;
  category_id: string;
  parent_subcategory_id: string | null;
  name: string;
};

type Brand = {
  id: string;
  name: string;
};

type ProductFormProps = {
  categories: Category[];
  subcategories: Subcategory[];

  brands: Brand[];
  errorMessage?: string;
  duplicateToken?: string;
};

function createInitialVariants(): AdminElectronicsVariant[] {
  return [
    {
      clientId: crypto.randomUUID(),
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
  ];
}

function SectionHeader({
  number,
  title,
  description,
}: {
  number: string;
  title: string;
  description: string;
}) {
  return (
    <div className="flex gap-3 border-b border-white/10 px-5 py-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.035] text-[10px] font-semibold text-white/40">
        {number}
      </span>

      <div>
        <h2 className="text-xl font-semibold tracking-[-0.02em]">{title}</h2>

        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/35">
          {description}
        </p>
      </div>
    </div>
  );
}

export default function ProductForm(props: ProductFormProps) {
  const token = props.duplicateToken;

  const [loaded, setLoaded] = useState<{
    token: string;
    snapshot?: DuplicateProductSnapshot;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!token) return;

    try {
      const snapshot = readDuplicateProduct(token);

      const validOrganization =
        (!snapshot.brandId ||
          props.brands.some(
            (brand) => brand.id === snapshot.brandId,
          )) &&
        snapshot.categoryIds.every(
          (id) => props.categories.some(
            (category) => category.id === id,
          ),
        ) &&
        snapshot.subcategoryIds.every(
          (id) => props.subcategories.some(
            (subcategory) => subcategory.id === id,
          ),
        );

      if (!validOrganization) {
        throw new Error(
          "A copied brand or category is no longer available. Review the original product organization before duplicating.",
        );
      }

      setLoaded({ token, snapshot });
    } catch (error) {
      setLoaded({
        token,
        error:
          error instanceof Error
            ? error.message
            : "The duplicate could not be loaded.",
      });
    }
  }, [
    token,
    props.brands,
    props.categories,
    props.subcategories,
  ]);

  if (!token) {
    return <ProductFormEditor {...props} />;
  }

  if (!loaded || loaded.token !== token) {
    return (
      <div
        className="st-duplicate-loading"
        ref={positionDuplicateLoading}
      >
        <span
          className="st-duplicate-loading__accessible-status"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          Preparing duplicate product. Setting up your new product editor.
        </span>

        <div
          className="st-duplicate-loading__card"
          aria-hidden="true"
        >
          <div
            className="st-duplicate-loading__visual"
            aria-hidden="true"
          >
            <span className="st-duplicate-loading__ring" />
            <svg
              viewBox="0 0 48 48"
              fill="none"
              className="st-duplicate-loading__icon"
            >
              <rect
                x="10" y="8" width="21" height="27" rx="4"
                stroke="currentColor" strokeWidth="1.6"
                opacity=".42"
              />
              <rect
                x="17" y="15" width="21" height="27" rx="4"
                fill="white"
                stroke="currentColor" strokeWidth="1.7"
              />
              <path
                d="M23 23H32 M23 28H32 M23 33H29"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="st-duplicate-loading__title">
            Preparing duplicate product
          </div>

          <div className="st-duplicate-loading__description">
            Setting up your new product editor.
          </div>

          <div
            className="st-duplicate-loading__progress"
            aria-hidden="true"
          >
            <span />
          </div>
        </div>
      </div>
    );
  }

  if (!loaded.snapshot) {
    return (
      <div>
        <ProductActionNotice
          variant="error"
          title="Product not duplicated"
          message={loaded.error ?? "The duplicate could not be loaded."}
        />
        <a href="/admin/products/new">Open a blank product editor</a>
      </div>
    );
  }

  return (
    <ProductFormEditor
      key={token}
      {...props}
      duplicate={loaded.snapshot}
    />
  );
}

function ProductFormEditor({
  categories: initialCategories,
  subcategories: initialSubcategories,
  brands,
  errorMessage,
  duplicate,
}: ProductFormProps & {
  duplicate?: DuplicateProductSnapshot;
}) {
  const [categories, setCategories] =
    useState<typeof initialCategories>(initialCategories);
  const [subcategories, setSubcategories] =
    useState<typeof initialSubcategories>(initialSubcategories);

  /*
   * ADMIN V94.6 — Synchronize refreshed catalogue names.
   *
   * Keep selected IDs independent from their display names.
   * A server refresh must not reset product selections.
   */
  useEffect(() => {
    setCategories(initialCategories);
  }, [initialCategories]);

  useEffect(() => {
    setSubcategories(initialSubcategories);
  }, [initialSubcategories]);

  const formRef = useRef<HTMLFormElement>(null);
  const directUploadedImagesInputRef = useRef<HTMLInputElement>(null);

  /*
   * Preserve exactly which publishing action the administrator
   * selected while images are prepared before the final
   * server submission.
   */
  const pendingIntentRef = useRef<"draft" | "publish">("draft");

  /*
   * Hidden form field is updated imperatively because changing
   * a React ref does not itself trigger a re-render.
   */
  const resolvedIntentInputRef = useRef<HTMLInputElement>(null);
  const [productName, setProductName] =
    useState(duplicate?.name ?? "");

  const [productDescription, setProductDescription] =
    useState(duplicate?.description ?? "");

  const [duplicateError, setDuplicateError] = useState("");
  const [selectedImages, setSelectedImages] = useState<
    DirectUploadSelectedImage[]
  >([]);
  const [directUploadedImagesJson, setDirectUploadedImagesJson] =
    useState("[]");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadPercentage, setUploadPercentage] = useState(0);
  const [uploadFileName, setUploadFileName] = useState("");
  const [submissionError, setSubmissionError] = useState("");

  const [submissionPhase, setSubmissionPhase] = useState<
    "idle" | "preparing" | "uploading" | "saving" | "stopping"
  >("idle");

  const [activeSubmissionIntent, setActiveSubmissionIntent] = useState<
    "draft" | "publish"
  >("draft");

  /*
   * Cancellation is cooperative until the final Server Action handoff.
   *
   * Once requestSubmit() hands the form to Next.js / the server,
   * cancellation is intentionally disabled because hiding the UI would
   * not reliably cancel a database write already in progress.
   */
  const cancelSubmissionRef = useRef(false);

  const [variants, setVariants] = useState<AdminElectronicsVariant[]>(
    () => duplicate?.variants ?? createInitialVariants(),
  );

  const [placementSelection, setPlacementSelection] = useState(
    duplicate?.placement ?? {
      featured: false,
      trending: false,
      newArrival: false,
    },
  );

  const [
    selectedCategoryIds,
    setSelectedCategoryIds,
  ] = useState<string[]>(duplicate?.categoryIds ?? []);

  const [
    selectedSubcategoryIds,
    setSelectedSubcategoryIds,
  ] = useState<string[]>(duplicate?.subcategoryIds ?? []);

  const [selectedBrandId, setSelectedBrandId] =
    useState(duplicate?.brandId ?? "");

  const [selectedBrandName, setSelectedBrandName] =
    useState(
      brands.find(
        (brand) => brand.id === duplicate?.brandId,
      )?.name ?? "",
    );

  useEffect(() => {
    const currentBrand = brands.find(
      (brand) => brand.id === selectedBrandId,
    );

    if (currentBrand) {
      setSelectedBrandName(currentBrand.name);
    }
  }, [brands, selectedBrandId]);

  const selectedSubcategoryRows =
    useMemo(
      () =>
        selectedSubcategoryIds.flatMap(
          (id) => {
            const subcategory =
              subcategories.find(
                (candidate) =>
                  candidate.id === id,
              );

            return subcategory
              ? [subcategory]
              : [];
          },
        ),
      [
        selectedSubcategoryIds,
        subcategories,
      ],
    );

  /*
   * Translate the new independent selectors back into the
   * existing canonical + additional-placement database contract.
   */
  const organizationAssignments =
    useMemo(
      () => {
        const assignments: {
          category_id: string;
          subcategory_id: string | null;
        }[] = [];

        for (
          const categoryId
          of selectedCategoryIds
        ) {
          const categorySubcategories =
            selectedSubcategoryRows.filter(
              (subcategory) =>
                subcategory.category_id ===
                categoryId,
            );

          if (
            categorySubcategories.length ===
            0
          ) {
            assignments.push({
              category_id:
                categoryId,
              subcategory_id:
                null,
            });

            continue;
          }

          for (
            const subcategory
            of categorySubcategories
          ) {
            assignments.push({
              category_id:
                categoryId,
              subcategory_id:
                subcategory.id,
            });
          }
        }

        /*
         * INDEPENDENT_SUBCATEGORY_PLACEMENTS_V17
         *
         * Category and Subcategory are independent selectors.
         * A subcategory remains a valid placement even when its
         * own root category was not separately selected above.
         */
        for (
          const subcategory
          of selectedSubcategoryRows
        ) {
          if (
            selectedCategoryIds.includes(
              subcategory.category_id,
            )
          ) {
            continue;
          }

          assignments.push({
            category_id:
              subcategory.category_id,
            subcategory_id:
              subcategory.id,
          });
        }

        return assignments;
      },
      [
        selectedCategoryIds,
        selectedSubcategoryRows,
      ],
    );

  const primaryOrganizationAssignment =
    organizationAssignments[0] ??
    null;

  const selectedCategoryId =
    primaryOrganizationAssignment
      ?.category_id ?? "";

  const selectedSubcategoryId =
    primaryOrganizationAssignment
      ?.subcategory_id ?? "";

  const selectedCategoryName =
    categories.find(
      (category) =>
        category.id ===
        selectedCategoryId,
    )?.name ?? "";

  const additionalCategoryAssignments =
    organizationAssignments.slice(
      1,
    );

  const availableSubcategoryOptions =
    useMemo(
      () =>
        subcategories.map(
          (subcategory) => ({
            id:
              subcategory.id,
            name:
              subcategory.name,
          }),
        ),
      [subcategories],
    );

  const totalStock = useMemo(() => {
    return variants.reduce((total, variant) => {
      const unavailable =
        variant.availability_status === "out_of_stock";

      return total + (unavailable ? 0 : Number(variant.stock_quantity) || 0);
    }, 0);
  }, [variants]);

  const availableConfigurations = useMemo(
    () =>
      variants.filter(
        (variant) =>
          (variant.availability_status === "in_stock" ||
            variant.availability_status === "low_stock") &&
          Number(variant.stock_quantity) > 0,
      ).length,
    [variants],
  );

  /*
   * Store-placement badges are irrelevant when the complete
   * product is unavailable.
   *
   * This mirrors the aggregate availability calculation used by
   * the server:
   *
   * - any in-stock / low-stock configuration -> available
   * - every configuration coming soon -> coming soon
   * - otherwise -> out of stock
   */
  const productOutOfStock = useMemo(() => {
    if (variants.length === 0) {
      return false;
    }

    const hasAvailableConfiguration = variants.some(
      (variant) =>
        variant.availability_status === "in_stock" ||
        variant.availability_status === "low_stock",
    );

    const hasComingSoonConfiguration = variants.some(
      (variant) => variant.availability_status === "coming_soon",
    );

    const hasAskForPriceConfiguration = variants.some(
      (variant) => variant.availability_status === "ask_for_price",
    );

    return (
      !hasAvailableConfiguration &&
      !hasComingSoonConfiguration &&
      !hasAskForPriceConfiguration
    );
  }, [variants]);

  const handleImagesChange = useCallback(
    (images: DirectUploadSelectedImage[]) => {
      /*
       * ImageUploader creates a derived array for the parent.
       *
       * Never commit a React state update when that derived payload is
       * identical to what ProductForm already has. Without this guard,
       * an ImageUploader effect can cause:
       *
       * effect -> setSelectedImages -> parent render -> effect -> ...
       *
       * resulting in "Maximum update depth exceeded".
       */
      setSelectedImages((current) => {
        if (current.length !== images.length) {
          return images;
        }

        const unchanged = current.every((existing, index) => {
          const incoming = images[index];

          if (!incoming) {
            return false;
          }

          return (
            existing.file === incoming.file &&
            existing.altText === incoming.altText &&
            existing.isPrimary === incoming.isPrimary &&
            existing.position === incoming.position &&
            existing.configurationIds.length ===
              incoming.configurationIds.length &&
            existing.configurationIds.every(
              (configurationId, configurationIndex) =>
                configurationId ===
                incoming.configurationIds[configurationIndex],
            ) &&
            existing.configurationAssignments.length ===
              incoming.configurationAssignments.length &&
            existing.configurationAssignments.every(
              (assignment, assignmentIndex) =>
                assignment.configurationId ===
                  incoming.configurationAssignments[assignmentIndex]
                    ?.configurationId &&
                assignment.position ===
                  incoming.configurationAssignments[assignmentIndex]
                    ?.position &&
                assignment.isPrimary ===
                  incoming.configurationAssignments[assignmentIndex]
                    ?.isPrimary,
            )
          );
        });

        return unchanged ? current : images;
      });
    },
    [],
  );

  async function waitForProcessingPaint(delay = 0) {
    /*
     * React state updates are asynchronous. Waiting for two animation
     * frames guarantees that the processing overlay has an opportunity
     * to reach the browser before expensive work or navigation begins.
     */
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (delay > 0) {
            window.setTimeout(resolve, delay);
          } else {
            resolve();
          }
        });
      });
    });
  }

  function resetSubmissionExperience() {
    setIsSubmitting(false);
    setSubmissionPhase("idle");
    setUploadPercentage(0);
    setUploadFileName("");
    cancelSubmissionRef.current = false;
  }

  function stopSubmission() {
    if (!isSubmitting || submissionPhase === "saving") {
      return;
    }

    cancelSubmissionRef.current = true;
    setSubmissionPhase("stopping");
  }


  function clearProductValidation() {
    const form = formRef.current;

    if (!form) {
      return;
    }

    form
      .querySelectorAll<HTMLElement>(
        "[data-admin-validation-error]",
      )
      .forEach((element) => {
        element.removeAttribute(
          "data-admin-validation-error",
        );

        element.classList.remove(
          "st-admin-validation-invalid-v2",
        );
      });
  }

  function markProductValidation(
    selector: string,
    message: string,
  ) {
    const form = formRef.current;

    if (!form) {
      return null;
    }

    const target =
      form.querySelector<HTMLElement>(
        selector,
      );

    if (!target) {
      return null;
    }

    target.setAttribute(
      "data-admin-validation-error",
      message,
    );

    target.classList.add(
      "st-admin-validation-invalid-v2",
    );

    return target;
  }

  function focusValidationTarget(
    target: HTMLElement | null,
  ) {
    if (!target) {
      return;
    }

    window.requestAnimationFrame(() => {
      target.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });

      const focusable =
        target.matches(
          "input, textarea, select, button",
        )
          ? target
          : target.querySelector<HTMLElement>(
              "input, textarea, select, button",
            );

      focusable?.focus({
        preventScroll: true,
      });
    });
  }

  function validateProductBeforeSubmission(
    intent: "draft" | "publish",
  ) {
    clearProductValidation();

    let firstInvalid: HTMLElement | null =
      null;

    const register = (
      selector: string,
      message: string,
    ) => {
      const target =
        markProductValidation(
          selector,
          message,
        );

      if (!firstInvalid && target) {
        firstInvalid = target;
      }
    };

    if (!productName.trim()) {
      register(
        "#name",
        intent === "publish"
          ? "Enter a product title before publishing."
          : "Enter a product title before saving this draft.",
      );
    }

    if (!selectedCategoryId) {
      register(
        ".st-admin-category-picker",
        intent === "publish"
          ? "Select a category before publishing."
          : "Select a category before saving this draft.",
      );
    }

    if (variants.length === 0) {
      register(
        ".st-admin-config-table-section-v2",
        "Create at least one product configuration.",
      );
    }

    if (
      intent === "publish" &&
      variants.length > 0
    ) {
      const validAvailability = new Set([
        "in_stock",
        "low_stock",
        "out_of_stock",
        "coming_soon",
        "ask_for_price",
      ]);

      for (
        let index = 0;
        index < variants.length;
        index += 1
      ) {
        const variant = variants[index];

        const label =
          variant.variant_name.trim() ||
          `Configuration ${index + 1}`;

        if (
          !validAvailability.has(
            String(
              variant.availability_status,
            ),
          )
        ) {
          register(
            ".st-admin-config-table-section-v2",
            `Choose customer availability for ${label}.`,
          );
          break;
        }

        const regularPrice =
          Number(variant.regular_price);

        if (
          !("coming_soon" === variant.availability_status || "out_of_stock" === variant.availability_status || "ask_for_price" === variant.availability_status) &&
          (!Number.isFinite(regularPrice) ||
            regularPrice <= 0)
        ) {
          register(
            ".st-admin-config-table-section-v2",
            `Enter a valid regular price for ${label}.`,
          );
          break;
        }

        const saleText =
          variant.sale_price === "" ||
          variant.sale_price === null ||
          variant.sale_price === undefined
            ? ""
            : String(
                variant.sale_price,
              ).trim();

        if (saleText) {
          const salePrice =
            Number(saleText);

          if (
            !Number.isFinite(salePrice) ||
            salePrice < 0
          ) {
            register(
              ".st-admin-config-table-section-v2",
              `Enter a valid sale price for ${label}.`,
            );
            break;
          }

          if (
            Number.isFinite(
              regularPrice,
            ) &&
            regularPrice > 0 &&
            salePrice >= regularPrice
          ) {
            register(
              ".st-admin-config-table-section-v2",
              `The sale price for ${label} must be lower than its regular price.`,
            );
            break;
          }
        }

        const stockOptional =
          variant.availability_status === "coming_soon" ||
          variant.availability_status === "ask_for_price" ||
          variant.availability_status === "out_of_stock";

        const stockText =
          variant.stock_quantity === ""
            ? ""
            : String(
                variant.stock_quantity,
              ).trim();

        const stock =
          stockText === ""
            ? stockOptional
              ? 0
              : Number.NaN
            : Number(stockText);

        const lowStock =
          Number(
            variant.low_stock_threshold,
          );

        if (
          !Number.isFinite(stock) ||
          stock < 0
        ) {
          register(
            ".st-admin-config-table-section-v2",
            `Enter a valid stock quantity for ${label}.`,
          );
          break;
        }

        if (
          !Number.isFinite(lowStock) ||
          lowStock < 0
        ) {
          register(
            ".st-admin-config-table-section-v2",
            `Enter a valid low-stock threshold for ${label}.`,
          );
          break;
        }
      }

    }

    if (firstInvalid) {
      focusValidationTarget(
        firstInvalid,
      );

      return false;
    }

    return true;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;

    const nativeEvent = event.nativeEvent as SubmitEvent;

    const submitter =
      nativeEvent.submitter instanceof HTMLButtonElement
        ? nativeEvent.submitter
        : null;

    const submissionIntent: "draft" | "publish" =
      submitter?.value === "publish"
        ? "publish"
        : pendingIntentRef.current === "publish"
          ? "publish"
          : "draft";

    pendingIntentRef.current = submissionIntent;

    if (resolvedIntentInputRef.current) {
      resolvedIntentInputRef.current.value = submissionIntent;
    }

    /*
     * IMPORTANT:
     *
     * We always take ownership of this submission.
     * There is NO recursive requestSubmit().
     */
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    if (
      !validateProductBeforeSubmission(
        submissionIntent,
      )
    ) {
      setSubmissionError("");
      return;
    }

    /*
     * Commit the processing interface synchronously before beginning any
     * asynchronous upload work or handing the form to the Server Action.
     *
     * This is intentionally owned by onSubmit rather than the button click,
     * so visual state and duplicate-submission protection cannot race each
     * other.
     */
    flushSync(() => {
      setSubmissionError("");
      setUploadPercentage(0);
      setUploadFileName("");
      setActiveSubmissionIntent(submissionIntent);
      setSubmissionPhase("preparing");
      setIsSubmitting(true);
    });

    cancelSubmissionRef.current = false;

    try {
      /*
       * Give React a moment to paint the processing state before any
       * heavy image work or navigation begins.
       *
       * This also gives the administrator a genuine opportunity to stop
       * an accidental submission before uploads/server persistence begin.
       */
      /*
       * Make the processing experience visibly render before continuing.
       * The short minimum display time also prevents a photo-less draft
       * from flashing too quickly to be perceived.
       */
      await waitForProcessingPaint();

      if (cancelSubmissionRef.current) {
        resetSubmissionExperience();
        return;
      }

      let uploadedImages: Awaited<
        ReturnType<typeof uploadImagesBeforeProductSubmission>
      > = [];

      /*
       * Only enter the upload pipeline when the administrator
       * has actually selected images.
       *
       * A photo-less draft therefore saves immediately instead
       * of sitting forever on "{pendingIntentRef.current === "draft"
                        ? "Saving safely to Draft products"
                        : "Preparing product submission"} 0%".
       */
      if (selectedImages.length > 0) {
        setSubmissionPhase("uploading");

        uploadedImages = await uploadImagesBeforeProductSubmission(form, {
          images: selectedImages,
          validateForm: submissionIntent === "publish",

          onProgress(progress) {
            setUploadPercentage(progress.percentage);
            setUploadFileName(progress.currentFileName);
          },
        });
      }

      /*
       * A Stop request made while image preparation was active prevents
       * the product from ever being handed to the Server Action.
       */
      if (cancelSubmissionRef.current) {
        resetSubmissionExperience();
        return;
      }

      const uploadedImagesJson = JSON.stringify(uploadedImages);

      setDirectUploadedImagesJson(uploadedImagesJson);

      if (directUploadedImagesInputRef.current) {
        directUploadedImagesInputRef.current.value = uploadedImagesJson;
      }

      if (resolvedIntentInputRef.current) {
        resolvedIntentInputRef.current.value = submissionIntent;
      }

      /*
       * The preparation phase is complete.
       *
       * Allow exactly one real browser/Next.js Server Action submission.
       * Reusing the original submitter preserves Draft's formNoValidate
       * behavior and Publish's normal browser validation.
       */
      setSubmissionPhase("saving");

      /*
       * Force the finalizing state to visibly reach the browser before
       * Next.js receives the Server Action submission. Without this paint
       * boundary, a fast submission can navigate before the administrator
       * ever sees the processing experience.
       */
      await waitForProcessingPaint();

      /*
       * After this point the browser is handing the completed form to the
       * existing Next.js Server Action. The Stop control is therefore
       * disabled rather than pretending a database request can be undone.
       */
      const serverFormData =
        new FormData(form);

      /*
       * FINAL AUTHORITATIVE PUBLICATION INTENT
       *
       * Do not rely on button serialization, portal behavior,
       * hidden-input timing or a previous React render.
       *
       * The exact intent chosen by the administrator is stamped
       * directly onto the exact FormData object handed to the
       * Server Action.
       *
       * Save draft  -> draft
       * Publish live -> publish
       */
      serverFormData.set(
        "intent",
        submissionIntent,
      );

      serverFormData.set(
        "resolved_intent",
        submissionIntent,
      );

      const result =
        await createProduct(
          serverFormData,
        );

      if (!result.ok) {
        setSubmissionError(
          result.error,
        );

        resetSubmissionExperience();

        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            smoothScrollProductResultToTop();
          });
        });

        return;
      }

      resetSubmissionExperience();
    } catch (error) {
      /*
       * Next.js Server Actions implement redirect() by throwing
       * a special NEXT_REDIRECT control-flow error.
       *
       * That is SUCCESSFUL navigation, not a product failure.
       * It must be re-thrown so Next.js can complete the redirect.
       */
      if (
        error &&
        typeof error === "object" &&
        "digest" in error &&
        typeof (error as { digest?: unknown }).digest === "string" &&
        (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
      ) {
        throw error;
      }

      console.error("Product submission failed:", error);

      setSubmissionError(
        error instanceof Error
          ? error.message
          : "The product could not be saved.",
      );

      resetSubmissionExperience();

      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          smoothScrollProductResultToTop();
        });
      });
    }
  }

  const processingPercentage = (() => {
    if (!isSubmitting) {
      return 0;
    }

    if (submissionPhase === "preparing") {
      return 8;
    }

    if (submissionPhase === "uploading") {
      /*
       * Keep the final portion of the progress track available for the
       * database save/publication phase.
       */
      return Math.min(84, Math.max(12, 12 + uploadPercentage * 0.72));
    }

    if (submissionPhase === "saving") {
      return 94;
    }

    if (submissionPhase === "stopping") {
      return Math.min(88, Math.max(8, 12 + uploadPercentage * 0.72));
    }

    return 0;
  })();

  const processingTitle =
    activeSubmissionIntent === "publish"
      ? "Publishing product"
      : "Saving product draft";

  const processingDescription = (() => {
    if (submissionPhase === "preparing") {
      return activeSubmissionIntent === "publish"
        ? "Preparing product information for publication."
        : "Preparing your product draft safely.";
    }

    if (submissionPhase === "uploading") {
      return uploadFileName
        ? `Processing ${uploadFileName}`
        : "Processing product images.";
    }

    if (submissionPhase === "saving") {
      return activeSubmissionIntent === "publish"
        ? "Finalizing product data and pushing it live."
        : "Finalizing product data and saving your draft.";
    }

    if (submissionPhase === "stopping") {
      return "Stopping before the product is submitted.";
    }

    return "";
  })();

  return (
    <div className="st-admin-edit-composition-v2">
      {duplicateError && (
        <ProductActionNotice
          variant="error"
          title="Product not duplicated"
          message={duplicateError}
          onDismiss={() => setDuplicateError("")}
        />
      )}
      {(errorMessage || submissionError) && (
        <ProductActionNotice
          key={`new-product-error-${submissionError || errorMessage}`}
          variant="error"
          title="Product not saved"
          message={
            submissionError ||
            errorMessage ||
            "The product could not be saved."
          }
          clearQueryParams={
            errorMessage
              ? ["error"]
              : []
          }
          onDismiss={() => {
            setSubmissionError("");
          }}
        />
      )}

      <form
      id="st-admin-new-product-form"
      className="st-admin-product-editor-form"
      ref={formRef}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.defaultPrevented) {
          return;
        }

        const target = event.target;

        if (!(target instanceof HTMLElement)) {
          return;
        }

        /*
         * Prevent accidental Save Draft / Publish from ordinary
         * single-line fields.
         *
         * Controls with intentional Enter behavior remain untouched,
         * including textareas, buttons, links, selects and comboboxes.
         */
        if (
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLButtonElement ||
          target instanceof HTMLSelectElement ||
          target.closest('[role="combobox"]') ||
          target.closest('[role="button"]') ||
          target.closest("a[href]")
        ) {
          return;
        }

        if (target instanceof HTMLInputElement) {
          const type = target.type.toLowerCase();

          if (
            type === "submit" ||
            type === "button" ||
            type === "checkbox" ||
            type === "radio" ||
            type === "file"
          ) {
            return;
          }

          event.preventDefault();
        }
      }}
      onSubmit={handleSubmit}
    >
      {false && (
        <div
          className="st-admin-product-submission-overlay fixed inset-0 z-[100] flex items-center justify-center bg-white/70 px-5 backdrop-blur-md"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-[28px] border border-black/[0.08] bg-white shadow-[0_30px_100px_rgba(0,0,0,0.18)]">
            <div className="border-b border-black/[0.07] px-6 py-6 sm:px-8">
              <div className="flex items-start justify-between gap-6">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-[#fdb73e]">
                    Stereophonie Product Manager
                  </p>

                  <h2 className="mt-3 text-2xl font-semibold tracking-[-0.03em] text-[#1d1d1f]">
                    {processingTitle}
                  </h2>

                  <p className="mt-2 text-sm leading-6 text-[#6e6e73]">
                    {processingDescription}
                  </p>
                </div>

                <div className="shrink-0 rounded-full border border-black/[0.08] bg-[#f7f7f8] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#6e6e73]">
                  {submissionPhase === "saving"
                    ? "Finalizing"
                    : submissionPhase === "stopping"
                      ? "Stopping"
                      : "Processing"}
                </div>
              </div>
            </div>

            <div className="px-6 py-6 sm:px-8">
              <div className="flex items-end justify-between gap-5">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#86868b]">
                    Progress
                  </p>

                  <p className="mt-1 text-sm font-medium text-[#515154]">
                    {submissionPhase === "preparing" && "Preparing submission"}

                    {submissionPhase === "uploading" &&
                      `${Math.round(uploadPercentage)}% of media processed`}

                    {submissionPhase === "saving" &&
                      (activeSubmissionIntent === "publish"
                        ? "Publishing to storefront"
                        : "Saving to Draft products")}

                    {submissionPhase === "stopping" && "Stopping process"}
                  </p>
                </div>

                <span className="font-mono text-sm tabular-nums text-[#86868b]">
                  {Math.round(processingPercentage)}%
                </span>
              </div>

              <div className="mt-4 h-2 overflow-hidden rounded-full bg-black/[0.08]">
                <div
                  className="h-full rounded-full bg-[#fdb73e] transition-[width] duration-500 ease-out"
                  style={{
                    width: `${processingPercentage}%`,
                  }}
                />
              </div>

              <div className="mt-6 rounded-2xl border border-black/[0.07] bg-[#f7f7f8] px-4 py-4">
                <div className="flex items-center gap-3">
                  <span className="relative flex h-2.5 w-2.5">
                    {submissionPhase !== "stopping" && (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#fdb73e] opacity-40" />
                    )}

                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#fdb73e]" />
                  </span>

                  <p className="text-xs leading-5 text-[#6e6e73]">
                    {submissionPhase === "saving"
                      ? "The final save is now being processed securely. Please keep this page open."
                      : submissionPhase === "stopping"
                        ? "Your product will not be submitted to the server."
                        : "You can stop the process before the final save begins."}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-4">
                <p className="max-w-xs text-[10px] leading-5 text-[#86868b]">
                  Do not close or refresh this page while product information is
                  being processed.
                </p>

                {submissionPhase !== "saving" && (
                  <button
                    type="button"
                    onClick={stopSubmission}
                    disabled={submissionPhase === "stopping"}
                    className="shrink-0 rounded-full border border-red-200 bg-red-50 px-5 py-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-600 transition hover:border-red-300 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {submissionPhase === "stopping"
                      ? "Stopping..."
                      : "Stop process"}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <input
        ref={resolvedIntentInputRef}
        type="hidden"
        name="intent"
        defaultValue="draft"
      />

      <input
        ref={directUploadedImagesInputRef}
        type="hidden"
        name="direct_uploaded_images"
        value={directUploadedImagesJson}
        readOnly
      />

      <input
        type="hidden"
        name="variants_json"
        value={JSON.stringify(
          variants.map((variant) => ({
            client_id: variant.clientId,
            variant_name: variant.variant_name,
            display_position: Number(variant.display_position ?? 0),
            attributes: variant.attributes,
            sku: variant.sku,
            barcode: variant.barcode ?? "",
            regular_price: variant.regular_price,
            sale_price: variant.sale_price,
            stock_quantity: variant.stock_quantity,
            low_stock_threshold: 1,
            availability_status: variant.availability_status,
          })),
        )}
        readOnly
      />

      <input
        type="hidden"
        name="category_id"
        value={selectedCategoryId}
      />

      <input
        type="hidden"
        name="subcategory_id"
        value={selectedSubcategoryId}
      />

      <input
        type="hidden"
        name="additional_category_assignments_json"
        value={JSON.stringify(additionalCategoryAssignments)}
      />
      <ProductWorkspace
        actionBar={
          <ProductSaveBar
            productName={productName}
            onDuplicate={() => {
              setDuplicateError("");

              try {
                openDuplicateProduct({
                  name: productName,
                  description: productDescription,
                  brandId: selectedBrandId,
                  categoryIds: selectedCategoryIds,
                  subcategoryIds: selectedSubcategoryIds,
                  placement: placementSelection,
                  variants,
                });
              } catch (error) {
                setDuplicateError(
                  error instanceof Error
                    ? error.message
                    : "The product could not be duplicated.",
                );
              }
            }}
            isSubmitting={isSubmitting}
            progress={processingPercentage}
            statusText={
              submissionPhase === "uploading"
                ? uploadFileName
                  ? `Preparing ${uploadFileName}`
                  : "Preparing product media"
                : pendingIntentRef.current === "publish"
                  ? "Publishing product"
                  : "Saving draft"
            }
            onDraft={() => {
              pendingIntentRef.current = "draft";

              if (resolvedIntentInputRef.current) {
                resolvedIntentInputRef.current.value = "draft";
              }
            }}
            onPublish={() => {
              pendingIntentRef.current = "publish";

              if (resolvedIntentInputRef.current) {
                resolvedIntentInputRef.current.value = "publish";
              }
            }}
          />
        }
        sidebar={
          <>
            <ProductSidebarCard title="Status">
              <div
                className="st-admin-product-status-summary-v2 is-draft"
                data-admin-product-effective-status="draft"
              >
                <div>
                  <strong>Draft</strong>
                  <small>
                    Hidden from customers until this product is published
                    successfully.
                  </small>
                </div>
              </div>
            </ProductSidebarCard>

            <ProductSidebarCard title="Product organization">
              <div className="st-admin-product-organization-v2">
                <div>
                  <label>Brand</label>

                  <ProductBrandPicker
                    brands={brands}
                    defaultValue={duplicate?.brandId ?? ""}
                    onBrandChange={(brand) => {
                      setSelectedBrandId(brand?.id ?? "");
                      setSelectedBrandName(brand?.name ?? "");
                    }}
                  />
                </div>

                <div>
                  <label>Category</label>

                  <ProductOrganizationMultiPicker
                    label="Category"
                    onCreated={(created) => {
                      setCategories((current) =>
                        current.some((item) => item.id === created.id)
                          ? current
                          : [...current, { id: created.id, name: created.name }],
                      );
                    }}
                    onRenamed={(renamed) => {
                      setCategories((current) =>
                        current.map((item) =>
                          item.id === renamed.id
                            ? { ...item, name: renamed.name }
                            : item,
                        ),
                      );
                    }}
                    options={categories}
                    selectedIds={
                      selectedCategoryIds
                    }
                    onSelectionChange={(
                      nextIds,
                    ) => {
                      setSelectedCategoryIds(
                        nextIds,
                      );

                      setSelectedSubcategoryIds(
                        (current) =>
                          current.filter(
                            (subcategoryId) => {
                              const subcategory =
                                subcategories.find(
                                  (candidate) =>
                                    candidate.id ===
                                    subcategoryId,
                                );

                              return Boolean(
                                subcategory &&
                                  nextIds.includes(
                                    subcategory.category_id,
                                  ),
                              );
                            },
                          ),
                      );
                    }}
                  />
                </div>

                <div>
                  <label>
                    Subcategory
                  </label>

                  <ProductOrganizationMultiPicker
                    label="Subcategory"
                    parentCategories={categories.filter((category) =>
                      selectedCategoryIds.includes(category.id),
                    )}
                    onCreated={(created) => {
                      if (!created.category_id) return;
                      setSubcategories((current) => {
                        const item = {
                          id: created.id,
                          name: created.name,
                          category_id: created.category_id!,
                          parent_subcategory_id:
                            created.parent_subcategory_id ?? null,
                        };
                        return [...current.filter((entry) => entry.id !== item.id), item];
                      });
                    }}
                    onRenamed={(renamed) => {
                      setSubcategories((current) =>
                        current.map((item) =>
                          item.id === renamed.id
                            ? { ...item, name: renamed.name }
                            : item,
                        ),
                      );
                    }}
                    options={
                      availableSubcategoryOptions
                    }
                    selectedIds={
                      selectedSubcategoryIds
                    }
                    disabled={
                      selectedCategoryIds.length ===
                      0
                    }
                    placeholder={
                      selectedCategoryIds.length
                        ? "Select subcategory"
                        : "Select category first"
                    }
                    onSelectionChange={
                      setSelectedSubcategoryIds
                    }
                  />
                </div>
              </div>
            </ProductSidebarCard>

            <ProductSidebarCard title="Store placement">
              <div className="st-admin-product-placement-v2">
                <label>
                  <input
                    type="checkbox"
                    name="is_featured"
                    checked={placementSelection.featured}
                    onChange={(event) =>
                      setPlacementSelection((current) => ({
                        ...current,
                        featured: event.target.checked,
                      }))
                    }
                  />

                  <span>
                    <strong>Featured</strong>
                    <small>
                      Priority placement in featured areas.
                    </small>
                  </span>
                </label>

                <label>
                  <input
                    type="checkbox"
                    name="is_trending"
                    checked={placementSelection.trending}
                    onChange={(event) =>
                      setPlacementSelection((current) => ({
                        ...current,
                        trending: event.target.checked,
                      }))
                    }
                  />

                  <span>
                    <strong>Trending</strong>
                    <small>
                      Include in highlighted selections.
                    </small>
                  </span>
                </label>

                <label>
                  <input
                    type="checkbox"
                    name="is_new_arrival"
                    checked={placementSelection.newArrival}
                    onChange={(event) =>
                      setPlacementSelection((current) => ({
                        ...current,
                        newArrival: event.target.checked,
                      }))
                    }
                  />

                  <span>
                    <strong>New arrival</strong>
                    <small>
                      Mark the product as recently added.
                    </small>
                  </span>
                </label>
              </div>
            </ProductSidebarCard>

            <ProductSidebarCard title="Summary">
              <dl className="st-admin-product-summary-v2">
                <div>
                  <dt>Configurations</dt>
                  <dd>{variants.length}</dd>
                </div>

                <div>
                  <dt>Available</dt>
                  <dd>{availableConfigurations}</dd>
                </div>

                <div>
                  <dt>Total stock</dt>
                  <dd>{totalStock}</dd>
                </div>
              </dl>
            </ProductSidebarCard>
          </>
        }
      >
        <ProductCard
          title="Product information"
          description="Add the core information customers need to understand this product."
        >
          <div className="st-admin-product-information-v2">
            <div>
              <label htmlFor="name">Title</label>

              <input
                id="name"
                name="name"
                type="text"
                required
                value={productName}
                onChange={(event) =>
                  setProductName(event.target.value)
                }
                placeholder="Galaxy S26 Ultra"
              />
            </div>

            <div>
              <label htmlFor="description">Description</label>

              <textarea
                id="description"
                name="description"
                value={productDescription}
                onChange={(event) =>
                  setProductDescription(event.target.value)
                }
                rows={5}
                placeholder="Describe the product, important specifications, compatibility, warranty and what is included."
              className="st-admin-product-description-focus-real"
              onFocus={(event) => {
                const field = event.currentTarget;

                field.style.setProperty("border-color", "#202223", "important");
                field.style.setProperty(
                  "box-shadow",
                  "0 0 0 1px #202223",
                  "important",
                );
                field.style.setProperty("outline", "none", "important");
              }}
              onBlur={(event) => {
                const field = event.currentTarget;

                field.style.removeProperty("border-color");
                field.style.removeProperty("box-shadow");
                field.style.removeProperty("outline");
              }}
              />
            </div>

            <div
              id="st-product-information-specifications"
              data-admin-product-specifications-target="true"
            />
          </div>
        </ProductCard>

        <ProductCard
          title="Configurations"
          description="Manage options, pricing, inventory, SKU, availability and technical specifications."
        >
          <ElectronicsVariantEditor
            variants={variants}
            onChange={setVariants}
            categoryName={selectedCategoryName}
            brandName={selectedBrandName}
          />
        </ProductCard>
      </ProductWorkspace>
    </form>

    <div
      className="st-admin-edit-product-media-v2"
      data-admin-edit-product-media="true"
    >
      <ProductCard
        title="Media"
        description="Manage product images, order and configuration assignment."
      >
        <div
          id="product-images"
          data-admin-product-media-section="v2"
        >
          <ImageUploader
            disabled={isSubmitting}
            configurations={variants.map((variant, index) => ({
              clientId: variant.clientId,
              variant_name: variant.variant_name,
              attributes: variant.attributes,
              fallbackLabel: `Configuration ${index + 1}`,
            }))}
            onImagesChange={handleImagesChange}
            onErrorMessage={(message) => {
              setSubmissionError(
                message,
              );

              smoothScrollProductResultToTop();
            }}
          />
        </div>
      </ProductCard>
    </div>
    </div>
  );
}


/**
 * Center the duplicate loader within the available admin workspace.
 * The sidebar and page header remain untouched.
 */
function positionDuplicateLoading(node: HTMLDivElement | null) {
  if (!node) return;

  const measure = () => {
    const top = node.getBoundingClientRect().top;

    const viewportBottom = window.visualViewport
      ? window.visualViewport.offsetTop +
        window.visualViewport.height
      : window.innerHeight;

    const availableHeight = Math.max(
      0,
      viewportBottom - Math.max(0, top)
    );

    node.style.setProperty(
      "--st-duplicate-workspace-height",
      `${availableHeight}px`
    );
  };

  measure();

  const frame = window.requestAnimationFrame(measure);

  window.addEventListener("resize", measure);
  window.visualViewport?.addEventListener("resize", measure);

  return () => {
    window.cancelAnimationFrame(frame);
    window.removeEventListener("resize", measure);
    window.visualViewport?.removeEventListener("resize", measure);
  };
}
