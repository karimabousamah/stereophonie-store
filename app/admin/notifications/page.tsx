import { redirect } from "next/navigation";
import AdminShell from "@/components/admin/admin-shell";
import { createClient } from "@/lib/supabase/server";
import NotificationsWorkspace from "./notifications-v2-workspace";
import "./notifications-v2.css";

export const dynamic = "force-dynamic";

export default async function AdminNotificationsPage() {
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

  const [
    pendingOrdersResult,
    draftProductsResult,
    lowStockVariantsResult,
    pendingStockAlertsResult,
  ] = await Promise.all([
    supabase
      .from("orders")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "pending"),

    supabase
      .from("products")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "draft"),

    supabase
      .from("product_variants")
      .select("id, product_id", {
        count: "exact",
      })
      .in("availability_status", ["low_stock", "out_of_stock"])
      .order("stock_quantity", {
        ascending: true,
      }),

    supabase
      .from("stock_alerts")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("status", "pending"),
  ]);

  const counts = {
    pendingOrders: pendingOrdersResult.count ?? 0,

    draftProducts: draftProductsResult.count ?? 0,

    lowStockVariants: lowStockVariantsResult.count ?? 0,

    pendingStockAlerts: pendingStockAlertsResult.count ?? 0,
  };

  const countsError = Boolean(
    pendingOrdersResult.error ||
    draftProductsResult.error ||
    lowStockVariantsResult.error ||
    pendingStockAlertsResult.error
  );

  return (
    <AdminShell
      role={admin.role}
      pageTitle="Notifications"
      pageDescription="Review live store activity and items requiring administrative attention."
    >
      <NotificationsWorkspace
        counts={counts}
        countsError={countsError}
      />
    </AdminShell>
  );
}
