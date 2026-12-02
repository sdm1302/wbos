'use server';
import { cookies } from 'next/headers';
import { localAccounts,localCall,localCookie,recoveryName,sessionName } from '@/lib/local-accounts';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { authConfigured, appUrl } from '@/lib/config';
import { supabase } from '@/lib/supabase/server';
export type FormState = {error?:string; success?:string;localPickup?:boolean};
const missing = {error:'WBOS is not connected to its sign-in service yet. Follow the setup guide in WBO/README.md.'};
const field = (f:FormData,k:string) => String(f.get(k)||'').trim();
export async function authenticate(_:FormState,form:FormData):Promise<FormState> {
  const mode = field(form,'mode'); const email=field(form,'email'); const password=String(form.get('password')||'');
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254) return {error:'Enter a valid email address.'};
  if(localAccounts()){
    if(!['signup','login','forgot'].includes(mode)) return {error:'Unknown account action.'};
    const result=await localCall(mode==='signup'?'register':mode,{email,password,name:field(form,'name'),business:field(form,'business')}).catch(()=>null);
    if(!result) return {error:'The local account service is unavailable. Please try again.'};
    if(result.status===429) return {error:'Too many attempts. Please wait a minute and try again.'};
    if(!result.ok) return {error:mode==='signup'?'Check your name, business and email. Use 12 to 128 characters with uppercase, lowercase, a number and a symbol.':'Unable to sign in. Check your password and confirm your email first.'};
    if(mode!=='login') return {localPickup:true,success:'Press Win + R, enter %LOCALAPPDATA%\\WBOS\\Test mail and press Enter. Open the newest message for your address and copy its link into this browser.'};
    const session=result.headers.getSetCookie().find(v=>v.startsWith(sessionName+'='))?.split(';')[0].slice(sessionName.length+1);
    if(!session) return {error:'Unable to establish a session. Please try again.'};
    (await cookies()).set(sessionName,session,localCookie);
    redirect('/connect-whatsapp');
  }
  if(!authConfigured()) return missing;
  const client = await supabase();
  if(mode==='forgot') {
    const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:`${appUrl()}/auth/callback?next=/reset-password`});
    if(error) return {error:'We could not send the reset email. Please wait a moment and try again.'};
    return {success:'If an account exists for this email, you’ll receive a password reset link shortly.'};
  }
  if(mode==='signup') {
    const name=field(form,'name'), business=field(form,'business');
    if(name.length<2||name.length>100||business.length<2||business.length>120) return {error:'Enter your name and business name (at least 2 characters each).'};
    if(password.length<12||password.length>128) return {error:'Use a password between 12 and 128 characters.'};
    const {data,error}=await client.auth.signUp({email,password,options:{data:{full_name:name,business_name:business},emailRedirectTo:`${appUrl()}/auth/callback`}});
    if(error) return {error:'We could not create this account. Try signing in if you already registered, or try again later.'};
    if(!data.session) return {success:'Check your email to confirm your account. After verification, you’ll connect WhatsApp.'};
  } else if(mode==='login') {
    if(!password||password.length>128) return {error:'Enter your password.'};
    const {error}=await client.auth.signInWithPassword({email,password});
    if(error) return {error:'Unable to sign in. Check your email and password, and confirm your email if you haven’t already.'};
  } else return {error:'Please reload this page and try again.'};
  revalidatePath('/','layout'); redirect('/connect-whatsapp');
}
export async function googleLogin():Promise<FormState> {
  if(localAccounts()) return {error:'Use email and password for this local test.'};
  if(!authConfigured()) return missing;
  if(process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED!=='true') return {error:'Google sign-in has not been enabled yet. You can use email and password once setup is complete.'};
  const client=await supabase();
  const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${appUrl()}/auth/callback`}});
  if(error||!data.url) return {error:'Google sign-in is unavailable. Please try again.'};
  redirect(data.url);
}
export async function resetPassword(_:FormState,form:FormData):Promise<FormState> {
  const password=String(form.get('password')||'');
  if(password.length<12||password.length>128) return {error:'Use a password between 12 and 128 characters.'};
  if(password!==String(form.get('confirm')||'')) return {error:'The passwords do not match.'};
  if(localAccounts()){
    const jar=await cookies();
    let ticket;
    try {ticket=JSON.parse(Buffer.from(jar.get(recoveryName)?.value||'','base64url').toString())} catch {return {error:'Request a fresh password reset link.'}}
    const result=await localCall('reset',{userId:ticket.userId,code:ticket.code,password}).catch(()=>null);
    if(!result?.ok) return {error:'Check the reset link and use a password with uppercase, lowercase, a number and a symbol.'};
    jar.delete(recoveryName);jar.delete(sessionName);redirect('/login?updated=1');
  }
  if(!authConfigured()) return missing;
  const client=await supabase(); const {data:{user}}=await client.auth.getUser();
  if(!user) return {error:'Your reset link has expired. Request a new link.'};
  const {error}=await client.auth.updateUser({password});
  if(error) return {error:'Unable to update your password. Request a fresh reset link and try again.'};
  await client.auth.signOut({scope:'global'}); redirect('/login?updated=1');
}
export async function signOut() {
  if(localAccounts()){const jar=await cookies();await localCall('logout',{}).catch(()=>null);jar.delete(sessionName);redirect('/login');}
  if(authConfigured()) {const client=await supabase();await client.auth.signOut();}
  revalidatePath('/','layout'); redirect('/login');
}
