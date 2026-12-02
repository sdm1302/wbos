import { AuthShell } from '@/components/auth-shell';
import { AuthForm } from '@/components/auth-form';
export const metadata={title:'Sign in'};
export default async function Login({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}) {
 const p=await searchParams;
 return <AuthShell><AuthForm mode="login" notice={p.error?'This link is invalid or has expired. Please sign in or request a new password reset link.':p.confirmed?'Email confirmed. Sign in to connect WhatsApp.':p.updated?'Password updated. Sign in with your new password.':undefined}/></AuthShell>
}
