import type { Metadata } from 'next';
import { Atkinson_Hyperlegible, Bricolage_Grotesque, Inter, Source_Serif_4 } from 'next/font/google';
import { cookies } from 'next/headers';
import Script from 'next/script';
import './globals.css';

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['wdth'],
});
const body = Inter({
  subsets: ['latin'],
  variable: '--font-body',
});

const atkinson = Atkinson_Hyperlegible({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-atkinson' });
const serif = Source_Serif_4({ subsets: ['latin'], variable: '--font-serif' });
const logo = Source_Serif_4({ subsets: ['latin'], weight: ['700', '800'], variable: '--font-logo' });

/** Applies the saved theme before first paint so there is no flash. */
const THEME_BOOT = `try{var h=document.documentElement;if(h.dataset.theme==='system'){h.dataset.theme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}}catch(e){}`;

export const metadata: Metadata = {
  title: 'Capabilio CapOS: the Campus Operating System',
  description:
    'CapOS, the Campus Operating System, runs every office from a single record, so nothing is typed twice. See how to move from ECAP one office at a time.',
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let prefs: Record<string, unknown> = {};
  try { prefs = JSON.parse((await cookies()).get('cap_prefs')?.value ?? '{}') as Record<string, unknown>; } catch { prefs = {}; }
  return (
    <html lang="en-IN" className={`${display.variable} ${body.variable} ${atkinson.variable} ${serif.variable} ${logo.variable}`}
      data-theme={pick(prefs.theme, ['light', 'dark', 'system'], 'light')} data-font={pick(prefs.font, ['inter', 'atkinson', 'serif'], 'inter')}
      data-size={pick(String(prefs.textSize ?? '100'), ['90', '100', '112', '125'], '100')} data-accent={pick(prefs.accent, ['orange', 'indigo', 'teal', 'rose'], 'orange')}
      data-motion={prefs.reduceMotion === true ? 'reduce' : 'full'} suppressHydrationWarning>
      <body><Script id="theme-boot" strategy="beforeInteractive">{THEME_BOOT}</Script>{children}</body>
    </html>
  );
}
