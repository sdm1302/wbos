import { requireAccount, activeConnection } from '@/lib/access';
import { redirect } from 'next/navigation';
import { signOut } from '@/app/actions';
export const dynamic = 'force-dynamic';
export const metadata = {title:'Business workspace'};
export default async function Page() {
  const {businessId} = await requireAccount();
  if (!await activeConnection(businessId)) redirect('/connect-whatsapp');
  return <main style={{height:'100dvh',display:'flex',flexDirection:'column'}}>
    <iframe title="WBOS business workspace" src="/business-workspace.html" style={{border:0,width:'100%',flex:1}}/>
    <form action={signOut} style={{textAlign:'right',padding:'3px 18px'}}><button>Sign out</button></form>
  </main>;
}
