-- 我们的衣柜：双人账号、邀请码、私有备份和只读共享
-- 在 Supabase SQL Editor 中完整运行一次。

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '衣柜成员',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.couples (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique
    check (invite_code ~ '^[A-Z2-9]{6}$'),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.couple_members (
  couple_id uuid not null references public.couples(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null default 'member'
    check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (couple_id, user_id)
);

create table if not exists public.private_snapshots (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default
    '{"wardrobes":[],"categories":[],"garments":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.shared_snapshots (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default
    '{"wardrobes":[],"categories":[],"garments":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.media_files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  object_path text not null unique,
  shared boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists private_snapshots_set_updated_at
  on public.private_snapshots;
create trigger private_snapshots_set_updated_at
before update on public.private_snapshots
for each row execute function public.set_updated_at();

drop trigger if exists shared_snapshots_set_updated_at
  on public.shared_snapshots;
create trigger shared_snapshots_set_updated_at
before update on public.shared_snapshots
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(new.raw_user_meta_data ->> 'display_name', ''),
      split_part(coalesce(new.email, '衣柜成员'), '@', 1)
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.current_couple_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select couple_id
  from public.couple_members
  where user_id = auth.uid()
  limit 1
$$;

create or replace function public.are_partners(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members mine
    join public.couple_members theirs
      on theirs.couple_id = mine.couple_id
    where mine.user_id = auth.uid()
      and theirs.user_id = target_user_id
      and target_user_id <> auth.uid()
  )
$$;

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.private_snapshots enable row level security;
alter table public.shared_snapshots enable row level security;
alter table public.media_files enable row level security;

drop policy if exists "profiles_read_self_or_partner" on public.profiles;
create policy "profiles_read_self_or_partner"
on public.profiles for select
to authenticated
using (id = auth.uid() or public.are_partners(id));

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
on public.profiles for insert
to authenticated
with check (id = auth.uid());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
on public.profiles for update
to authenticated
using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists "couples_read_own" on public.couples;
create policy "couples_read_own"
on public.couples for select
to authenticated
using (id = public.current_couple_id());

drop policy if exists "members_read_own_couple" on public.couple_members;
create policy "members_read_own_couple"
on public.couple_members for select
to authenticated
using (couple_id = public.current_couple_id());

drop policy if exists "private_snapshot_owner_all"
  on public.private_snapshots;
create policy "private_snapshot_owner_all"
on public.private_snapshots for all
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "shared_snapshot_owner_write"
  on public.shared_snapshots;
create policy "shared_snapshot_owner_write"
on public.shared_snapshots for all
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "shared_snapshot_partner_read"
  on public.shared_snapshots;
create policy "shared_snapshot_partner_read"
on public.shared_snapshots for select
to authenticated
using (
  owner_id = auth.uid()
  or public.are_partners(owner_id)
);

drop policy if exists "media_owner_all" on public.media_files;
create policy "media_owner_all"
on public.media_files for all
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists "media_partner_read" on public.media_files;
create policy "media_partner_read"
on public.media_files for select
to authenticated
using (shared and public.are_partners(owner_id));

create or replace function public.create_couple_invite()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_code text;
  new_code text;
  new_couple_id uuid;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select c.invite_code
  into existing_code
  from public.couple_members m
  join public.couples c on c.id = m.couple_id
  where m.user_id = auth.uid()
  limit 1;

  if existing_code is not null then
    return existing_code;
  end if;

  loop
    select string_agg(
      substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1),
      ''
    )
    into new_code
    from generate_series(1, 6);

    exit when not exists (
      select 1 from public.couples where invite_code = new_code
    );
  end loop;

  insert into public.couples (invite_code, created_by)
  values (new_code, auth.uid())
  returning id into new_couple_id;

  insert into public.couple_members (couple_id, user_id, role)
  values (new_couple_id, auth.uid(), 'owner');

  return new_code;
end;
$$;

create or replace function public.join_couple_invite(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_couple public.couples%rowtype;
  existing_couple_id uuid;
  member_count integer;
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  select couple_id into existing_couple_id
  from public.couple_members
  where user_id = auth.uid()
  limit 1;

  select * into target_couple
  from public.couples
  where invite_code = upper(trim(p_invite_code))
  for update;

  if target_couple.id is null then
    raise exception '邀请码不存在';
  end if;

  if existing_couple_id is not null then
    if existing_couple_id = target_couple.id then
      return jsonb_build_object('paired', true);
    end if;
    raise exception '当前账号已经绑定了另一组衣柜';
  end if;

  select count(*) into member_count
  from public.couple_members
  where couple_id = target_couple.id;

  if member_count >= 2 then
    raise exception '这个邀请码已经完成双人绑定';
  end if;

  insert into public.couple_members (couple_id, user_id, role)
  values (target_couple.id, auth.uid(), 'member');

  return jsonb_build_object('paired', true);
end;
$$;

create or replace function public.pairing_status()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  my_couple_id uuid;
  my_invite_code text;
  partner_id uuid;
  partner_name text;
begin
  select m.couple_id, c.invite_code
  into my_couple_id, my_invite_code
  from public.couple_members m
  join public.couples c on c.id = m.couple_id
  where m.user_id = auth.uid()
  limit 1;

  if my_couple_id is null then
    return jsonb_build_object(
      'paired', false,
      'inviteCode', '',
      'coupleId', '',
      'partnerId', '',
      'partnerName', ''
    );
  end if;

  select m.user_id, p.display_name
  into partner_id, partner_name
  from public.couple_members m
  left join public.profiles p on p.id = m.user_id
  where m.couple_id = my_couple_id
    and m.user_id <> auth.uid()
  limit 1;

  return jsonb_build_object(
    'paired', partner_id is not null,
    'inviteCode', my_invite_code,
    'coupleId', my_couple_id::text,
    'partnerId', coalesce(partner_id::text, ''),
    'partnerName', coalesce(partner_name, '')
  );
end;
$$;

revoke all on function public.current_couple_id() from public;
revoke all on function public.are_partners(uuid) from public;
revoke all on function public.create_couple_invite() from public;
revoke all on function public.join_couple_invite(text) from public;
revoke all on function public.pairing_status() from public;

grant execute on function public.current_couple_id() to authenticated;
grant execute on function public.are_partners(uuid) to authenticated;
grant execute on function public.create_couple_invite() to authenticated;
grant execute on function public.join_couple_invite(text) to authenticated;
grant execute on function public.pairing_status() to authenticated;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'wardrobe-media',
  'wardrobe-media',
  false,
  6291456,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "wardrobe_media_owner_insert" on storage.objects;
create policy "wardrobe_media_owner_insert"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'wardrobe-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "wardrobe_media_owner_read" on storage.objects;
create policy "wardrobe_media_owner_read"
on storage.objects for select
to authenticated
using (
  bucket_id = 'wardrobe-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "wardrobe_media_partner_read" on storage.objects;
create policy "wardrobe_media_partner_read"
on storage.objects for select
to authenticated
using (
  bucket_id = 'wardrobe-media'
  and exists (
    select 1
    from public.media_files media
    where media.object_path = storage.objects.name
      and media.shared = true
      and public.are_partners(media.owner_id)
  )
);

drop policy if exists "wardrobe_media_owner_update" on storage.objects;
create policy "wardrobe_media_owner_update"
on storage.objects for update
to authenticated
using (
  bucket_id = 'wardrobe-media'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'wardrobe-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "wardrobe_media_owner_delete" on storage.objects;
create policy "wardrobe_media_owner_delete"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'wardrobe-media'
  and (storage.foldername(name))[1] = auth.uid()::text
);
