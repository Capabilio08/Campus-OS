'use client';

import { useState } from 'react';
import { ENTRY_EVENTS } from '../lib/site';

export function OneEntry() {
  const [selected, setSelected] = useState(ENTRY_EVENTS[0]!.id);
  const event = ENTRY_EVENTS.find((e) => e.id === selected) ?? ENTRY_EVENTS[0]!;

  return (
    <div className="entry">
      <div className="entry-head">
        <span className="entry-prompt">Enter once:</span>
        <div className="entry-tabs" role="group" aria-label="Choose what happens">
          {ENTRY_EVENTS.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={e.id === selected}
              onClick={() => setSelected(e.id)}
            >
              {e.label}
            </button>
          ))}
        </div>
      </div>

      <div className="entry-body" aria-live="polite">
        <div className="entry-source">
          <span>{event.label}</span>
        </div>
        <ul key={event.id} className="entry-outcomes">
          {event.outcomes.map((o, i) => (
            <li key={o} style={{ ['--i' as string]: i }}>
              {o}
            </li>
          ))}
        </ul>
      </div>
      <p className="entry-note">An illustration of how one entry reaches every office.</p>
    </div>
  );
}
