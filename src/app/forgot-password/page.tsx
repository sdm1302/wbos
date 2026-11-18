import { AuthShell } from '@/components/auth-shell';import { AuthForm } from '@/components/auth-form';
export const metadata={title:'Reset your password'};
export default function Page(){return <AuthShell><AuthForm mode="forgot"/></AuthShell>}
