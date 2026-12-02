import 'server-only';
import {localAccounts, localCall} from './local-accounts';
import { redirect } from 'next/navigation';
import { authConfigured,metaConfigured } from './config';
import { supabase,admin } from './supabase/server';
import { decrypt } from './security';
import { graph,type Phone } from './meta';
export async function requireAccount() {
 if(localAccounts()){
   const res=await localCall('me').catch(()=>null);
   if(!res?.ok) redirect('/login');
   const {id,businessId,role}=await res.json() as {id:string;businessId:string;role:string};
   return {user:{id},businessId,role};
 }
 if(!authConfigured()) redirect('/login');
 const client=await supabase();const {data:{user},error}=await client.auth.getUser();
 if(error||!user)redirect('/login');
 if(!user.email_confirmed_at)redirect('/login');
 const {data:membership,error:memberError}=await client.from('business_members').select('business_id,role').eq('user_id',user.id).single();
 if(memberError||!membership) throw new Error('Business workspace is missing. Run the database migration.');
 return {user,client,businessId:membership.business_id as string,role:membership.role as string};
}
export async function activeConnection(businessId:string) {
 if(localAccounts()||!metaConfigured())return null;
 const db=admin(); const {data:conn}=await db.from('whatsapp_connections').select('*').eq('business_id',businessId).eq('status','connected').maybeSingle();
 if(!conn)return null;
 const {data:secret}=await db.from('whatsapp_credentials').select('token_encrypted,expires_at').eq('business_id',businessId).maybeSingle();
 if(!secret||secret.expires_at&&new Date(secret.expires_at).getTime()<=Date.now())return null;
 try {
  const token=decrypt(secret.token_encrypted,process.env.TOKEN_ENCRYPTION_KEY!);
  const phone=await graph<Phone>(`${conn.phone_number_id}?fields=id,display_phone_number,code_verification_status,status`,token);
  if(phone.id!==conn.phone_number_id||phone.status!=='CONNECTED'||phone.code_verification_status!=='VERIFIED')return null;
  return {...conn,display_phone_number:phone.display_phone_number};
 } catch {return null;} // Fail closed on revocation, token problems and network outages.
}
