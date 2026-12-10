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
