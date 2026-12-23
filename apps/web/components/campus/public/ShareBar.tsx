"use client";

import { useState } from "react";
import { Check, Link2, Printer, Share2 } from "lucide-react";

/** Copy the link, share on WhatsApp (how most notices travel), or print. The address is read in the browser, so it is always the real one. */
export function ShareBar({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => (typeof window === "undefined" ? "" : window.location.href);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy this link", url());
    }
  }
  return (
    <div className="pp-share">
      <button type="button" className="pp-btn dark" onClick={copy}>{copied ? <Check size={15} aria-hidden /> : <Link2 size={15} aria-hidden />}{copied ? "Link copied" : "Copy link"}</button>
      <a className="pp-btn" target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${title}\n`)}`} onClick={(e) => { e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(`${title}\n${url()}`)}`; }}><Share2 size={15} aria-hidden />Share on WhatsApp</a>
      <button type="button" className="pp-btn" onClick={() => window.print()}><Printer size={15} aria-hidden />Print</button>
    </div>
  );
}
