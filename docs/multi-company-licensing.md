# UNITY AI multi-company licensing

**Status:** development branch only. Nothing in this feature has been deployed to the production Supabase project or merged into the production GitHub Pages branch.

## Product model

- **UNITY AI branded licensing:** the customer company uses UNITY AI branding with company-specific assistant settings and knowledge.
- **White-label licensing:** the customer company receives approved custom assistant identity and branding.
- BIG UNITY ENTERTAINMENT retains ownership of UNITY AI, its underlying code, and the licensing platform. A customer receives a time-limited license, not ownership of the software.
- Each company has isolated membership, knowledge, license, subscription, and usage records.
- The architecture is intended for worldwide customers from the beginning. Kenya is the first sales market, not a technical restriction.

## Database migrations

1. `20261210170000_multi_company_licensing.sql`
   - Creates companies, company_members, company_licenses, company_subscriptions, company_usage, and company_knowledge.
   - Enables RLS and applies company-member/admin policies.
   - Restricts direct membership and license writes.
   - Uses private-schema membership helpers and a private owner-membership trigger.
2. `20261210190000_company_license_activation.sql`
   - Adds the original KES license activation RPC for compatibility.
3. `20261210200000_company_ai_usage_metering.sql`
   - Adds atomic monthly message quota reservation/refund RPCs.
4. `20261210210000_worldwide_company_billing.sql`
   - Adds currency codes and decimal major-unit prices to company license/subscription records while retaining legacy KES fields.
   - Adds `platform_issue_company_license_global`, callable only by `service_role`.
   - The current currency constraint checks the three-uppercase-letter format; it does not yet validate a code against an authoritative ISO 4217 registry.

5. `20261210220000_global_company_profiles_and_sales_crm.sql`
   - Adds company billing country/address/city, preferred currency/language, time zone, and contact fields.
   - Adds private platform sales leads and activity tables, with access restricted to the service role.

All five migrations are staged only. They have not been applied or executed against a database. The SQL test script is also staged and has not been run.

## Company registration

Edge Function: `company-onboarding`

Method: POST. Requires a signed-in user access token. Body:
```json
{
  "name": "Example Company Ltd",
  "licensing_mode": "branded"
}
```

Allowed modes are `branded` and `white_label`. The function verifies the caller with Supabase Auth, uses the server-only service-role key to create a company with status `pending`, and the database trigger adds the creator as the initial owner. Registration does not grant paid access.

## Company workspace frontend

The development frontend adds a separate Company workspace entry. It does not replace the existing Account, Settings, personal subscriptions, chats, or personal AI routes.

Implemented in the branch:
- Register a company as UNITY AI branded or white-label.
- View companies where the signed-in user is a member.
- Edit assistant name, assistant instructions, logo URL, and two brand colors, subject to RLS owner/admin permissions.
- Add company FAQ/text knowledge, subject to RLS owner/admin permissions.
- View company membership roles and license/subscription/usage summaries when permitted records exist.
- Save global company billing country, city/address, preferred currency, language, time zone, phone, contact email, and website.
- Use a company-specific text assistant through the separate `company-ai` Edge Function. The first release keeps up to 20 chat turns locally on that device.

The workspace is not visible on the production GitHub Pages site until the branch is reviewed and merged.

## Internal sales CRM

Edge Function: `company-sales-crm`

The private sales pipeline stores company prospects, country, industry, publicly sourced contact details, source URL/type, status, estimated value/currency, owner, follow-up date, and notes. A separate activity table records lead creation and updates. The API verifies the signed-in user's email against the server-side `UNITY_PLATFORM_ADMIN_EMAILS` allowlist before using the service-role key. The CRM tables have RLS enabled and no grants to anon/authenticated; they are not available to company customers. The API supports listing (up to 200 leads), creating a lead, and updating a lead. It does not scrape the web, send email, make calls, or schedule meetings. Only add contacts gathered from legitimate public business sources or direct referrals, and record the source URL.

## Platform-admin license activation

Edge Function: `company-license-admin`

Required additional server secret:
- `UNITY_PLATFORM_ADMIN_EMAILS`: comma-separated exact email addresses authorized to issue licenses. Store this only in Supabase Edge Function secrets.

The function verifies the signed-in caller with Supabase Auth, checks the verified email against the server-side allowlist, then calls `public.platform_issue_company_license_global` with the service-role key. The global RPC is invoker-security and executable only by `service_role`.

