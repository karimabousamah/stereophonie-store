import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { adminRelease } from "@/lib/admin-release";

export const dynamic = "force-dynamic";

type ReleaseMode = "live" | "preview" | "disabled";

const productionHosts = new Set([
  "stereophoniestore.com",
  "www.stereophoniestore.com",
  "stereophonie-store.vercel.app",
]);

function releaseMode(request: NextRequest): ReleaseMode {
  const host = (request.headers.get("host") ?? "")
    .toLowerCase()
    .split(":")[0];

  if (
    process.env.VERCEL_ENV === "production" &&
    productionHosts.has(host)
  ) {
    return "live";
  }

  if (
    process.env.NODE_ENV === "development" ||
    process.env.VERCEL_ENV === "preview" ||
    process.env.VERCEL_ENV === "production"
  ) {
    return "preview";
  }

  return "disabled";
}

function respond(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Vary: "Cookie",
    },
  });
}

async function authorize() {
  const supabase = await createClient();

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  const userId = claimsData?.claims?.sub;

  if (claimsError || !userId) {
    return null;
  }

  const { data: admin, error } = await supabase
    .from("admin_users")
    .select("is_active, role")
    .eq("user_id", userId)
    .maybeSingle();

  if (
    error ||
    !admin?.is_active ||
    !["admin", "owner"].includes(admin.role)
  ) {
    return null;
  }

  return { supabase, userId };
}

function sameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) return false;

  try {
    const url = new URL(origin);

    return (
      url.host.toLowerCase() === host.toLowerCase() &&
      (
        url.protocol === "https:" ||
        (
          url.protocol === "http:" &&
          process.env.NODE_ENV === "development"
        )
      ) &&
      request.headers.get("sec-fetch-site") !== "cross-site"
    );
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  try {
    const mode = releaseMode(request);

    if (mode === "disabled") {
      return respond({ success: true, show: false });
    }

    const authorization = await authorize();

    if (!authorization) {
      return respond({ success: false }, 401);
    }

    const { supabase, userId } = authorization;

    if (mode === "preview") {
      return respond({
        success: true,
        show: true,
        preview: true,
        viewerId: userId,
        releaseId: adminRelease.id,
      });
    }

    const { data, error } = await supabase
      .from("admin_release_acknowledgments")
      .select("release_id")
      .eq("user_id", userId)
      .eq("release_id", adminRelease.id)
      .maybeSingle();

    if (error) {
      console.error("Admin release lookup failed:", error.code);

      return respond({ success: false }, 503);
    }

    return respond({
      success: true,
      show: !data,
      preview: false,
      viewerId: userId,
      releaseId: adminRelease.id,
    });
  } catch {
    return respond({ success: false }, 503);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (
      !sameOrigin(request) ||
      !request.headers
        .get("content-type")
        ?.includes("application/json")
    ) {
      return respond({ success: false }, 403);
    }

    const mode = releaseMode(request);

    if (mode === "disabled") {
      return respond({ success: false }, 403);
    }

    const authorization = await authorize();

    if (!authorization) {
      return respond({ success: false }, 401);
    }

    const { supabase, userId } = authorization;
    const body = await request.json();

    if (
      body?.releaseId !== adminRelease.id ||
      body?.viewerId !== userId
    ) {
      return respond({ success: false }, 409);
    }

    /*
     * Development and preview deployments never acknowledge
     * the real production release.
     */
    if (mode === "preview") {
      return respond({
        success: true,
        preview: true,
        releaseId: adminRelease.id,
      });
    }

    const { error } = await supabase
      .from("admin_release_acknowledgments")
      .insert({
        user_id: userId,
        release_id: adminRelease.id,
      });

    // A second click or another tab may have acknowledged
    // this release already. The primary key prevents duplicates.
    if (error && error.code !== "23505") {
      console.error("Release acknowledgment failed:", error.code);

      return respond({ success: false }, 503);
    }

    const { data, error: verificationError } = await supabase
      .from("admin_release_acknowledgments")
      .select("release_id")
      .eq("user_id", userId)
      .eq("release_id", adminRelease.id)
      .maybeSingle();

    if (verificationError || !data) {
      return respond({ success: false }, 503);
    }

    return respond({
      success: true,
      preview: false,
      releaseId: adminRelease.id,
    });
  } catch {
    return respond({ success: false }, 503);
  }
}
