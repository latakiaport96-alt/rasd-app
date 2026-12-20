-- ============================================================================
-- رصد الإنشاءات — مخطط قاعدة البيانات وسياسات الأمان (RLS) لـ Supabase
-- انسخ هذا الملف بالكامل وشغّله داخل: Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1) تفعيل الامتدادات المطلوبة
create extension if not exists "pgcrypto";

-- 2) جدول الأقسام الرئيسية (departments)
create table if not exists public.departments (
  id text primary key default ('dept_' || encode(gen_random_bytes(6), 'hex')),
  name text not null check (char_length(trim(name)) between 2 and 120),
  code text not null default 'DEP' check (char_length(trim(code)) between 1 and 10),
  created_at timestamptz not null default now()
);

-- 3) جدول ملفات المستخدمين المرتبط بـ Supabase Auth (profiles)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  title text not null default 'مهندس متابعة ميدانية',
  email text not null unique,
  role text not null default 'member' check (role in ('head', 'member')),
  department_id text references public.departments (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4) جدول الملاحظات الميدانية (field_observations)
create table if not exists public.field_observations (
  id uuid primary key default gen_random_uuid(),
  department_id text not null references public.departments (id) on delete restrict,
  project_name text not null check (char_length(trim(project_name)) between 2 and 250),
  contractor_name text not null check (char_length(trim(contractor_name)) between 2 and 250),
  supervisor_engineer text not null check (char_length(trim(supervisor_engineer)) between 2 and 150),
  note_text text not null check (char_length(trim(note_text)) between 3 and 5000),
  location_text text not null default '' check (char_length(location_text) <= 500),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  gps_accuracy integer check (gps_accuracy is null or gps_accuracy >= 0),
  gps_captured_at timestamptz,
  observer_id uuid not null references public.profiles (id) on delete restrict,
  observer_name text not null,
  observation_date date not null default current_date,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved', 'needs_edit')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_by_name text,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- فهارس لتسريع التصفية والتقارير
create index if not exists idx_obs_date on public.field_observations (observation_date desc);
create index if not exists idx_obs_dept on public.field_observations (department_id);
create index if not exists idx_obs_status on public.field_observations (status);
create index if not exists idx_obs_observer on public.field_observations (observer_id);
create index if not exists idx_obs_created on public.field_observations (created_at desc);

-- 5) جدول صور الملاحظات الميدانية (observation_images)
create table if not exists public.observation_images (
  id uuid primary key default gen_random_uuid(),
  observation_id uuid not null references public.field_observations (id) on delete cascade,
  storage_path text not null,
  public_url text not null,
  file_name text not null,
  size_bytes integer,
  width integer,
  height integer,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_obs_images_obs on public.observation_images (observation_id, sort_order);

-- 6) دالة مساعدة لتحديث updated_at تلقائياً
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_obs_updated_at on public.field_observations;
create trigger trg_obs_updated_at
  before update on public.field_observations
  for each row execute function public.set_updated_at();

-- 7) دالة آمنة للتحقق مما إذا كان المستخدم الحالي هو رئيس القسم (تمنع تكرار الاستعلام في RLS)
create or replace function public.is_head()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'head'
  );
$$;

-- 8) دالة تلقائية لإنشاء صف profile عند تسجيل مستخدم جديد في auth.users
-- يتم تعيين الدور الافتراضي دائماً كـ 'member' لمنع رفع الصلاحيات الذاتي
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, title, email, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'title'), ''), 'مهندس متابعة ميدانية'),
    new.email,
    'member'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 9) منع العضو العادي من تغيير عمود role أو email بنفسه
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_head() then
    if new.role is distinct from old.role then
      raise exception 'لا تملك صلاحية تغيير الدور الوظيفي.';
    end if;
    if new.email is distinct from old.email then
      raise exception 'لا تملك صلاحية تغيير البريد الإلكتروني.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_role on public.profiles;
create trigger trg_protect_profile_role
  before update on public.profiles
  for each row execute function public.protect_profile_role();

-- 10) مزامنة اسم الراصد عند تحديث الاسم في profiles
create or replace function public.sync_observer_name()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.name is distinct from old.name then
    update public.field_observations
      set observer_name = new.name
      where observer_id = new.id;
    update public.field_observations
      set reviewed_by_name = new.name
      where reviewed_by = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_observer_name on public.profiles;
create trigger trg_sync_observer_name
  after update on public.profiles
  for each row execute function public.sync_observer_name();

-- ============================================================================
-- 11) تفعيل سياسات أمان الصفوف (Row Level Security - RLS)
-- ============================================================================
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.field_observations enable row level security;
alter table public.observation_images enable row level security;

-- سياسات جدول الأقسام (departments)
drop policy if exists "departments_select_authenticated" on public.departments;
create policy "departments_select_authenticated"
  on public.departments for select
  to authenticated
  using (true);

drop policy if exists "departments_insert_head" on public.departments;
create policy "departments_insert_head"
  on public.departments for insert
  to authenticated
  with check (public.is_head());

drop policy if exists "departments_update_head" on public.departments;
create policy "departments_update_head"
  on public.departments for update
  to authenticated
  using (public.is_head())
  with check (public.is_head());

