'use client';

import { useState, useTransition } from 'react';
import { savePrefs } from '../app/app/settings/actions';

export interface Prefs { theme: 'light' | 'dark' | 'system'; font: 'inter' | 'atkinson' | 'serif'; textSize: 90 | 100 | 112 | 125; accent: 'orange' | 'indigo' | 'teal' | 'rose'; reduceMotion: boolean; showPhone: boolean; showEmail: boolean }

const ACCENT: Record<Prefs['accent'], string> = { orange: '#ff5701', indigo: '#4361ee', teal: '#0f9d8a', rose: '#d6336c' };

/** Applies a setting to the page the moment it is chosen, then saves it to the person's account. */
export function applyPrefs(p: Partial<Prefs>): void {
  const h = document.documentElement;
  if (p.theme) h.dataset.theme = p.theme === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p.theme;
  if (p.font) h.dataset.font = p.font;
  if (p.textSize) h.dataset.size = String(p.textSize);
  if (p.accent) h.dataset.accent = p.accent;
  if (p.reduceMotion !== undefined) h.dataset.motion = p.reduceMotion ? 'reduce' : 'full';
}

function useSaver(initial: Prefs) {
  const [prefs, setPrefs] = useState(initial);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = (patch: Partial<Prefs>) => {
    const before = prefs;
    setPrefs({ ...prefs, ...patch }); applyPrefs(patch); setError(null);
    start(async () => {
      const r = await savePrefs(patch);
      if (r.ok) { setSaved(true); setTimeout(() => setSaved(false), 1600); } else { setPrefs(before); applyPrefs(before); setError(r.message); }
    });
  };
  return { prefs, change, pending, saved, error };
}

const Status = ({ saved, pending, error }: { saved: boolean; pending: boolean; error: string | null }) => (
  <p className={saved ? 'saved on' : 'saved'} role="status" aria-live="polite">{error ? <span style={{ color: '#a32d00' }}>{error}</span> : pending ? 'Saving…' : saved ? 'Saved to your account' : ''}</p>
);

export function AppearanceForm({ initial }: { initial: Prefs }) {
  const { prefs, change, pending, saved, error } = useSaver(initial);
  const opt = (on: boolean, onClick: () => void, children: React.ReactNode) => <button type="button" className="opt" aria-pressed={on} onClick={onClick}>{children}</button>;
  return (
    <div className="set-group">
      <Status saved={saved} pending={pending} error={error} />
      <section className="set-row"><h3>Theme</h3><p>Dark is easier on the eyes at night. System follows your device.</p>
        <div className="opts">{([['light', 'Light', ''], ['dark', 'Dark', 'dark'], ['system', 'Match my device', 'sys']] as const).map(([k, l, c]) => opt(prefs.theme === k, () => change({ theme: k }), <><span className={`th-prev ${c}`} /><b>{l}</b></>))}</div></section>
      <section className="set-row"><h3>Accent colour</h3><p>The colour of buttons and highlights.</p>
        <div className="opts">{(Object.keys(ACCENT) as Prefs['accent'][]).map((k) => opt(prefs.accent === k, () => change({ accent: k }), <><span className="sw" style={{ background: ACCENT[k] }} /><b style={{ textTransform: 'capitalize' }}>{k}</b></>))}</div></section>
      <section className="set-row"><h3>Font</h3><p>Pick the one you read most easily.</p>
        <div className="opts">{([['inter', 'Inter', 'Clean and modern', 'var(--font-body)'], ['atkinson', 'Atkinson Hyperlegible', 'Built for easy reading', 'var(--font-atkinson)'], ['serif', 'Source Serif', 'Classic, like print', 'var(--font-serif)']] as const).map(([k, l, d, ff]) => opt(prefs.font === k, () => change({ font: k }), <><b style={{ fontFamily: ff }}>{l}</b><small style={{ fontFamily: ff }}>{d}. The quick brown fox.</small></>))}</div></section>
      <section className="set-row"><h3>Text size</h3><p>Makes everything larger or smaller.</p>
        <div className="opts">{([[90, 'Small'], [100, 'Normal'], [112, 'Large'], [125, 'Extra large']] as const).map(([k, l]) => opt(prefs.textSize === k, () => change({ textSize: k }), <><b>{l}</b><small>{k}%</small></>))}</div></section>
      <section className="set-row"><div className="toggle-row" style={{ border: 0, padding: 0 }}><span><b>Reduce motion</b><small>Turns off animations, the live pulse and hover movement.</small></span>
        <button type="button" className={prefs.reduceMotion ? 'switch-btn on' : 'switch-btn'} role="switch" aria-checked={prefs.reduceMotion} aria-label="Reduce motion" onClick={() => change({ reduceMotion: !prefs.reduceMotion })}><i /></button></div></section>
    </div>
  );
}

export function PrivacyForm({ initial, contact }: { initial: Prefs; contact: { email: string | null; phone: string | null } }) {
  const { prefs, change, pending, saved, error } = useSaver(initial);
  const row = (key: 'showPhone' | 'showEmail', title: string, hint: string) => (
    <div className="toggle-row"><span><b>{title}</b><small>{hint}</small></span>
      <button type="button" className={prefs[key] ? 'switch-btn on' : 'switch-btn'} role="switch" aria-checked={prefs[key]} aria-label={title} onClick={() => change({ [key]: !prefs[key] } as Partial<Prefs>)}><i /></button></div>
  );
  return (
    <div className="set-group">
      <Status saved={saved} pending={pending} error={error} />
      {row('showEmail', 'Show my email to colleagues', 'On your profile page and in the staff directory.')}
      {row('showPhone', 'Show my phone number to colleagues', 'Turn this off if you would rather be reached by email.')}
      <p className="gmeta">What a colleague sees now: email <b>{prefs.showEmail ? (contact.email ?? 'not set') : 'hidden'}</b> · phone <b>{prefs.showPhone ? (contact.phone ?? 'not set') : 'hidden'}</b>. The principal and the staff office can always see both, because they run the college.</p>
    </div>
  );
}
