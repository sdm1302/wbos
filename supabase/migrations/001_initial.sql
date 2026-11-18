-- Run once in a NEW Supabase project using the SQL Editor.
begin;
create table public.profiles (
 id uuid primary key references auth.users on delete cascade,
 full_name text not null default '', created_at timestamptz not null default now()
);
create table public.businesses (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users on delete cascade,
 name text not null, created_at timestamptz not null default now()
);
create table public.business_members (
 business_id uuid not null references public.businesses on delete cascade,
 user_id uuid not null unique references auth.users on delete cascade,
 role text not null check(role in ('owner','admin','staff')),
 primary key(business_id,user_id)
);
create table public.whatsapp_connections (
 business_id uuid primary key references public.businesses on delete cascade,
 waba_id text not null unique, phone_number_id text not null unique,
 display_phone_number text not null, verified_name text not null default '',
 status text not null check(status in ('connected','disconnected')) default 'disconnected',
 verified_at timestamptz not null default now()
);
-- Ciphertext only. No client privileges, even for the business owner.
create table public.whatsapp_credentials (
 business_id uuid primary key references public.businesses on delete cascade,
 token_encrypted text not null, pin_encrypted text not null,
 expires_at timestamptz, updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.whatsapp_connections enable row level security;
alter table public.whatsapp_credentials enable row level security;
revoke all on public.profiles, public.businesses, public.business_members, public.whatsapp_connections, public.whatsapp_credentials from anon, authenticated;
grant select on public.profiles,public.businesses,public.business_members,public.whatsapp_connections to authenticated;
grant all on public.profiles,public.businesses,public.business_members,public.whatsapp_connections,public.whatsapp_credentials to service_role;
create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy own_membership on public.business_members for select to authenticated using (user_id=(select auth.uid()));
create policy member_business on public.businesses for select to authenticated using (exists(select 1 from public.business_members m where m.business_id=id and m.user_id=(select auth.uid())));
create policy member_connection on public.whatsapp_connections for select to authenticated using (exists(select 1 from public.business_members m where m.business_id=whatsapp_connections.business_id and m.user_id=(select auth.uid())));
create function public.create_account_workspace() returns trigger
language plpgsql security definer set search_path='' as $$
declare business uuid;
begin
 insert into public.profiles(id,full_name) values(new.id,left(coalesce(new.raw_user_meta_data->>'full_name',new.raw_user_meta_data->>'name',''),100));
 insert into public.businesses(owner_id,name) values(new.id,left(coalesce(nullif(new.raw_user_meta_data->>'business_name',''),'My business'),120)) returning id into business;
 insert into public.business_members(business_id,user_id,role) values(business,new.id,'owner');
 return new;
end;
$$;
revoke all on function public.create_account_workspace() from public, anon, authenticated;
create trigger account_workspace after insert on auth.users for each row execute procedure public.create_account_workspace();
-- Atomic write: public connection metadata and encrypted credentials commit together.
create function public.save_whatsapp_connection(p_business_id uuid,p_waba_id text,p_phone_id text,p_display_phone text,p_verified_name text,p_token text,p_pin text,p_expires_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.whatsapp_connections(business_id,waba_id,phone_number_id,display_phone_number,verified_name,status,verified_at)
 values(p_business_id,p_waba_id,p_phone_id,p_display_phone,p_verified_name,'connected',now())
 on conflict(business_id) do update set waba_id=excluded.waba_id,phone_number_id=excluded.phone_number_id,display_phone_number=excluded.display_phone_number,verified_name=excluded.verified_name,status='connected',verified_at=now();
 insert into public.whatsapp_credentials(business_id,token_encrypted,pin_encrypted,expires_at)
 values(p_business_id,p_token,p_pin,p_expires_at)
 on conflict(business_id) do update set token_encrypted=excluded.token_encrypted,pin_encrypted=excluded.pin_encrypted,expires_at=excluded.expires_at,updated_at=now();
end;
$$;
revoke all on function public.save_whatsapp_connection(uuid,text,text,text,text,text,text,timestamptz) from public,anon,authenticated;
grant execute on function public.save_whatsapp_connection(uuid,text,text,text,text,text,text,timestamptz) to service_role;
commit;
