import { NextRequest, NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase/server';
import { appUrl, authConfigured } from '@/lib/config';
export async function GET(req:NextRequest) {
  const hash=req.nextUrl.searchParams.get('token_hash'),type=req.nextUrl.searchParams.get('type');
  if(authConfigured()&&hash&&(type==='email'||type==='recovery')) {
    const client=await supabase();const {error}=await client.auth.verifyOtp({token_hash:hash,type});
    if(!error) return NextResponse.redirect(new URL(type==='recovery'?'/reset-password':'/connect-whatsapp',appUrl()));
  }
  return NextResponse.redirect(new URL('/login?error=link',appUrl()));
}