drop policy if exists "departments_delete_head" on public.departments;
create policy "departments_delete_head"
  on public.departments for delete
  to authenticated
  using (public.is_head());

-- سياسات جدول المستخدمين (profiles)
drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "profiles_update_self_or_head" on public.profiles;
create policy "profiles_update_self_or_head"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_head())
  with check (id = auth.uid() or public.is_head());

-- سياسات جدول الملاحظات الميدانية (field_observations)
-- يرى جميع الأعضاء المسجلين ملاحظات بعضهم البعض في السجل المشترك
drop policy if exists "obs_select_authenticated" on public.field_observations;
create policy "obs_select_authenticated"
  on public.field_observations for select
  to authenticated
  using (true);

-- يمكن لأي مستخدم مسجل إضافة ملاحظة باسمه فقط وبحالة مبدئية pending_review
drop policy if exists "obs_insert_own_pending" on public.field_observations;
create policy "obs_insert_own_pending"
  on public.field_observations for insert
  to authenticated
  with check (
    observer_id = auth.uid()
    and status = 'pending_review'
    and reviewed_by is null
  );

-- رئيس القسم يعدل ويراجع ويعتمد جميع الملاحظات
-- العضو يعدل ملاحظاته فقط إذا كانت pending_review أو needs_edit ولا يمكنه اعتمادها بنفسه
drop policy if exists "obs_update_head_or_own_editable" on public.field_observations;
create policy "obs_update_head_or_own_editable"
  on public.field_observations for update
  to authenticated
  using (
    public.is_head()
    or (
      observer_id = auth.uid()
      and status in ('pending_review', 'needs_edit')
    )
  )
  with check (
    public.is_head()
    or (
      observer_id = auth.uid()
      and status = 'pending_review'
      and reviewed_by is null
    )
  );

-- رئيس القسم يحذف أي ملاحظة
-- العضو يحذف ملاحظاته فقط طالما حالتها pending_review
drop policy if exists "obs_delete_head_or_own_pending" on public.field_observations;
create policy "obs_delete_head_or_own_pending"
  on public.field_observations for delete
  to authenticated
  using (
    public.is_head()
    or (
      observer_id = auth.uid()
      and status = 'pending_review'
    )
  );

-- سياسات جدول صور الملاحظات (observation_images)
drop policy if exists "obs_images_select_authenticated" on public.observation_images;
create policy "obs_images_select_authenticated"
  on public.observation_images for select
  to authenticated
  using (true);

drop policy if exists "obs_images_insert_authorized" on public.observation_images;
create policy "obs_images_insert_authorized"
  on public.observation_images for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.field_observations o
      where o.id = observation_id
        and (
          public.is_head()
          or (o.observer_id = auth.uid() and o.status in ('pending_review', 'needs_edit'))
        )
    )
  );

drop policy if exists "obs_images_delete_authorized" on public.observation_images;
create policy "obs_images_delete_authorized"
  on public.observation_images for delete
  to authenticated
  using (
    exists (
      select 1
      from public.field_observations o
      where o.id = observation_id
        and (
          public.is_head()
          or (o.observer_id = auth.uid() and o.status in ('pending_review', 'needs_edit'))
        )
    )
  );

-- ============================================================================
-- 12) إعداد مخزن الصور (Supabase Storage Bucket: observation-photos)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'observation-photos',
  'observation-photos',
  true,
  5242880, -- 5 MB لكل صورة
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "storage_photos_read_authenticated" on storage.objects;
create policy "storage_photos_read_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'observation-photos');

-- كل مستخدم يرفع الصور ضمن مجلده الخاص: {auth.uid()}/...
drop policy if exists "storage_photos_insert_own_folder" on storage.objects;
create policy "storage_photos_insert_own_folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'observation-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "storage_photos_delete_own_or_head" on storage.objects;
create policy "storage_photos_delete_own_or_head"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'observation-photos'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_head()
    )
  );

-- ============================================================================
-- 13) البيانات الأولية للأقسام الأربعة
-- ============================================================================
insert into public.departments (id, name, code)
values
  ('dept_supervision', 'الإشراف والتنفيذ', 'SUP'),
  ('dept_public_services', 'الخدمات العامة والزراعة', 'AGR'),
  ('dept_energy', 'الطاقة', 'ENG'),
  ('dept_civil_maint', 'الصيانة المدنية', 'CIV')
on conflict (id) do nothing;

-- ============================================================================
-- 14) مزامنة أي مستخدمين أُنشئوا مسبقاً في auth.users داخل جدول profiles
-- ============================================================================
insert into public.profiles (id, name, title, email, role)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)),
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'title'), ''), 'مهندس متابعة ميدانية'),
  u.email,
  'member'
from auth.users u
where u.email is not null
on conflict (id) do nothing;

-- ============================================================================
-- 15) تعيين حساب رئيس القسم (عدّل البريد الإلكتروني ثم نفّذ السطر)
-- ============================================================================
-- update public.profiles
-- set role = 'head', title = 'رئيس قسم المراقبة والمتابعة والتقييم'
-- where email = 'head@construction.gov';
