-- UNITY AI multi-company licensing foundation.
-- This migration is staged on the feature branch only; it has not been applied to production.

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  licensing_mode text not null default 'branded'
    check (licensing_mode in ('branded', 'white_label')),
  logo_url text,
  primary_color text not null default '#111827',
  secondary_color text not null default '#c5a45a',
  assistant_name text not null default 'UNITY AI',
  assistant_instructions text not null default ''
    check (char_length(assistant_instructions) <= 12000),
  website_url text,
  contact_email text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'suspended', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'staff')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (company_id, user_id)
);

create index company_members_user_company_idx
  on public.company_members (user_id, company_id);

create table public.company_licenses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  license_type text not null check (license_type in ('branded', 'white_label')),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
  starts_at timestamptz,
  ends_at timestamptz,
  monthly_price_kes integer not null check (monthly_price_kes >= 0),
  setup_fee_kes integer not null default 0 check (setup_fee_kes >= 0),
  included_messages integer not null default 0 check (included_messages >= 0),
  included_image_requests integer not null default 0 check (included_image_requests >= 0),
  max_members integer not null default 1 check (max_members >= 1),
  features jsonb not null default '{}'::jsonb
    check (jsonb_typeof(features) = 'object'),
  terms_version text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id)
);

create index company_licenses_company_created_idx
  on public.company_licenses (company_id, created_at desc);

create table public.company_subscriptions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  license_id uuid not null,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'past_due', 'cancelled', 'expired')),
  billing_provider text not null default 'mpesa'
    check (billing_provider in ('mpesa', 'manual')),
  billing_reference text,
  amount_kes integer not null check (amount_kes >= 0),
  currency text not null default 'KES' check (currency = 'KES'),
  period_start timestamptz,
  period_end timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end is null or period_start is null or period_end > period_start),
  foreign key (company_id, license_id)
    references public.company_licenses(company_id, id) on delete restrict
);

create index company_subscriptions_company_created_idx
  on public.company_subscriptions (company_id, created_at desc);

create unique index company_subscriptions_one_current_idx
  on public.company_subscriptions (company_id)
  where status in ('active', 'past_due');

create table public.company_usage (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  metric text not null check (metric in ('messages', 'image_requests', 'members')),
  period_start date not null,
  period_end date not null,
  used_count bigint not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now(),
  unique (company_id, metric, period_start),
  check (period_end > period_start)
);

create table public.company_knowledge (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  content text not null default '',
  content_type text not null default 'text'
    check (content_type in ('text', 'faq', 'document')),
  source_filename text,
  storage_path text,
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(content) <= 200000)
);

create index company_knowledge_company_created_idx
  on public.company_knowledge (company_id, created_at desc);

-- Membership checks use tightly scoped SECURITY DEFINER helpers in a
-- non-exposed schema to avoid recursive RLS evaluation on company_members.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_company_member(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = target_company_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_company_admin(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members cm
    where cm.company_id = target_company_id
      and cm.user_id = (select auth.uid())
      and cm.role in ('owner', 'admin')
  );
$$;

revoke all on function private.is_company_member(uuid) from public, anon;
revoke all on function private.is_company_admin(uuid) from public, anon;
grant execute on function private.is_company_member(uuid) to authenticated;
grant execute on function private.is_company_admin(uuid) to authenticated;

-- New companies automatically receive an owner membership.
create or replace function private.add_company_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.company_members (company_id, user_id, role)
  values (new.id, new.owner_user_id, 'owner')
  on conflict (company_id, user_id) do nothing;
  return new;
end;
$$;

revoke all on function private.add_company_owner_membership() from public, anon, authenticated;

create trigger companies_add_owner_membership
after insert on public.companies
for each row execute function private.add_company_owner_membership();

alter table public.companies enable row level security;
alter table public.company_members enable row level security;
alter table public.company_licenses enable row level security;
alter table public.company_subscriptions enable row level security;
alter table public.company_usage enable row level security;
alter table public.company_knowledge enable row level security;

-- Remove any broad default privileges before granting the minimum required access.
-- This protects the new tables even if project-level default privileges are permissive.
revoke all privileges on table
  public.companies,
  public.company_members,
  public.company_licenses,
  public.company_subscriptions,
  public.company_usage,
  public.company_knowledge
from anon, authenticated;

grant select on public.companies to authenticated;
grant insert (owner_user_id, name, slug, licensing_mode) on public.companies to authenticated;
grant update (name, slug, logo_url, primary_color, secondary_color, assistant_name,
  assistant_instructions, website_url, contact_email)
on public.companies to authenticated;
grant select on public.company_members to authenticated;
grant select on public.company_licenses to authenticated;
grant select on public.company_subscriptions to authenticated;
grant select on public.company_usage to authenticated;
grant select, insert, update, delete on public.company_knowledge to authenticated;

create policy "Company members can view their companies"
on public.companies for select to authenticated
using (private.is_company_member(id));

create policy "Users can create a company they own"
on public.companies for insert to authenticated
with check (owner_user_id = (select auth.uid()));

create policy "Company owners and admins can update company settings"
on public.companies for update to authenticated
using (private.is_company_admin(id))
with check (private.is_company_admin(id));

create policy "Company members can view their membership list"
on public.company_members for select to authenticated
using (private.is_company_member(company_id));

create policy "Company owners and admins can view licenses"
on public.company_licenses for select to authenticated
using (private.is_company_admin(company_id));

create policy "Company owners and admins can view subscriptions"
on public.company_subscriptions for select to authenticated
using (private.is_company_admin(company_id));

create policy "Company owners and admins can view usage"
on public.company_usage for select to authenticated
using (private.is_company_admin(company_id));

create policy "Company members can read company knowledge"
on public.company_knowledge for select to authenticated
using (private.is_company_member(company_id));

create policy "Company owners and admins can add company knowledge"
on public.company_knowledge for insert to authenticated
with check (
  private.is_company_admin(company_id)
  and (created_by is null or created_by = (select auth.uid()))
);

create policy "Company owners and admins can update company knowledge"
on public.company_knowledge for update to authenticated
using (private.is_company_admin(company_id))
with check (private.is_company_admin(company_id));

create policy "Company owners and admins can delete company knowledge"
on public.company_knowledge for delete to authenticated
using (private.is_company_admin(company_id));


-- Keep modification timestamps reliable without depending on each client.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon, authenticated;

create trigger companies_set_updated_at
before update on public.companies
for each row execute function public.set_updated_at();

create trigger company_licenses_set_updated_at
before update on public.company_licenses
for each row execute function public.set_updated_at();

create trigger company_subscriptions_set_updated_at
before update on public.company_subscriptions
for each row execute function public.set_updated_at();

create trigger company_usage_set_updated_at
before update on public.company_usage
for each row execute function public.set_updated_at();

create trigger company_knowledge_set_updated_at
before update on public.company_knowledge
for each row execute function public.set_updated_at();
