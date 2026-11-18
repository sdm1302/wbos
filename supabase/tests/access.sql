-- Run in Supabase SQL Editor on a TEST project after the migration.
-- Every fixture is rolled back, including the signup-trigger-created workspaces.
begin;
insert into auth.users(id,email,raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111','wbos-test-a@example.invalid','{"full_name":"Test A","business_name":"Test A"}'),
 ('22222222-2222-4222-8222-222222222222','wbos-test-b@example.invalid','{"full_name":"Test B","business_name":"Test B"}');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$ begin
 if (select count(*) from public.profiles)<>1 then raise exception 'Profile isolation failed';end if;
 if (select count(*) from public.businesses)<>1 then raise exception 'Business isolation failed';end if;
 if (select count(*) from public.business_members)<>1 then raise exception 'Membership isolation failed';end if;
 if has_table_privilege('authenticated','public.whatsapp_credentials','SELECT') then raise exception 'Credential read exposed';end if;
 if has_table_privilege('authenticated','public.whatsapp_connections','INSERT') then raise exception 'Connection insert exposed';end if;
 if has_table_privilege('authenticated','public.whatsapp_connections','UPDATE') then raise exception 'Connection update exposed';end if;
 if has_function_privilege('authenticated','public.save_whatsapp_connection(uuid,text,text,text,text,text,text,timestamptz)','EXECUTE') then raise exception 'Server function exposed';end if;
end $$;
reset role;
rollback;
