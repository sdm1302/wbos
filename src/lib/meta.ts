import 'server-only';
import { createHmac } from 'node:crypto';
export function graphBase() {const v=process.env.NEXT_PUBLIC_META_GRAPH_VERSION || 'v27.0';if(!/^v\d+\.0$/.test(v))throw new Error('Invalid Graph version.');return `https://graph.facebook.com/${v}`;}
export async function graph<T>(path:string,token:string,method='GET',body?:unknown):Promise<T> {
  const url=new URL(`${graphBase()}/${path}`);
  url.searchParams.set('appsecret_proof',createHmac('sha256',process.env.META_APP_SECRET!).update(token).digest('hex'));
  const res=await fetch(url,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});
  const data=await res.json();if(!res.ok||data.error)throw new Error('Meta could not verify this connection.');return data;
}
export type Phone = {id:string;display_phone_number:string;verified_name?:string;code_verification_status?:string;status?:string};
