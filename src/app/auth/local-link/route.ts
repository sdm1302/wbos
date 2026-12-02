import { NextRequest, NextResponse } from 'next/server';
import { localAccounts, localCall, localCookie, recoveryName } from '@/lib/local-accounts';

export async function GET(req:NextRequest) {
  const base='http://127.0.0.1:8764';
  if(!localAccounts() || req.headers.get('host')!=='127.0.0.1:8764') return new NextResponse(null,{status:404});
  const id=req.nextUrl.searchParams.get('id'), code=req.nextUrl.searchParams.get('code');
  const purpose=req.nextUrl.searchParams.get('purpose');
  const invalid=()=>NextResponse.redirect(base+'/login?error=1');
  if(!id||!code||id.length>128||code.length>2048) return invalid();
  if(purpose==='reset'){
    const response=NextResponse.redirect(base+'/reset-password');
    response.cookies.set(recoveryName,Buffer.from(JSON.stringify({userId:id,code})).toString('base64url'),{...localCookie,maxAge:900});
    return response;
  }
  if(purpose!=='confirm') return invalid();
  const confirmed=await localCall('confirm',{userId:id,code}).catch(()=>null);
  return confirmed?.ok?NextResponse.redirect(base+'/login?confirmed=1'):invalid();
}
