import { NextResponse, type NextRequest } from 'next/server';
import { supabase } from '@/lib/supabase/server';
import { authConfigured, appUrl } from '@/lib/config';
import { safeNext } from '@/lib/security';
export async function GET(request:NextRequest) {
  const code=request.nextUrl.searchParams.get('code');
  if(code&&authConfigured()) {
    const client=await supabase();const {error}=await client.auth.exchangeCodeForSession(code);
    if(!error) return NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get('next')),appUrl()));
  }
  return NextResponse.redirect(new URL('/login?error=link',appUrl()));
}
