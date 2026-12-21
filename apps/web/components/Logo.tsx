import Link from 'next/link';

/** The Capabilio mark (a serif C with an orange stroke and dot), a thin rule, and the wordmark with CapOS in orange. */
export function Logo({ href = '/app', size = 'md' }: { href?: string | null; size?: 'md' | 'lg' }) {
  const inner = (
    <>
      <svg className="logo-mark" viewBox="0 0 64 64" role="img" aria-label="Capabilio">
        <text x="-1" y="52" className="logo-c">C</text>
        <path d="M24 2.5 C26 24 38 35 58 33.5" fill="none" stroke="#ff5701" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="53" cy="57.5" r="3.4" fill="#ff5701" />
      </svg>
      <i className="logo-rule" aria-hidden="true" />
      <span className="logo-word">Capabilio <b>CapOS</b></span>
    </>
  );
  return href ? <Link href={href} className={`logo logo-${size}`} aria-label="Capabilio CapOS home">{inner}</Link> : <span className={`logo logo-${size}`}>{inner}</span>;
}
