-- UNITY AI multi-company licensing verification checks.
-- Run only after the staged migration has been applied to a non-production test database.
-- This script is read-only apart from raising an exception if a check fails.

do $$
declare
  table_name text;
  required_tables text[] := array[
    'companies',
    'company_members',
    'company_licenses',
    'company_subscriptions',
    'company_usage',
    'company_knowledge',
    'platform_sales_leads',
    'platform_sales_activities'
  ];
begin
  foreach table_name in array required_tables loop
    if to_regclass('public.' || table_name) is null then
      raise exception 'Missing expected table: public.%', table_name;
    end if;

    if not (
      select c.relrowsecurity
      from pg_class c
      where c.oid = to_regclass('public.' || table_name)
    ) then
      raise exception 'RLS is not enabled on public.%', table_name;
    end if;
  end loop;

  if has_table_privilege('anon', 'public.companies', 'SELECT')
     or has_table_privilege('anon', 'public.company_members', 'SELECT')
     or has_table_privilege('anon', 'public.company_licenses', 'SELECT')
     or has_table_privilege('anon', 'public.company_subscriptions', 'SELECT')
     or has_table_privilege('anon', 'public.company_usage', 'SELECT')
     or has_table_privilege('anon', 'public.company_knowledge', 'SELECT') then
    raise exception 'Anonymous role unexpectedly has table SELECT access';
  end if;

  if has_table_privilege('authenticated', 'public.company_members', 'INSERT')
     or has_table_privilege('authenticated', 'public.company_members', 'UPDATE')
     or has_table_privilege('authenticated', 'public.company_members', 'DELETE') then
    raise exception 'Authenticated role can directly modify company membership';
  end if;

  if has_table_privilege('authenticated', 'public.company_licenses', 'INSERT')
     or has_table_privilege('authenticated', 'public.company_licenses', 'UPDATE')
     or has_table_privilege('authenticated', 'public.company_licenses', 'DELETE') then
    raise exception 'Authenticated role can directly modify company licenses';
  end if;

  if not has_column_privilege('authenticated', 'public.companies', 'owner_user_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.companies', 'name', 'INSERT')
     or not has_column_privilege('authenticated', 'public.companies', 'licensing_mode', 'INSERT') then
    raise exception 'Expected limited company creation column grants are missing';
  end if;

  if has_column_privilege('authenticated', 'public.companies', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.companies', 'owner_user_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.companies', 'status', 'UPDATE') then
    raise exception 'Authenticated role has an unexpected protected company column grant';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'is_company_member'
      and p.prosecdef
  ) then
    raise exception 'Expected private.is_company_member SECURITY DEFINER helper is missing';
  end if;

  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname = 'is_company_admin'
      and p.prosecdef
  ) then
    raise exception 'Expected private.is_company_admin SECURITY DEFINER helper is missing';
  end if;

  if has_function_privilege(
    'authenticated',
    'public.platform_issue_company_license(uuid,text,integer,integer,integer,integer,integer,integer,text,uuid)',
    'EXECUTE'
  ) or has_function_privilege(
    'anon',
    'public.platform_issue_company_license(uuid,text,integer,integer,integer,integer,integer,integer,text,uuid)',
    'EXECUTE'
  ) then
    raise exception 'Untrusted roles can execute the platform license activation RPC';
  end if;

  if not has_function_privilege(
    'service_role',
    'public.platform_issue_company_license(uuid,text,integer,integer,integer,integer,integer,integer,text,uuid)',
    'EXECUTE'
  ) then
    raise exception 'service_role is missing license activation RPC permission';
  end if;

  if has_function_privilege('anon', 'private.add_company_owner_membership()', 'EXECUTE')
     or has_function_privilege('authenticated', 'private.add_company_owner_membership()', 'EXECUTE') then
    raise exception 'Untrusted roles can directly execute the company owner trigger helper';
  end if;

  if has_function_privilege('anon', 'public.platform_reserve_company_usage(uuid,date,date,bigint)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.platform_reserve_company_usage(uuid,date,date,bigint)', 'EXECUTE')
     or has_function_privilege('anon', 'public.platform_refund_company_usage(uuid,date)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.platform_refund_company_usage(uuid,date)', 'EXECUTE') then
    raise exception 'Untrusted roles can execute company usage metering RPCs';
  end if;

  if not has_function_privilege('service_role', 'public.platform_reserve_company_usage(uuid,date,date,bigint)', 'EXECUTE')
     or not has_function_privilege('service_role', 'public.platform_refund_company_usage(uuid,date)', 'EXECUTE') then
    raise exception 'service_role is missing company usage metering RPC permissions';
  end if;

  if has_function_privilege(
    'authenticated',
    'public.platform_issue_company_license_global(uuid,text,text,numeric,numeric,integer,integer,integer,integer,text,text,uuid)',
    'EXECUTE'
  ) or has_function_privilege(
    'anon',
    'public.platform_issue_company_license_global(uuid,text,text,numeric,numeric,integer,integer,integer,integer,text,text,uuid)',
    'EXECUTE'
  ) then
    raise exception 'Untrusted roles can execute the global company license activation RPC';
  end if;

  if not has_function_privilege(
    'service_role',
    'public.platform_issue_company_license_global(uuid,text,text,numeric,numeric,integer,integer,integer,integer,text,text,uuid)',
    'EXECUTE'
  ) then
    raise exception 'service_role is missing global company license activation permission';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'company_licenses'
      and column_name = 'currency_code'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'company_licenses'
      and column_name = 'monthly_price_amount'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'company_subscriptions'
      and column_name = 'amount'
  ) then
    raise exception 'Worldwide company billing columns are missing';
  end if;

  if has_table_privilege('anon', 'public.platform_sales_leads', 'SELECT')
     or has_table_privilege('authenticated', 'public.platform_sales_leads', 'SELECT')
     or has_table_privilege('anon', 'public.platform_sales_activities', 'SELECT')
     or has_table_privilege('authenticated', 'public.platform_sales_activities', 'SELECT') then
    raise exception 'Untrusted roles can read the internal sales CRM';
  end if;

  if not has_table_privilege('service_role', 'public.platform_sales_leads', 'SELECT')
     or not has_table_privilege('service_role', 'public.platform_sales_leads', 'INSERT')
     or not has_table_privilege('service_role', 'public.platform_sales_leads', 'UPDATE')
     or not has_table_privilege('service_role', 'public.platform_sales_activities', 'INSERT') then
    raise exception 'service_role is missing expected internal sales CRM permissions';
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies' and column_name = 'billing_country_code'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies' and column_name = 'preferred_currency'
  ) or not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies' and column_name = 'time_zone'
  ) then
    raise exception 'Global company profile columns are missing';
  end if;

  raise notice 'UNITY AI company licensing schema checks passed.';
end;
$$;
