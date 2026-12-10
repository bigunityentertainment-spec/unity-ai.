# UNITY AI multi-company licensing

**Status:** development branch only. Nothing in this feature has been deployed to the production Supabase project or merged into the production GitHub Pages branch.

## Product model

- **UNITY AI branded licensing:** the customer company uses UNITY AI branding with company-specific assistant settings and knowledge.
- **White-label licensing:** the customer company receives approved custom assistant identity and branding.
- BIG UNITY ENTERTAINMENT retains ownership of UNITY AI, its underlying code, and the licensing platform. A customer receives a time-limited license, not ownership of the software.
- Each company has isolated membership, knowledge, license, subscription, and usage records.

## Database migrations

1. `supabase/migrations/20261210170000_multi_company_licensing.sql`
   - Creates companies, company_members, company_licenses, company_subscriptions, company_usage, and company_knowledge.
   - Enables RLS and applies company-member/admin policies.
   - Restricts direct membership and license writes.
   - Uses private-schema membership helpers and a private owner-membership trigger.
2. `supabase/migrations/20261210190000_company_license_activation.sql`
   - Adds transactional company license activation.
   - The RPC is SECURITY INVOKER and its EXECUTE privilege is granted only to service_role.
   - It activates the company, creates the license and subscription, expires a previous current subscription, and records the issuing administrator.

Both migrations are staged only. They have not been applied or executed against a database. The SQL test script is also staged and has not been run.

## Company registration

Edge Function: `company-onboarding`

Method: POST. Requires a signed-in user access token. Body:
```json
{
  "name": "Example Company Ltd",
  "licensing_mode": "branded"
}
```

Allowed modes are `branded` and `white_label`. The function verifies the caller with Supabase Auth, uses the server-only service-role key to create a company with status `pending`, and the database trigger adds the creator as the initial owner. Duplicate company slugs return HTTP 409. Registration does not grant paid access.

## Company workspace frontend

The development frontend adds a separate Company workspace entry. It does not replace the existing Account, Settings, personal subscriptions, chats, or personal AI routes.

Implemented in the branch:
- Register a company as UNITY AI branded or white-label.
- View companies where the signed-in user is a member.
- Edit assistant name, assistant instructions, logo URL, and two brand colors, subject to RLS owner/admin permissions.
- Add company FAQ/text knowledge, subject to RLS owner/admin permissions.
- View company membership roles and license/subscription/usage summaries when permitted records exist.
- Use a company-specific text assistant through the separate `company-ai` Edge Function. The first release keeps up to 20 chat turns locally on that device.

The workspace is not visible on the production GitHub Pages site until the branch is reviewed and merged.

## Platform-admin license activation

Edge Function: `company-license-admin`

Required additional server secret:
- `UNITY_PLATFORM_ADMIN_EMAILS`: comma-separated exact email addresses authorized to issue licenses. Store this only in Supabase Edge Function secrets.

The function verifies the signed-in caller with Supabase Auth, checks the verified email against the server-side allowlist, then calls `public.platform_issue_company_license` with the service-role key. The database RPC is invoker-security and executable only by service_role.

The initial implementation supports **manual activation after payment has independently been verified**. Its billing reference must identify the verified payment or approval. Do not use it to claim M-Pesa payment unless a real Daraja callback/provider record has been checked. Automated company M-Pesa collection and callbacks are not connected. Personal M-Pesa subscriptions are separate and unchanged.

Example request body:
```json
{
  "action": "issue-license",
  "company_id": "COMPANY_UUID",
  "license_type": "branded",
  "monthly_price_kes": 5000,
  "setup_fee_kes": 0,
  "included_messages": 1000,
  "included_image_requests": 0,
  "max_members": 5,
  "period_days": 30,
  "billing_reference": "MANUALLY-VERIFIED-RECEIPT"
}
```

Prices and limits are entered by an authorized platform administrator. Suggested market prices are not hardcoded as approved tariffs.

## Company AI request path

Edge Function: `company-ai`

