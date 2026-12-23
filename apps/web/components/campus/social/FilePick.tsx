"use client";

import { useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";

/** A button that picks one file. Shows the chosen name with a remove (x). `onPick` hands back the file, for previews. */
export function FilePick({ name, accept, label, icon, onPick }: { name: string; accept: string; label: string; icon: ReactNode; onPick?: (f: File | null) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const set = (f: File | null) => { setFile(f); onPick?.(f); if (!f && ref.current) ref.current.value = ""; };
  return (
    <span className="fp">
      <input ref={ref} type="file" name={name} accept={accept} className="sr-only" id={`fp-${name}`} onChange={(e) => set(e.target.files?.[0] ?? null)} />
      <label htmlFor={`fp-${name}`} className="fp-btn">{icon}{file ? <span className="fp-name">{file.name}</span> : label}</label>
      {file && <button type="button" aria-label={`Remove ${file.name}`} onClick={() => set(null)}><X size={13} aria-hidden /></button>}
    </span>
  );
}
