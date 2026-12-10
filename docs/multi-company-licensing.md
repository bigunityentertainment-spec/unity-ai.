# UNITY AI multi-company licensing (development only)

This feature is being built on `feature/multi-company-licensing`. It is not deployed to the live application.

## Company registration API

Edge Function: `company-onboarding`

Method: `POST`

Headers:
- `Authorization: Bearer <signed-in user's access token>`
- `Content-Type: application/json`

Body:
```json
{
  "name": "Example Company Ltd",
  "slug": "example-company",
  "licensing_mode": "branded"
}
```

Allowed `licensing_mode` values:
- `branded`: company uses UNITY AI branding.
- `white_label`: company can receive approved custom branding after licensing.

The function verifies the caller against Supabase Auth, creates a company row using the server-only service-role key, and returns only the created company profile. The database trigger adds the creator as the initial `owner` member. The service-role key must never be placed in browser code.

A successful response is HTTP 201 and includes `success`, `company`, and `message`. A duplicate slug returns HTTP 409 with a request to choose a different slug. Newly registered companies are `pending`; registration alone does not grant an active paid license or AI usage.

## Company workspace frontend

The development frontend adds a separate Company workspace entry without replacing Account, Settings, personal subscriptions, chat history, or the existing AI routes. It supports:
- Registering a company as UNITY AI branded or white-label.
- Viewing companies where the signed-in user is a member.
- Editing the assistant name, instructions, logo URL, and two brand colors (owner/admin only).
- Adding company FAQs and text knowledge (owner/admin only).
- Viewing membership roles, license summary, subscription summary, and usage rows when authorized records exist.

The workspace is staged on the feature branch and is not available from the production GitHub Pages site until a reviewed merge/deploy.

## Platform-admin license activation

Edge Function: `company-license-admin`

Required additional server secret:
- `UNITY_PLATFORM_ADMIN_EMAILS`: comma-separated list of the exact email addresses authorized to issue company licenses. Configure this only in Supabase Edge Function secrets.

The function accepts a signed-in user and checks the verified Auth email against that server-side allowlist. It calls the transactional, invoker-security RPC `public.platform_issue_company_license`, which is executable only by `service_role`. It creates the active license and subscription, records the issuing administrator, expires any prior current company subscription, and activates the company in one database transaction.

The first release supports **manual activation after payment has been independently verified**. The billing reference must identify the verified payment/approval. Do not use this endpoint to claim an M-Pesa payment was received unless a real Daraja callback or provider record has been checked. Automated company M-Pesa collection/callback processing is not connected yet, and personal M-Pesa subscriptions remain separate and unchanged.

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

Prices and limits are deliberately entered by an authorized platform administrator. Suggested market prices are not hardcoded as approved tariffs.

## Required rollout order

1. Validate and apply `supabase/migrations/20261210170000_multi_company_licensing.sql` in a safe database environment.
2. Review the RLS behavior and verify cross-company isolation with two test users.
3. Confirm `public` is exposed in the project's Data API settings; recent Supabase defaults may not expose newly created tables automatically. The onboarding function uses the REST Data API. Do not expose the service-role key to the browser.
4. Configure the Edge Function with the project's standard Supabase environment variables.
5. Deploy `company-onboarding` only after the migration is present.
6. Add the company registration UI to the frontend after the API is verified.
7. Keep production untouched until explicit acceptance tests pass.

## Free-plan constraints

Do not create a Supabase Pro branch or upgrade the project just for this feature. Do not apply the staged migration to production as a substitute for testing. Use static review and local SQL validation where possible, and clearly record any tests that cannot be run against a separate database.

## Current status

- Database migration: staged on the development branch; not applied.
- Company onboarding Edge Function: staged on the development branch; not deployed.
- Frontend registration UI: not yet implemented.
- Production UNITY AI: unchanged by this feature.
