-- Worldwide company billing foundation.
-- Backwards-compatible: preserves the existing KES columns and M-Pesa records.
-- All new company pricing should use ISO 4217 currency codes and decimal major-unit amounts.

alter table public.company_licenses
  add column if not exists currency_code text not null default 'KES',
  add column if not exists monthly_price_amount numeric(18,3) not null default 0,
  add column if not exists setup_fee_amount numeric(18,3) not null default 0;

update public.company_licenses
set monthly_price_amount = monthly_price_kes,
    setup_fee_amount = setup_fee_kes,
    currency_code = 'KES'
where currency_code = 'KES'
  and monthly_price_amount = 0
  and setup_fee_amount = 0;

alter table public.company_licenses
  add constraint company_licenses_currency_code_format
    check (currency_code ~ '^[A-Z]{3}$'),
  add constraint company_licenses_monthly_price_amount_nonnegative
    check (monthly_price_amount >= 0),
  add constraint company_licenses_setup_fee_amount_nonnegative
    check (setup_fee_amount >= 0);

alter table public.company_subscriptions
  add column if not exists amount numeric(18,3) not null default 0;

update public.company_subscriptions
set amount = amount_kes
where amount = 0 and currency = 'KES';

alter table public.company_subscriptions
  drop constraint if exists company_subscriptions_currency_check;

alter table public.company_subscriptions
  add constraint company_subscriptions_currency_code_format
    check (currency ~ '^[A-Z]{3}$'),
  add constraint company_subscriptions_amount_nonnegative
    check (amount >= 0);

alter table public.company_subscriptions
  drop constraint if exists company_subscriptions_billing_provider_check;

alter table public.company_subscriptions
  add constraint company_subscriptions_billing_provider_check
    check (billing_provider in ('mpesa', 'manual', 'stripe', 'paypal', 'flutterwave', 'paystack'));

-- New global activation RPC. The old KES-only RPC remains available for compatibility.
create or replace function public.platform_issue_company_license_global(
  p_company_id uuid,
  p_license_type text,
  p_currency_code text,
  p_monthly_price_amount numeric,
  p_setup_fee_amount numeric,
  p_included_messages integer,
  p_included_image_requests integer,
  p_max_members integer,
  p_period_days integer,
  p_billing_provider text,
  p_billing_reference text,
  p_created_by uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_license_id uuid;
  v_subscription_id uuid;
  v_starts_at timestamptz := now();
  v_ends_at timestamptz;
  v_currency text := upper(btrim(coalesce(p_currency_code, '')));
  v_provider text := lower(btrim(coalesce(p_billing_provider, '')));
  v_monthly numeric(18,3) := p_monthly_price_amount;
  v_setup numeric(18,3) := p_setup_fee_amount;
begin
  if p_license_type not in ('branded', 'white_label') then
    raise exception 'Invalid company license type';
  end if;
  if v_currency !~ '^[A-Z]{3}$' then
    raise exception 'A valid ISO 4217 currency code is required';
  end if;
  if v_provider not in ('mpesa', 'manual', 'stripe', 'paypal', 'flutterwave', 'paystack') then
    raise exception 'Unsupported billing provider';
  end if;
  if v_monthly is null or v_setup is null or v_monthly < 0 or v_setup < 0
     or p_included_messages < 0 or p_included_image_requests < 0
     or p_max_members < 1 or p_period_days < 1 or p_period_days > 366 then
    raise exception 'Invalid company license limits or price';
  end if;
  if char_length(btrim(coalesce(p_billing_reference, ''))) < 3
     or char_length(p_billing_reference) > 160 then
    raise exception 'A verified payment or approval reference is required';
  end if;

  update public.companies
     set status = 'active'
   where id = p_company_id
     and status in ('pending', 'active');
  if not found then
    raise exception 'Company was not found or cannot be activated';
  end if;

  update public.company_subscriptions
     set status = 'expired',
         period_end = coalesce(period_end, now()),
         updated_at = now()
   where company_id = p_company_id
     and status in ('active', 'past_due');

  update public.company_licenses
     set status = 'expired',
         ends_at = least(coalesce(ends_at, now()), now()),
         updated_at = now()
   where company_id = p_company_id
     and status = 'active';

  v_ends_at := v_starts_at + make_interval(days => p_period_days);

  insert into public.company_licenses (
    company_id, license_type, status, starts_at, ends_at,
    monthly_price_kes, setup_fee_kes, currency_code,
    monthly_price_amount, setup_fee_amount, included_messages,
    included_image_requests, max_members, created_by
  ) values (
    p_company_id, p_license_type, 'active', v_starts_at, v_ends_at,
    case when v_currency = 'KES' then v_monthly::integer else 0 end,
    case when v_currency = 'KES' then v_setup::integer else 0 end,
    v_currency, v_monthly, v_setup, p_included_messages,
    p_included_image_requests, p_max_members, p_created_by
  )
  returning id into v_license_id;

  insert into public.company_subscriptions (
    company_id, license_id, status, billing_provider, billing_reference,
    amount_kes, amount, currency, period_start, period_end, paid_at
  ) values (
    p_company_id, v_license_id, 'active', v_provider, btrim(p_billing_reference),
    case when v_currency = 'KES' then (v_monthly + v_setup)::integer else 0 end,
    v_monthly + v_setup, v_currency, v_starts_at, v_ends_at, now()
  )
  returning id into v_subscription_id;

  return jsonb_build_object(
    'success', true,
    'company_id', p_company_id,
    'license_id', v_license_id,
    'subscription_id', v_subscription_id,
    'currency', v_currency,
    'amount', v_monthly + v_setup,
    'starts_at', v_starts_at,
    'ends_at', v_ends_at
  );
end;
$$;

revoke all on function public.platform_issue_company_license_global(
  uuid, text, text, numeric, numeric, integer, integer, integer, integer, text, text, uuid
) from public, anon, authenticated;

grant execute on function public.platform_issue_company_license_global(
  uuid, text, text, numeric, numeric, integer, integer, integer, integer, text, text, uuid
) to service_role;
