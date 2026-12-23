"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** Renders a sharp, genuinely scannable QR code using the installed qrcode package. */
export function QrCodeImage({ value, size = 112, label }: { value: string; size?: number; label?: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0c1020", light: "#ffffff" },
    })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!src) {
    return (
      <div
        className="grid shrink-0 place-items-center rounded-xl border border-[var(--m-rule)] bg-[#faf9f5] text-[10px] font-semibold text-[var(--m-muted)]"
        style={{ width: size, height: size }}
      >
        QR
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={label ?? `QR code for ${value}`}
      width={size}
      height={size}
      className="shrink-0 rounded-xl border border-[var(--m-rule)] bg-[#fff] p-1"
      style={{ width: size, height: size }}
    />
  );
}
