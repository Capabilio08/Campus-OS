import Link from 'next/link';
import { Logo } from '../../components/Logo';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createClient } from '../../lib/supabase/server';

async function requestReset(formData: FormData): Promise<void> {
  'use server';
  const email = String(formData.get('email') ?? '').trim();
  if (email) {
    const origin = (await headers()).get('origin') ?? 'http://localhost:3000';
    const supabase = await createClient();
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/auth/confirm?next=/set-password` });
  }
  // Same response whether or not the address has an account.
  redirect('/login?notice=reset');
}

export default function ForgotPasswordPage() {
  return (
    <main className="auth">
      <Logo href="/" size="lg" />
      <h1>Reset your password</h1>
      <p className="auth-lede">Enter your email and we’ll send a link to choose a new password.</p>
      <form action={requestReset} className="auth-form">
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <button className="btn" type="submit">Send reset link</button>
      </form>
      <p className="auth-foot"><Link href="/login">Back to sign in</Link></p>
    </main>
  );
}
