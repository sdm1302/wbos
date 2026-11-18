import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
export async function supabase() {
  const store = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,{
    cookies: {getAll: () => store.getAll(), setAll: values => {try {values.forEach(({name,value,options})=>store.set(name,value,options));} catch {/* Server components rely on proxy refresh. */}}}
  });
}
export function admin() {
  if(!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Server configuration is incomplete.');
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
}
