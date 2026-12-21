import { Logo } from '../../components/Logo';
import { redirect } from 'next/navigation';
import { createClient } from '../../lib/supabase/server';

const MIN_LENGTH = 10;

async function setPassword(formData: FormData): Promise<void> {
  'use server';
  const password = String(formData.get('password') ?? '');
  const confirm = String(formData.get('confirm') ?? '');
  if (password.length < MIN_LENGTH) redirect('/set-password?error=short');
  if (password !== confirm) redirect('/set-password?error=mismatch');
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect('/set-password?error=failed');
  redirect('/app');
}

const MESSAGES: Record<string, string> = {
  short: `Use at least ${MIN_LENGTH} characters.`,
  mismatch: 'The two passwords do not match.',
  failed: 'We could not save that password. Try a different one.',
};

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="auth">
      <Logo href={null} size="lg" />
      <h1>Choose your password</h1>
      <p className="auth-lede">You’ll use it, with your email, every time you sign in.</p>
      {error && MESSAGES[error] && <p className="notice notice-error" role="alert">{MESSAGES[error]}</p>}
      <form action={setPassword} className="auth-form">
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={MIN_LENGTH} required /></label>
        <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" minLength={MIN_LENGTH} required /></label>
        <button className="btn" type="submit">Save and continue</button>
      </form>
    </main>
  );
}
