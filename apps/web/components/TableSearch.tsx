'use client';

import { useState } from 'react';

/**
 * A search box that narrows a list as you type, without reloading, so anything already typed into a form on the page is kept.
 * `target` is the id of a table (its body rows are filtered) or of a card grid (its children are filtered).
 */
export function TableSearch({ target, label = 'Search this list', placeholder = 'Type to filter' }: { target: string; label?: string; placeholder?: string }) {
  const [shown, setShown] = useState<number | null>(null);

  const filter = (value: string) => {
    const root = document.getElementById(target);
    if (!root) return;
    const needle = value.trim().toLowerCase();
    const rows = Array.from(root.matches('[data-grid]') ? root.children : root.querySelectorAll('tbody tr')) as HTMLElement[];
    let count = 0;
    for (const row of rows) {
      const hit = !needle || (row.textContent ?? '').toLowerCase().includes(needle);
      row.hidden = !hit;
      if (hit) count += 1;
    }
    setShown(needle ? count : null);
  };

  return (
    <div className="table-search" role="search">
      <label><span className="sr-only">{label}</span>
        <input type="search" placeholder={placeholder} aria-controls={target} onChange={(e) => filter(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); /* never submit a marks or attendance form by accident */ }} /></label>
      {shown !== null && <small role="status">{shown === 0 ? 'Nothing matches' : `${shown} shown`}</small>}
    </div>
  );
}
