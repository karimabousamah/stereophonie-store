import { redirect } from "next/navigation";

import AdminShell from "@/components/admin/admin-shell";
import { createClient } from "@/lib/supabase/server";

import SettingsForm, { type StoreSettings } from "./settings-form";
import "./settings-v2.css";
import {
  defaultSocialProfiles,
  defaultStoreLocationUrl,
  normalizeDeliveryCountries,
} from "@/lib/store-settings-options";

export const dynamic = "force-dynamic";

const defaultSettings: StoreSettings = {
  store_name: "Stereophonie Store",
  support_email: "info@stereophoniestore.com",
  whatsapp_number: "+961 3 161 285",
  instagram_handle: "@stereophoniestore",
  tiktok_handle: defaultSocialProfiles.tiktok,
  facebook_handle: defaultSocialProfiles.facebook,
  x_handle: defaultSocialProfiles.x,
  location_url: defaultStoreLocationUrl,

  delivery_fee: 4,
  free_delivery_threshold: 150,
  delivery_estimate: "3–4 working days",
  delivery_country: "Lebanon",
  delivery_countries: ["Lebanon"],

  cod_enabled: true,
  order_prefix: "STER",

  order_confirmation_emails_enabled: true,

  stock_alert_emails_enabled: true,

  assistant_enabled: true,
  assistant_model: "qwen3:8b",
  assistant_languages: "English, French, Arabic",

  assistant_welcome_message:
    "Hello! I can help you discover products, check available sizes and assist with your order.",

  store_status: "operational",

  maintenance_message:
    "Our online store is temporarily unavailable. Please check again shortly.",
};

export default async function AdminSettingsPage() {
  const supabase = await createClient();

  const { data: claimsData } = await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;

  if (!userId) {
    redirect("/admin/login");
  }

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("role, is_active")
    .eq("user_id", userId)
    .single();

  if (adminError || !admin?.is_active) {
    redirect("/admin/login?error=This%20account%20is%20not%20authorized");
  }

  const { data: settingsData, error: settingsError } = await supabase
    .from("store_settings")
    .select("*")
    .eq("id", "default")
    .maybeSingle();

  const settings: StoreSettings = settingsData
    ? {
        store_name: settingsData.store_name ?? defaultSettings.store_name,

        support_email:
          settingsData.support_email ?? defaultSettings.support_email,

        whatsapp_number:
          settingsData.whatsapp_number ?? defaultSettings.whatsapp_number,

        instagram_handle:
          settingsData.instagram_handle ?? defaultSettings.instagram_handle,

        tiktok_handle:
          settingsData.tiktok_handle ?? defaultSettings.tiktok_handle,

        facebook_handle:
          settingsData.facebook_handle ?? defaultSettings.facebook_handle,

        x_handle:
          settingsData.x_handle ?? defaultSettings.x_handle,

        location_url:
          settingsData.location_url ?? defaultSettings.location_url,

        delivery_fee: Number(
          settingsData.delivery_fee ?? defaultSettings.delivery_fee,
        ),

        free_delivery_threshold: Number(
          settingsData.free_delivery_threshold ??
            defaultSettings.free_delivery_threshold,
        ),

        delivery_estimate:
          settingsData.delivery_estimate ?? defaultSettings.delivery_estimate,

        delivery_country:
          settingsData.delivery_country ?? defaultSettings.delivery_country,

        delivery_countries: normalizeDeliveryCountries(
          settingsData.delivery_countries,
          settingsData.delivery_country ?? defaultSettings.delivery_country
        ),

        cod_enabled: settingsData.cod_enabled ?? defaultSettings.cod_enabled,

        order_prefix: settingsData.order_prefix ?? defaultSettings.order_prefix,

        order_confirmation_emails_enabled:
          settingsData.order_confirmation_emails_enabled ??
          defaultSettings.order_confirmation_emails_enabled,

        stock_alert_emails_enabled:
          settingsData.stock_alert_emails_enabled ??
          defaultSettings.stock_alert_emails_enabled,

        assistant_enabled:
          settingsData.assistant_enabled ?? defaultSettings.assistant_enabled,

        assistant_model:
          settingsData.assistant_model ?? defaultSettings.assistant_model,

        assistant_languages:
          settingsData.assistant_languages ??
          defaultSettings.assistant_languages,

        assistant_welcome_message:
          settingsData.assistant_welcome_message ??
          defaultSettings.assistant_welcome_message,

        store_status:
          settingsData.store_status === "maintenance" ||
          settingsData.store_status === "closed"
            ? settingsData.store_status
            : "operational",

        maintenance_message:
          settingsData.maintenance_message ??
          defaultSettings.maintenance_message,
      }
    : defaultSettings;

  return (
    <AdminShell
      role={admin.role}
      pageTitle="Settings"
      pageDescription="Configure store identity, delivery, communication, AI and operational preferences."
    >
      <SettingsForm
        initialSettings={settings}
        databaseReady={!settingsError && Boolean(settingsData)}
        socialReady={Boolean(
          settingsData &&
          "tiktok_handle" in settingsData &&
          "facebook_handle" in settingsData &&
          "x_handle" in settingsData &&
          "location_url" in settingsData
        )}
        countryReady={Boolean(
          settingsData &&
          "delivery_countries" in settingsData
        )}
        viewerId={userId}
      />
    </AdminShell>
  );
}
