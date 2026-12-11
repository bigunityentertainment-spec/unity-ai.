// UNITY AI company onboarding (staged; deploy only after the company schema migration).
// Creates a company for the signed-in user. The database trigger adds the owner membership.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ??
  Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

function respond(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizeSlug(value: unknown): string {
  const slug = String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  if (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("Enter a company name that can be used to create a web address.");
  }
  return slug;
}

async function getUser(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new Error("Please sign in to UNITY AI first.");
  }
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: authorization },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Your session is invalid. Please sign in again.");
  const user = await response.json();
  if (!user?.id) throw new Error("Could not verify your UNITY AI account.");
  return user;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  try {
    if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY) {
      console.error("Company onboarding server configuration is incomplete.");
      return respond({ error: "Company registration is temporarily unavailable." }, 503);
    }

    const user = await getUser(request);
    const body = await request.json();
    const name = String(body?.name ?? "").trim();
    const mode = String(body?.licensing_mode ?? "branded").toLowerCase();
    const country = String(body?.billing_country_code ?? "").trim().toUpperCase();
    const currency = String(body?.preferred_currency ?? (country === "KE" ? "KES" : "USD")).trim().toUpperCase();
    const language = String(body?.preferred_language ?? "en").trim();
    const timeZone = String(body?.time_zone ?? (country === "KE" ? "Africa/Nairobi" : "UTC")).trim();

    if (name.length < 2 || name.length > 120) {
      return respond({ error: "Company name must be between 2 and 120 characters." }, 400);
    }
    if (country && !/^[A-Z]{2}$/.test(country)) return respond({ error: "Billing country must be a two-letter country code." }, 400);
    if (!/^[A-Z]{3}$/.test(currency)) return respond({ error: "Preferred currency must be a three-letter code." }, 400);
    if (!/^[a-z]{2}(-[A-Z]{2})?$/.test(language)) return respond({ error: "Enter a valid language code, for example en or en-GB." }, 400);
    if (timeZone.length < 1 || timeZone.length > 80) return respond({ error: "Enter a valid time zone." }, 400);
    if (!["branded", "white_label"].includes(mode)) {
      return respond({ error: "Choose UNITY AI branded or white-label licensing." }, 400);
    }

    const baseSlug = normalizeSlug(body?.slug || name);
    const insert = async (slug: string) => {
      const response = await fetch(`${SUPABASE_URL}/rest/v1/companies?select=id,name,slug,licensing_mode,status,created_at`, {
        method: "POST",
        headers: {
          apikey: SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          owner_user_id: user.id,
          name,
          slug,
          licensing_mode: mode,
          status: "pending",
          billing_country_code: country || null,
          preferred_currency: currency,
          preferred_language: language,
          time_zone: timeZone,
        }),
        signal: AbortSignal.timeout(8000),
      });
      const result = await response.json().catch(() => null);
      return { response, result };
    };

    let created = await insert(baseSlug);
    // If the slug is already taken, ask the user for a unique company URL.
    // Do not guess suffixes that could accidentally identify another company.
    if (created.response.status === 409) {
      return respond({ error: "That company web address is already in use. Please choose another company URL." }, 409);
    }
    if (!created.response.ok) {
      console.error("Company registration failed", {
        status: created.response.status,
        databaseCode: created.result?.code,
      });
      return respond({ error: "We couldn't register the company. Please check the details and try again." }, 400);
    }

    const company = Array.isArray(created.result) ? created.result[0] : null;
    if (!company?.id) {
      console.error("Company registration returned no company record.");
      return respond({ error: "Company registration could not be confirmed. Please try again." }, 502);
    }

    return respond({
      success: true,
      company,
      message: "Company profile created. It is pending license approval.",
    }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "An unexpected error occurred.";
    return respond({ error: message }, 400);
  }
});
