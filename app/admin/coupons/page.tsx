/* ST ADMIN COUPONS V84 — Coupons V2 directory and management. */
import { redirect } from "next/navigation";
import AdminShell from "@/components/admin/admin-shell";
import { createClient } from "@/lib/supabase/server";
import CouponsV2Workspace, {
  type AdminCouponV2,
  type CouponRedemptionV2,
} from "./coupons-v2-workspace";
import "./coupons-v2.css";

type PageProps = {
  searchParams?: Promise<{ success?: string; error?: string }>;
};

export default async function CouponsPage({ searchParams }: PageProps) {
  const params = (await searchParams) ?? {};
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId) redirect("/admin/login");

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("role, is_active")
    .eq("user_id", userId)
    .single();

  if (adminError || !admin?.is_active) redirect("/admin/login");

  const [couponsResponse, redemptionsResponse] = await Promise.all([
    supabase
      .from("coupons")
      .select(
        "id,code,name,description,discount_type,discount_value,minimum_subtotal,max_discount_amount,starts_at,ends_at,is_active,first_order_only,max_redemptions,max_redemptions_per_customer,created_at,updated_at",
      )
      .order("created_at", { ascending: false }),
    supabase
      .from("coupon_redemptions")
      .select("coupon_id,discount_amount,released_at"),
  ]);

  const dataError = [
    couponsResponse.error ? "Coupons could not be loaded." : null,
    redemptionsResponse.error ? "Coupon redemption history could not be loaded." : null,
  ].filter(Boolean).join(" ") || null;

  return (
    <AdminShell
      role={admin.role}
      pageTitle="Coupons"
      pageDescription="Manage promotional discounts, redemption rules, and gift cards."
    >
      <CouponsV2Workspace
        coupons={(couponsResponse.data ?? []) as AdminCouponV2[]}
        redemptions={(redemptionsResponse.data ?? []) as CouponRedemptionV2[]}
        dataError={dataError}
        flash={
          params.error
            ? { kind: "error", text: String(params.error).slice(0, 400) }
            : params.success
              ? { kind: "success", text: String(params.success).slice(0, 400) }
              : null
        }
      />
    </AdminShell>
  );
}
