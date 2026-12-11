-- Transactional license activation for platform administrators.
-- The RPC is invoker-security and executable only by service_role through a trusted Edge Function.

create or replace function public.platform_issue_company_license(
  p_company_id uuid,
  p_license_type text,
  p_monthly_price_kes integer,
  p_setup_fee_kes integer,
  p_included_messages integer,
  p_included_image_requests integer,
  p_max_members integer,
  p_period_days integer,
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
begin
  if p_license_type not in ('branded', 'white_label') then
    raise exception 'Invalid company license type';
  end if;
  if p_monthly_price_kes < 0 or p_setup_fee_kes < 0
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

  -- Clear any existing current subscription before inserting the replacement.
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
    monthly_price_kes, setup_fee_kes, included_messages,
    included_image_requests, max_members, created_by
  ) values (
    p_company_id, p_license_type, 'active', v_starts_at, v_ends_at,
    p_monthly_price_kes, p_setup_fee_kes, p_included_messages,
    p_included_image_requests, p_max_members, p_created_by
  )
  returning id into v_license_id;

  insert into public.company_subscriptions (
    company_id, license_id, status, billing_provider, billing_reference,
    amount_kes, currency, period_start, period_end, paid_at
  ) values (
    p_company_id, v_license_id, 'active', 'manual', btrim(p_billing_reference),
    p_monthly_price_kes + p_setup_fee_kes, 'KES', v_starts_at, v_ends_at, now()
  )
  returning id into v_subscription_id;

  return jsonb_build_object(
    'success', true,
    'company_id', p_company_id,
    'license_id', v_license_id,
    'subscription_id', v_subscription_id,
    'starts_at', v_starts_at,
    'ends_at', v_ends_at
  );
end;
$$;

revoke all on function public.platform_issue_company_license(
  uuid, text, integer, integer, integer, integer, integer, integer, text, uuid
) from public, anon, authenticated;

grant execute on function public.platform_issue_company_license(
  uuid, text, integer, integer, integer, integer, integer, integer, text, uuid
) to service_role;
