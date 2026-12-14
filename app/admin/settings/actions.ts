"use server";

import { revalidatePath } from "next/cache";

import { createClient } from "@/lib/supabase/server";
import {
  countryOptions,
  socialProfileUrl,
  storeLocationUrl,
  defaultSocialProfiles,
  defaultStoreLocationUrl,
  normalizeDeliveryCountries,
} from "@/lib/store-settings-options";

export type SaveSettingsResult = {
  success: boolean;
  message: string;
};

function cleanText(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim() : "";
}

function readBoolean(formData: FormData, name: string) {
  return formData.get(name) === "on";
}

function readMoney(formData: FormData, name: string) {
  const value = Number(cleanText(formData.get(name)));

  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

export async function saveStoreSettings(
  formData: FormData,
): Promise<SaveSettingsResult> {
  const supabase = await createClient();

  const { data: claimsData } = await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;

  if (!userId) {
    return {
      success: false,
      message: "Your administrator session has expired.",
    };
  }

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("is_active")
    .eq("user_id", userId)
    .single();

  if (adminError || !admin?.is_active) {
    return {
      success: false,
      message: "You are not authorized to update store settings.",
    };
  }

  const storeName = cleanText(formData.get("store_name"));

  const supportEmail = cleanText(formData.get("support_email")).toLowerCase();

  const whatsappNumber = cleanText(formData.get("whatsapp_number"));

  const socialInputs = {
    instagram: cleanText(formData.get("instagram_handle")),
    tiktok: cleanText(formData.get("tiktok_handle")),
    facebook: cleanText(formData.get("facebook_handle")),
    x: cleanText(formData.get("x_handle")),
  };

  const instagramHandle = socialProfileUrl("instagram", socialInputs.instagram);
  const tiktokHandle = socialProfileUrl("tiktok", socialInputs.tiktok);
  const facebookHandle = socialProfileUrl("facebook", socialInputs.facebook);
  const xHandle = socialProfileUrl("x", socialInputs.x);

  const locationInput = cleanText(formData.get("location_url"));
  const locationUrl = storeLocationUrl(locationInput);

  if (
    (socialInputs.instagram && !instagramHandle) ||
    (socialInputs.tiktok && !tiktokHandle) ||
    (socialInputs.facebook && !facebookHandle) ||
    (socialInputs.x && !xHandle) ||
    (locationInput && !locationUrl)
  ) {
    return {
      success: false,
      message: "Enter valid social profile links or handles and an HTTPS location URL.",
    };
  }

  const deliveryEstimate = cleanText(formData.get("delivery_estimate"));

  let countryInput: unknown;

  try {
    countryInput = JSON.parse(
      cleanText(formData.get("delivery_countries"))
    );
  } catch {
    countryInput = null;
  }

  const allowedCountries = new Set(
    countryOptions.map(country => country.name)
  );

  if (
    !Array.isArray(countryInput) ||
    !countryInput.length ||
    countryInput.some(
      country => typeof country !== "string" ||
        !allowedCountries.has(country)
    )
  ) {
    return {
      success: false,
      message: "Select at least one valid delivery country.",
    };
  }

  const deliveryCountries = [...new Set<string>(countryInput)];
  const deliveryCountry = deliveryCountries[0];

  const orderPrefix = cleanText(formData.get("order_prefix")).toUpperCase();

  const assistantLanguages = cleanText(formData.get("assistant_languages"));

  const assistantWelcomeMessage = cleanText(
    formData.get("assistant_welcome_message"),
  );

  const storeStatus = cleanText(formData.get("store_status"));

  const maintenanceMessage = cleanText(formData.get("maintenance_message"));

  if (
    !storeName ||
    !supportEmail ||
    !whatsappNumber ||
    !deliveryEstimate ||
    !deliveryCountry ||
    !orderPrefix
  ) {
    return {
      success: false,
      message: "Complete all required store and delivery fields.",
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    return {
      success: false,
      message: "Enter a valid support email address.",
    };
  }

  if (!["operational", "maintenance", "closed"].includes(storeStatus)) {
    return {
      success: false,
      message: "The selected store status is invalid.",
    };
  }


  const allowedLanguages = ["English", "French", "Arabic"];

  const selectedLanguages = assistantLanguages
    .split(",")
    .map(value => value.trim())
    .filter(Boolean);

  if (
    !selectedLanguages.length ||
    selectedLanguages.some(
      language => !allowedLanguages.includes(language)
    )
  ) {
    return {
      success: false,
      message: "Select at least one supported assistant language.",
    };
  }

  for (const field of [
    "delivery_fee",
    "free_delivery_threshold",
  ]) {
    const raw = cleanText(formData.get(field));
    const value = Number(raw);

    if (
      !raw ||
      !Number.isFinite(value) ||
      value < 0
    ) {
      return {
        success: false,
        message: "Enter valid, non-negative delivery amounts.",
      };
    }
  }

  // Keep the original settings available before additive
  // migrations. Never silently discard unsupported changes.
  const { data: existingSettings, error: existingError } =
    await supabase
      .from("store_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();

  if (existingError || !existingSettings) {
    return {
      success: false,
      message: "Existing store settings could not be verified.",
    };
  }

  const socialReady = [
    "tiktok_handle",
    "facebook_handle",
    "x_handle",
    "location_url",
  ].every(field => field in existingSettings);

  const countryReady = "delivery_countries" in existingSettings;

  if (!socialReady) {
    const oldTikTok = socialProfileUrl(
      "tiktok",
      existingSettings.tiktok_handle ?? defaultSocialProfiles.tiktok
    );

    const oldFacebook = socialProfileUrl(
      "facebook",
      existingSettings.facebook_handle ?? defaultSocialProfiles.facebook
    );

    const oldX = socialProfileUrl(
      "x",
      existingSettings.x_handle ?? defaultSocialProfiles.x
    );

    const oldLocation = storeLocationUrl(
      existingSettings.location_url ?? defaultStoreLocationUrl
    );

    if (
      tiktokHandle !== oldTikTok ||
      facebookHandle !== oldFacebook ||
      xHandle !== oldX ||
      locationUrl !== oldLocation
    ) {
      return {
        success: false,
        message: "Apply the social profiles database update before saving these new account or location fields.",
      };
    }
  }

  if (!countryReady) {
    const previousCountries = normalizeDeliveryCountries(
      existingSettings.delivery_countries,
      existingSettings.delivery_country || "Lebanon"
    );

    if (
      JSON.stringify(deliveryCountries) !==
      JSON.stringify(previousCountries)
    ) {
      return {
        success: false,
        message: "Apply the delivery countries database update before changing delivery coverage.",
      };
    }
  }

  const payload = {
    id: "default",

    store_name: storeName,
    support_email: supportEmail,
    whatsapp_number: whatsappNumber,
    instagram_handle: instagramHandle,
    ...(socialReady ? {
      tiktok_handle: tiktokHandle,
      facebook_handle: facebookHandle,
      x_handle: xHandle,
      location_url: locationUrl,
    } : {}),

    delivery_fee: readMoney(formData, "delivery_fee"),

    free_delivery_threshold: readMoney(formData, "free_delivery_threshold"),

    delivery_estimate: deliveryEstimate,

    delivery_country: deliveryCountry,
    ...(countryReady ? {
      delivery_countries: deliveryCountries,
    } : {}),

    cod_enabled: readBoolean(formData, "cod_enabled"),

    order_prefix: orderPrefix,

    order_confirmation_emails_enabled: readBoolean(
      formData,
      "order_confirmation_emails_enabled",
    ),

    stock_alert_emails_enabled: readBoolean(
      formData,
      "stock_alert_emails_enabled",
    ),

    assistant_enabled: readBoolean(formData, "assistant_enabled"),

    assistant_languages: allowedLanguages
      .filter(language => selectedLanguages.includes(language))
      .join(", "),

    assistant_welcome_message: assistantWelcomeMessage,

    store_status: storeStatus,

    maintenance_message: maintenanceMessage,

    updated_at: new Date().toISOString(),

    updated_by: userId,
  };

  // The default settings row already exists.
  // Updating it preserves fields that this form no longer exposes.
  const { data: savedSettings, error } = await supabase
    .from("store_settings")
    .update(payload)
    .eq("id", "default")
    .select("*")
    .single();

  if (error) {
    console.error("Store settings update failed:", error);

    const migrationMissing = error.message
      .toLowerCase()
      .includes("store_settings");

    return {
      success: false,
      message: migrationMissing
        ? "The store settings database migration has not been applied yet."
        : error.message || "Store settings could not be saved.",
    };
  }

  if (!savedSettings) {
    return {
      success: false,
      message: "Store settings were not returned after saving.",
    };
  }

  const persisted = savedSettings as Record<string, unknown>;

  const verified = Object.entries(payload).every(
    ([field, value]) => {
      if (field === "updated_at") return true;
      return String(persisted[field]) === String(value);
    }
  );

  if (!verified) {
    return {
      success: false,
      message: "Saved settings could not be verified. Reload Settings to review the stored values.",
    };
  }

  revalidatePath("/admin/settings");
  revalidatePath("/", "layout");

  return {
    success: true,
    message: "Store settings saved successfully.",
  };
}
