-- Run as the WBOS database owner. All records and session settings roll back.
\set ON_ERROR_STOP on
begin;
select gen_random_uuid() a, gen_random_uuid() b, gen_random_uuid() ua, gen_random_uuid() ub \gset
insert into "AspNetUsers" ("Id","FullName","EmailConfirmed","PhoneNumberConfirmed","TwoFactorEnabled","LockoutEnabled","AccessFailedCount")
values (:'ua','Database check A',false,false,false,false,0),(:'ub','Database check B',false,false,false,false,0);
insert into "Businesses" ("Id","Name","OwnerId") values (:'a','Test A',:'ua'),(:'b','Test B',:'ub');
insert into "BusinessMembers" ("BusinessId","UserId","Role") values (:'a',:'ua','owner'),(:'b',:'ub','owner');
set local role wbos_runtime;
select set_config('wbos.user_id',:'ua',true),set_config('wbos.business_id',:'a',true);
select gen_random_uuid() list_id \gset
select public.import_lead_list(:'a',:'list_id','Test list','[{"name":"Test lead","phone":"12025550123","stage":"New","consent":false,"owner_name":"","field_values":{"scheme":"Partner"}}]');
select public.import_lead_list(:'a',:'list_id','Test list','[{"name":"Test lead","phone":"12025550123","stage":"New","consent":false,"owner_name":"","field_values":{"scheme":"Partner"}}]');
do $$begin
 if (select count(*) from crm_contacts) <> 1 or (select count(*) from crm_list_contacts) <> 1
    or not exists(select from crm_contacts where not consent and field_values->>'scheme'='Partner')
 then raise exception 'Import, consent or duplicate prevention failed'; end if;
end$$;
select set_config('wbos.business_id',:'b',true);
do $$begin
 if exists(select from crm_contacts) then raise exception 'Foreign contacts visible'; end if;
 begin
   insert into crm_contacts(business_id,name,phone) values(current_setting('wbos.business_id')::uuid,'Wrong workspace','12025550123');
   raise exception 'Foreign workspace write accepted';
 exception when insufficient_privilege then null; end;
end$$;
select set_config('wbos.user_id',:'ub',true);
insert into crm_contacts(business_id,name,phone) values(:'b','Second business','12025550123');
do $$begin
 if (select count(*) from crm_contacts) <> 1 then raise exception 'Second workspace isolation failed'; end if;
end$$;
rollback;
