-- Atomic company message metering. Only trusted Edge Functions may reserve/refund usage.
create or replace function public.platform_reserve_company_usage(
  p_company_id uuid,
  p_period_start date,
  p_period_end date,
  p_limit bigint
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_used bigint;
begin
  if p_period_end <= p_period_start or p_limit < 0 then
    raise exception 'Invalid company usage period or limit';
  end if;
  if p_limit = 0 then
    select coalesce(used_count, 0) into v_used
      from public.company_usage
     where company_id = p_company_id
       and metric = 'messages'
       and period_start = p_period_start;
    return jsonb_build_object('allowed', false, 'used_count', coalesce(v_used, 0), 'limit_count', p_limit);
  end if;

  insert into public.company_usage (company_id, metric, period_start, period_end, used_count)
  values (p_company_id, 'messages', p_period_start, p_period_end, 1)
  on conflict (company_id, metric, period_start)
  do update set
    used_count = public.company_usage.used_count + 1,
    period_end = excluded.period_end,
    updated_at = now()
  where public.company_usage.used_count < p_limit
  returning used_count into v_used;

  if found then
    return jsonb_build_object('allowed', true, 'used_count', v_used, 'limit_count', p_limit);
  end if;

  select coalesce(used_count, 0) into v_used
    from public.company_usage
   where company_id = p_company_id
     and metric = 'messages'
     and period_start = p_period_start;
  return jsonb_build_object('allowed', false, 'used_count', coalesce(v_used, 0), 'limit_count', p_limit);
end;
$$;

create or replace function public.platform_refund_company_usage(
  p_company_id uuid,
  p_period_start date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_used bigint;
begin
  update public.company_usage
     set used_count = greatest(used_count - 1, 0),
         updated_at = now()
   where company_id = p_company_id
     and metric = 'messages'
     and period_start = p_period_start
  returning used_count into v_used;

  return jsonb_build_object('success', found, 'used_count', coalesce(v_used, 0));
end;
$$;

revoke all on function public.platform_reserve_company_usage(uuid, date, date, bigint) from public, anon, authenticated;
revoke all on function public.platform_refund_company_usage(uuid, date) from public, anon, authenticated;
grant execute on function public.platform_reserve_company_usage(uuid, date, date, bigint) to service_role;
grant execute on function public.platform_refund_company_usage(uuid, date) to service_role;
