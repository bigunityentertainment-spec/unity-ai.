// UNITY AI platform-admin company license activation.
// Configure UNITY_PLATFORM_ADMIN_EMAILS as a comma-separated server secret.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PLATFORM_ADMINS = (Deno.env.get("UNITY_PLATFORM_ADMIN_EMAILS") ?? "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);

function respond(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
async function getUser(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) throw new Error("Please sign in first.");
  const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: { apikey: ANON_KEY, Authorization: authorization }, signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error("Your session is invalid. Please sign in again.");
  const user = await response.json();
  if (!user?.id || !user?.email) throw new Error("Could not verify your account.");
  return user;
}
function integer(value: unknown, fallback: number, min: number, max: number) {
  const parsed = Number(value ?? fallback);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) throw new Error("Enter a whole number between " + min + " and " + max + ".");
  return parsed;
}
function money(value: unknown, fallback: number) {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000000000 || !/^\\d+(?:\\.\\d{1,3})?$/.test(String(value ?? fallback))) {
    throw new Error("Enter a valid non-negative amount with no more than 3 decimal places.");
  }
  return parsed;
}
Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond({ error: "Method not allowed" }, 405);
  try {
    if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY || !PLATFORM_ADMINS.length) {
      console.error("Company license admin configuration is incomplete.");
      return respond({ error: "License administration is not configured." }, 503);
    }
    const user = await getUser(request);
    if (!PLATFORM_ADMINS.includes(String(user.email).toLowerCase())) return respond({ error: "You are not authorized to administer company licenses." }, 403);
    const body = await request.json();
    if (body?.action !== "issue-license") return respond({ error: "Unsupported company license action." }, 400);
    const companyId = String(body.company_id ?? "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(companyId)) return respond({ error: "A valid company ID is required." }, 400);
    const licenseType = String(body.license_type ?? "");
    if (!["branded", "white_label"].includes(licenseType)) return respond({ error: "License type must be branded or white_label." }, 400);
    const billingReference = String(body.billing_reference ?? "").trim();
    if (billingReference.length < 3 || billingReference.length > 160) return respond({ error: "Enter the verified payment or approval reference." }, 400);
    const currencyCode = String(body.currency_code ?? "KES").trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currencyCode)) return respond({ error: "Enter a valid three-letter ISO currency code." }, 400);
    const billingProvider = String(body.billing_provider ?? "manual").trim().toLowerCase();
    if (!["mpesa", "manual", "stripe", "paypal", "flutterwave", "paystack"].includes(billingProvider)) {
      return respond({ error: "Choose a supported billing provider." }, 400);
    }
    const rpcArgs = {
      p_company_id: companyId,
      p_license_type: licenseType,
      p_currency_code: currencyCode,
      p_monthly_price_amount: money(body.monthly_price_amount ?? body.monthly_price_kes, 0),
      p_setup_fee_amount: money(body.setup_fee_amount ?? body.setup_fee_kes, 0),
      p_included_messages: integer(body.included_messages, 1000, 0, 100000000),
      p_included_image_requests: integer(body.included_image_requests, 0, 0, 100000000),
      p_max_members: integer(body.max_members, 5, 1, 100000),
      p_period_days: integer(body.period_days, 30, 1, 366),
      p_billing_provider: billingProvider,
      p_billing_reference: billingReference,
      p_created_by: user.id
    };
    const response = await fetch(SUPABASE_URL + "/rest/v1/rpc/platform_issue_company_license_global", {
      method: "POST",
      headers: { apikey: SERVICE_ROLE_KEY, Authorization: "Bearer " + SERVICE_ROLE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify(rpcArgs), signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      console.error("Company license activation failed", { status: response.status, databaseCode: result?.code });
      return respond({ error: "The company license could not be activated. Confirm the company and database migration." }, 400);
    }
    return respond({ success: true, license: result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error.";
    return respond({ error: message }, 400);
  }
});