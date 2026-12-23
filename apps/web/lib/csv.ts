/** Minimal CSV reader: quoted fields, doubled quotes, CRLF. Returns rows of trimmed strings, blank lines dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some((c) => c !== '')) rows.push(row); row = []; };
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') endCell();
    else if (ch === '\n') endRow();
    else if (ch !== '\r') cell += ch;
  }
  endRow();
  return rows;
}

export const CURRICULUM_HEADERS = ['branch', 'semester', 'code', 'title', 'credits', 'type', 'lecture', 'tutorial', 'practical', 'elective'] as const;
export const CURRICULUM_TEMPLATE = `${CURRICULUM_HEADERS.join(',')}\nBCSE,1,MA101,Engineering Mathematics I,4,core,3,1,0,no\nBCSE,1,CS102,Programming Laboratory,1.5,lab,0,0,3,no\nBECE,1,MA101,,,,,,,\nBECE,2,EC201,Circuits and Networks,3,core,3,0,0,no\nBCSE,5,CS5E1,Open Elective I,3,elective,3,0,0,yes\n`;

export interface CurriculumRow { branch?: string; semester: number; code: string; title?: string; credits?: number; courseType?: string; lectureHours?: number; tutorialHours?: number; practicalHours?: number; isElective?: boolean }

/** Turns a curriculum CSV into API rows, or says which line is wrong. Only semester and code are required, plus branch when one file covers several branches. */
export function curriculumRows(text: string): { rows: CurriculumRow[] } | { error: string } {
  const [head, ...body] = parseCsv(text);
  if (!head) return { error: 'The file is empty.' };
  const col = Object.fromEntries(head.map((h, i) => [h.toLowerCase(), i]));
  if (col.semester === undefined || col.code === undefined) return { error: 'The first row must name the columns, and include at least "semester" and "code". Download the template to see the layout.' };
  const rows: CurriculumRow[] = [];
  for (const [i, r] of body.entries()) {
    const get = (k: string) => (col[k] === undefined ? '' : r[col[k]!] ?? '');
    const num = (k: string) => (get(k) === '' ? undefined : Number(get(k)));
    const sem = Number(get('semester'));
    if (!Number.isInteger(sem)) return { error: `Line ${i + 2}: semester must be a whole number.` };
    const bad = ['credits', 'lecture', 'tutorial', 'practical'].find((k) => num(k) !== undefined && Number.isNaN(num(k)));
    if (bad) return { error: `Line ${i + 2}: ${bad} must be a number.` };
    rows.push({ branch: get('branch') || undefined, semester: sem, code: get('code'), title: get('title') || undefined, credits: num('credits'), courseType: get('type').toLowerCase() || undefined,
      lectureHours: num('lecture'), tutorialHours: num('tutorial'), practicalHours: num('practical'),
      isElective: get('elective') ? /^(y|yes|true|1)$/i.test(get('elective')) : undefined });
  }
  return { rows };
}
