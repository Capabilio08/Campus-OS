import Link from 'next/link';
import { AppearanceForm, PrivacyForm, type Prefs } from '../../../components/AppearanceForm';
import { Chip, Flash, hue, isPage, load } from '../../../components/ops';
import { createClient } from '../../../lib/supabase/server';
import { changePassword, signOutEverywhere } from './actions';

const TABS = [['appearance', 'Appearance'], ['security', 'Account and security'], ['privacy', 'Privacy']] as const;

export default async function Settings({ searchParams }: { searchParams: Promise<{ tab?: string; ok?: string; error?: string }> }) {
  const f = await searchParams; const tab = TABS.some(([k]) => k === f.tab) ? f.tab! : 'appearance';
  const [prefs, me] = await Promise.all([load<Prefs>('Settings', '/v1/me/preferences'), load<{ email: string | null; fullName: string; profile: object }>('Settings', '/v1/me/profile')]);
  if (isPage(prefs)) return prefs.page;
  const user = (await (await createClient()).auth.getUser()).data.user;
  const email = !isPage(me) ? me.data.email : user?.email ?? null;
  return (
    <div className="home hh">
      <h1 style={{ fontSize: 'clamp(2rem, 1.4rem + 2.4vw, 3.1rem)' }}>Settings</h1>
      <p className="page-lede">Make the application yours, keep your account safe, and choose what colleagues can see. Changes to appearance happen as you click.</p>
      <nav className="set-tabs" aria-label="Settings sections">{TABS.map(([k, l]) => <Link key={k} href={`/app/settings?tab=${k}`} className={k === tab ? 'on' : undefined} aria-current={k === tab ? 'page' : undefined}>{l}</Link>)}</nav>
      <Flash ok={f.ok} error={f.error} />

      {tab === 'appearance' && <section className="gcard" style={hue('#ff5701')} aria-label="Appearance"><div className="stack"><AppearanceForm initial={prefs.data} /></div></section>}

      {tab === 'security' && (
        <div className="panels2">
          <section className="gcard" style={hue('#4361ee')} aria-label="Change password"><div className="stack"><h3 className="gt">Change your password</h3>
            <p className="gmeta" style={{ margin: 0 }}>Use at least 10 characters. A few random words is stronger than a clever short one.</p>
            <form action={changePassword} className="pw-form">
              <label>Current password<input name="current" type="password" autoComplete="current-password" required /></label>
              <label>New password<input name="next" type="password" autoComplete="new-password" required minLength={10} /></label>
              <label>New password again<input name="again" type="password" autoComplete="new-password" required minLength={10} /></label>
              <button className="btn" type="submit" style={{ justifySelf: 'start' }}>Change password</button>
            </form></div></section>
          <section className="gcard" style={hue('#19b394')} aria-label="Your account"><div className="stack"><h3 className="gt">Your account</h3>
            <span className="chips"><Chip tone="good">Signed in</Chip></span><p style={{ margin: 0 }}>{email ?? 'No email on this account'}</p>
            <p className="gmeta" style={{ margin: 0 }}>Signed in since {user?.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'now'}. Forgot your password? <Link className="link" href="/forgot-password">Reset it by email</Link>.</p>
            <h3 className="gt" style={{ fontSize: '1rem', marginTop: '.6rem' }}>Lost a device?</h3>
            <p className="gmeta" style={{ margin: 0 }}>Sign out everywhere ends every session on every device, including this one.</p>
            <form action={signOutEverywhere}><button className="btn small ghost" type="submit">Sign out of all devices</button></form></div></section>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="panels2">
          <section className="gcard" style={hue('#8a6cff')} aria-label="Who sees your contact details"><div className="stack"><h3 className="gt">Who sees your contact details</h3>
            <PrivacyForm initial={prefs.data} contact={{ email, phone: null }} /></div></section>
          <section className="gcard" style={hue('#f5a524')} aria-label="Your data"><div className="stack"><h3 className="gt">Your data</h3>
            <p className="gmeta" style={{ margin: 0 }}>Download a copy of what Campus OS holds about you: your profile, publications and settings. Attendance, marks and other college records belong to the college and are not included.</p>
            <a className="btn small" href="/app/settings/export" download>Download my data</a>
            <p className="gmeta" style={{ margin: 0 }}>Your profile is yours to edit any time from <Link className="link" href="/app/me">My profile</Link>.</p></div></section>
        </div>
      )}
    </div>
  );
}
