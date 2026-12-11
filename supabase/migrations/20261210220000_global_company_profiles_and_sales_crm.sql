-- Global company profile and internal sales CRM foundation.
-- Staged on feature branch only. Apply to a test database before production.
begin;

alter table public.companies
  add column if not exists billing_country_code char(2),
  add column if not exists billing_address text,
  add column if not exists billing_city text,
  add column if not exists billing_postal_code text,
  add column if not exists preferred_currency char(3) not null default 'KES',
  add column if not exists preferred_language text not null default 'en',
  add column if not exists time_zone text not null default 'Africa/Nairobi',
  add column if not exists company_phone text,
  add column if not exists contact_email text,
  add column if not exists website_url text,
  add column if not exists company_registration_number text;

alter table public.companies
  add constraint companies_billing_country_code_format
    check (billing_country_code is null or billing_country_code ~ '^[A-Z]{2}$'),
  add constraint companies_preferred_currency_format
    check (preferred_currency ~ '^[A-Z]{3}$'),
  add constraint companies_preferred_language_format
    check (preferred_language ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  add constraint companies_time_zone_length
    check (char_length(time_zone) between 1 and 80),
  add constraint companies_billing_address_length
    check (billing_address is null or char_length(billing_address) <= 500);

-- Internal prospect pipeline. No customer-facing role can read or mutate it.
create table public.platform_sales_leads (
  id uuid primary key default gen_random_uuid(),
  company_name text not null check (char_length(btrim(company_name)) between 2 and 180),
  website_url text,
  country_code char(2) not null check (country_code ~ '^[A-Z]{2}$'),
  city text,
  industry text,
  contact_name text,
  contact_role text,
  public_contact_email text,
  public_contact_phone text,
  source_url text,
  source_type text not null default 'manual'
    check (source_type in ('manual','public_directory','referral','inbound','event')),
  status text not null default 'new'
    check (status in ('new','researched','contacted','replied','demo_scheduled','proposal_sent','negotiation','won','lost','not_a_fit')),
  estimated_monthly_value numeric(18,3),
  currency_code char(3) not null default 'KES'
    check (currency_code ~ '^[A-Z]{3}$'),
  owner_user_id uuid references auth.users(id) on delete set null,
  next_follow_up_at timestamptz,
  last_contacted_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index platform_sales_leads_pipeline_idx
  on public.platform_sales_leads(status, next_follow_up_at, created_at desc);
create index platform_sales_leads_country_idx
  on public.platform_sales_leads(country_code, status);
create unique index platform_sales_leads_email_unique
  on public.platform_sales_leads(lower(public_contact_email))
  where public_contact_email is not null;

create table public.platform_sales_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.platform_sales_leads(id) on delete cascade,
  activity_type text not null
    check (activity_type in ('research','email_draft','email_sent','call','meeting','demo','proposal','follow_up','note','status_change')),
  subject text,
  details text not null default '',
  occurred_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index platform_sales_activities_lead_time_idx
  on public.platform_sales_activities(lead_id, occurred_at desc);

alter table public.platform_sales_leads enable row level security;
alter table public.platform_sales_activities enable row level security;

revoke all privileges on table public.platform_sales_leads, public.platform_sales_activities
  from public, anon, authenticated;
-- Sales CRM access is deliberately service-role only. Platform-admin API must
-- authenticate an allowlisted admin before using the service-role key.
grant all privileges on table public.platform_sales_leads, public.platform_sales_activities
  to service_role;

create trigger platform_sales_leads_set_updated_at
before update on public.platform_sales_leads
for each row execute function public.set_updated_at();

commit;