The company AI endpoint verifies the signed-in user, checks company membership, requires an active company and active license/subscription, loads company instructions and knowledge, atomically reserves one message against the license quota, calls the configured Gemini text model, and refunds the reserved count if the model request fails. The endpoint is separate from the personal `unity-ai` function and does not read or modify personal subscription rows. The first release is text-only; image analysis, live web search, and company chat cloud history are not connected.

Migration: `supabase/migrations/20261210200000_company_ai_usage_metering.sql`

The usage reservation/refund RPCs are invoker-security and executable only by `service_role`. Metering is currently by calendar month. The company workspace's local chat history is device-only; it is not a cloud archive.

## Worldwide readiness — billing foundation

The development branch now includes a backwards-compatible migration,
`20261210210000_worldwide_company_billing.sql`, that adds ISO 4217 currency
codes and decimal major-unit prices for company licenses and subscriptions.
It preserves the legacy KES fields and existing personal M-Pesa subscription
flow. A new service-role-only RPC, `platform_issue_company_license_global`,
supports multi-currency license activation and records a billing provider
reference.

The migration allows provider identifiers for M-Pesa, manual verification,
Stripe, PayPal, Flutterwave, and Paystack. This is schema readiness only:
it does **not** mean those providers are connected, approved, or processing
payments. Provider checkout, signed webhook/callback verification, refunds,
tax handling, and country-specific compliance must be implemented and tested
before collecting international payments. The company-license-admin Edge
Function still calls the original KES-only RPC and must be updated to use the
global RPC before the new billing fields can be used from the admin workflow.

Worldwide rollout must also use company billing address/country, ISO currency,
locale/time-zone preferences, and region-appropriate payment methods. Currency
conversion must never be silently applied; the commercial quote and actual
payment currency must be explicit.

## Not yet implemented

These are still required before selling a complete company AI service:
- Company AI image analysis, live web search, and cloud-persisted company chat history.
- Image/member quota enforcement and image usage metering (text-message quota reservation is implemented in the staged company AI endpoint).
- Automated company M-Pesa checkout, callback verification, renewals, failed-payment handling, and expiry jobs.
- Secure invitations and role changes for company members.
- Logo file upload/storage policies and custom-domain/white-label hosting.
- A complete platform-admin dashboard and customer billing history.

The existing personal AI Edge Function and personal M-Pesa payment flow were deliberately not modified. Do not route company traffic through personal subscriptions.

## Required rollout order

1. Validate all three migrations and apply them to a safe test database.
2. Verify RLS isolation with at least two test users and two companies.
3. Confirm the `public` schema is exposed to the Data API, while retaining the restricted grants and RLS.
4. Deploy `company-onboarding`, `company-license-admin`, and `company-ai` only after the migrations pass.
5. Add `UNITY_PLATFORM_ADMIN_EMAILS` to Edge Function secrets.
6. Keep JWT verification enabled for all three signed-in-user Edge Functions.
7. Test registration, owner trigger, knowledge permissions, unauthorized license-admin rejection, license activation, replacement, and expiry.
8. Test the company AI text endpoint, context isolation, monthly quota reservation, refund-on-failure, and concurrent request limits before enabling customer AI usage.
9. Only then merge the feature branch and deploy the frontend.

## Free-plan guardrails

- Do not upgrade Supabase to Pro.
- Do not create a Supabase Pro branch.
- Do not apply unverified migrations to production.
- Do not put service-role/secret keys in browser code.
- Do not claim deployment, database validation, or runtime tests until actually performed.

## Current verification record

- Company workspace JavaScript: syntax parsed successfully in the V8 check.
- Frontend includes the company workspace script reference.
- Existing production `main` branch and live `index.html` remain unchanged.
- Edge Function TypeScript: source reviewed, but not compiled or runtime-tested (Deno compiler/runtime was not available).
- SQL migrations and SQL test script: reviewed and staged, but not run against PostgreSQL.
- No Supabase deployment, migration application, payment test, or end-to-end company AI test has been performed.
