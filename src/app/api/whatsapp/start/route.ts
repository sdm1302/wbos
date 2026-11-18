import { NextRequest,NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { metaConfigured,appUrl } from '@/lib/config';
import { requireAccount } from '@/lib/access';
export async function POST(req:NextRequest) {
 if(req.headers.get('origin')!==appUrl())return NextResponse.json({error:'Please use the configured WBOS website address.'},{status:403});
 const account=await requireAccount();
 if(account.role!=='owner'&&account.role!=='admin')return NextResponse.json({error:'Only a business owner or admin can connect WhatsApp.'},{status:403});
 if(!metaConfigured())return NextResponse.json({error:'WhatsApp connection is not configured yet. The WBOS owner needs to complete the Meta setup in README.md.'},{status:503});
 const nonce=randomBytes(32).toString('hex');const res=NextResponse.json({nonce});
 res.cookies.set('wbos-meta-state',`${account.user.id}:${nonce}`,{httpOnly:true,secure:true,sameSite:'strict',path:'/api/whatsapp',maxAge:600});
 res.headers.set('Cache-Control','no-store');return res;
}
