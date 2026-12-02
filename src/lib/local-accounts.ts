import 'server-only';
import { cookies } from 'next/headers';

export const localAccounts = () => process.env.WBOS_LOCAL_ACCOUNTS === 'true';
export const sessionName = 'wbos.identity';
export const recoveryName = 'wbos.local-recovery';
export const localCookie = {httpOnly:true,sameSite:'strict' as const,secure:false,path:'/'};
export async function localCall(path:string, payload?:Record<string,string>) {
  const origin = 'http://127.0.0.1:5077';
  const token = (await cookies()).get(sessionName)?.value;
  return fetch(origin+'/local-accounts/'+path,{
    method:payload?'POST':'GET',
    headers:{Origin:origin,'Content-Type':'application/json',...(token?{Cookie:sessionName+'='+token}:{})},
    body:payload?JSON.stringify(payload):undefined,
    cache:'no-store',signal:AbortSignal.timeout(12000),redirect:'error'
  });
}