The initial implementation supports **manual activation after payment has independently been verified**. The request accepts an ISO-style three-letter currency code, decimal major-unit price, provider identifier, and billing reference. Do not use it to claim an M-Pesa, Stripe, PayPal, Flutterwave, or Paystack payment unless the corresponding real provider transaction has been verified. Provider identifiers are accepted as metadata; provider checkout and signed callbacks are not connected.

Prices and limits are entered by an authorized platform administrator. Suggested market prices are not hardcoded as approved tariffs.

## Worldwide billing foundation

The company billing schema can store a currency code and decimal amount, and the license-admin function now calls the global activation RPC. The legacy KES fields remain for compatibility with existing company billing code.

This is **schema and manual-administration readiness only**. It does not mean international payment providers are connected, approved, or processing payments. Automated checkout, signed webhook/callback verification, refunds, renewals, tax handling, and country-specific compliance must be implemented and tested before collecting international payments. Currency codes currently receive format validation only; add an authoritative currency allowlist before production billing.

Worldwide rollout must also use company billing country/address, locale and time-zone preferences, and region-appropriate payment methods. Currency conversion must never be silently applied; the commercial quote and actual payment currency must be explicit.

## Company AI request path

Edge Function: `company-ai`

The company AI endpoint verifies the signed-in user, checks company membership, requires an active company and active license/subscription, loads company instructions and knowledge, atomically reserves one message against the license quota, calls the configured Gemini text model, and refunds the reserved count if the model request fails. The endpoint is separate from the personal `unity-ai` function and does not read or modify personal subscription rows. The first release is text-only; image analysis, live web search, and company chat cloud history are not connected.

The usage reservation/refund RPCs are invoker-security and executable only by `service_role`. Metering is currently by calendar month. The company workspace's local chat history is device-only; it is not a cloud archive.

## Not yet implemented

These are still required before selling a complete company AI service:
- Company AI image analysis, live web search, and cloud-persisted company chat history.
- Image/member quota enforcement and image usage metering.
- Automated company M-Pesa checkout, signed callback verification, renewals, failed-payment handling, and expiry jobs.
- International payment-provider checkout and signed webhook verification.
- Authoritative ISO currency validation, tax and compliance handling. Company country/address, locale, preferred currency, and time-zone profile fields are now staged, but country-specific tax/compliance automation is not.
- Secure invitations and role changes for company members.
- Logo file upload/storage policies and custom-domain/white-label hosting.
- A complete platform-admin dashboard and customer billing history. The sales CRM API exists, but a visual CRM dashboard is not yet built.
- Runtime validation of the Gemini model identifiers and full end-to-end tests.

The existing personal AI Edge Function and personal M-Pesa payment flow were deliberately not modified. Do not route company traffic through personal subscriptions.

## Required rollout order

1. Validate all four migrations and apply them to a safe test database.
2. Verify RLS isolation with at least two test users and two companies.
3. Confirm the `public` schema is exposed to the Data API, while retaining the restricted grants and RLS.
4. Run SQL permission tests, including the global license activation RPC.
5. Compile and runtime-test `company-onboarding`, `company-license-admin`, and `company-ai` before deployment.
6. Add `UNITY_PLATFORM_ADMIN_EMAILS` to Edge Function secrets.
7. Keep JWT verification enabled for all three signed-in-user Edge Functions.
8. Test registration, owner trigger, knowledge permissions, unauthorized license-admin rejection, license activation, replacement, and expiry.
9. Test the company AI text endpoint, context isolation, monthly quota reservation, refund-on-failure, and concurrent request limits before enabling customer AI usage.
10. Only then merge the feature branch and deploy the frontend.

## Free-plan guardrails

- Do not upgrade Supabase to Pro.
- Do not create a Supabase Pro branch.
- Do not apply unverified migrations to production.
- Do not put service-role/secret keys in browser code.
- Do not claim deployment, database validation, or runtime tests until actually performed.

## Current verification record

- Company workspace JavaScript: syntax parsed successfully in the V8 check.
- Frontend includes the company workspace script reference.
- Worldwide billing migration and license-admin source were inspected; the function calls the global RPC.
- Existing production `main` branch and live `index.html` remain unchanged.
- The live Supabase project is healthy, but the four company tables are absent and no company migrations are applied.
- Edge Function TypeScript: source reviewed, but not compiled or runtime-tested.
- Global company profile form and sales CRM schema/API are staged; neither has been runtime-tested.
- SQL migrations and SQL test script: reviewed and staged, but not run against PostgreSQL.
- No Supabase deployment, migration application, payment test, or end-to-end company AI test has been performed.
