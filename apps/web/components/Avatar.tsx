const TONES = ['#2f3fa0', '#0f766e', '#6d3fc4', '#a15c07', '#b4235a', '#1f7a3d', '#b6490f', '#3b4a63'];

/** A profile photo, or a coloured initials circle until one is uploaded. */
export function Avatar({ name, photoDocumentId, size = 96 }: { name: string; photoDocumentId?: string | null; size?: number }) {
  const initials = name.replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  const tone = TONES[[...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % TONES.length]!;
  const box = { width: size, height: size } as const;
  if (photoDocumentId) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img className="avatar" style={box} src={`/app/documents/${photoDocumentId}/download`} alt={`Photo of ${name}`} />;
  }
  return <span className="avatar avatar-initials" style={{ ...box, background: tone, fontSize: size * 0.38 }} role="img" aria-label={`${name}, no photo yet`}>{initials}</span>;
}
