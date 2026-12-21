import Link from 'next/link';
import { Logo } from '../../components/Logo';
import { signIn } from './actions';

const MESSAGES: Record<string, string> = {
  missing: 'Enter your email and password.',
  invalid: 'That email and password do not match. Check them and try again.',
  link: 'That link has expired or was already used. Ask your college administrator to send a new invite, or reset your password.',
  reset: 'Check your email. If that address has an account, a reset link is on its way.',
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  const { error, notice } = await searchParams;
  const message = (error && MESSAGES[error]) || (notice && MESSAGES[notice]) || null;
  return (
    <main className="auth">
      <Logo href="/" size="lg" />
      <h1>Sign in</h1>
      <p className="auth-lede">Use the email your college registered for you.</p>
      {message && <p className={error ? 'notice notice-error' : 'notice'} role="alert">{message}</p>}
      <form action={signIn} className="auth-form">
        <label>Email<input name="email" type="email" autoComplete="username" required /></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn" type="submit">Sign in</button>
      </form>
      <p className="auth-foot"><Link href="/forgot-password">Forgot your password?</Link></p>
      <p className="auth-foot">Accounts are created by your college. There is no public sign-up.</p>
    </main>
  );
}
