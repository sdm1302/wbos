import { AuthShell } from '@/components/auth-shell';import { AuthForm } from '@/components/auth-form';import { authConfigured } from '@/lib/config';import { supabase } from '@/lib/supabase/server';import { redirect } from 'next/navigation';
export const dynamic='force-dynamic';
export default async function Page(){
 if(authConfigured()){const client=await supabase();const {data:{user}}=await client.auth.getUser();if(!user)redirect('/forgot-password');}
 return <AuthShell><AuthForm mode="reset"/></AuthShell>;
}
