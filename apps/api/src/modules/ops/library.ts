import { z } from 'zod';
import type { Tx } from '../../platform/tenant-tx';
import { AcademicsError } from '../academics/errors';
import { PAGE_SIZE, notFound, pageOf, studentByAdmission, uuid, type Paged } from './common';

export const LOAN_DAYS = 14;
export const FINE_PER_DAY = 2;

export interface LibraryDashboard {
  titles: number; copies: number; out: number; overdue: number; fineOutstanding: number;
  byCategory: { category: string; titles: number }[];
  overdueList: IssueRow[];
}

export async function libraryDashboard(tx: Tx): Promise<LibraryDashboard> {
  const [b, i, cat] = await Promise.all([
    tx.query<{ titles: number; copies: number }>(`select count(*)::int as titles, coalesce(sum(copies), 0)::int as copies from library.books`),
    tx.query<{ out: number; overdue: number; fine: number }>(
      `select count(*) filter (where returned_on is null)::int as out, count(*) filter (where returned_on is null and due_on < current_date)::int as overdue,
              coalesce(sum(fine), 0)::float8 as fine from library.issues`),
    tx.query<LibraryDashboard['byCategory'][number]>(`select category, count(*)::int as titles from library.books group by category order by titles desc`),
  ]);
  return { ...b.rows[0]!, out: i.rows[0]!.out, overdue: i.rows[0]!.overdue, fineOutstanding: i.rows[0]!.fine, byCategory: cat.rows, overdueList: (await listIssues(tx, { view: 'overdue', page: 1 })).rows.slice(0, 6) };
}

export interface BookRow { id: string; isbn: string; title: string; author: string; category: string; copies: number; available: number; shelf: string | null }

export async function listBooks(tx: Tx, f: { q?: string; category?: string; page?: number } = {}): Promise<Paged<BookRow>> {
  const where: string[] = []; const params: unknown[] = [];
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(b.title ilike $${params.length} or b.author ilike $${params.length} or b.isbn ilike $${params.length})`); }
  if (f.category) { params.push(f.category); where.push(`b.category = $${params.length}`); }
  const page = pageOf(f.page); const w = where.length ? `where ${where.join(' and ')}` : '';
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n from library.books b ${w}`, params)).rows[0]!.n;
  const rows = (await tx.query<BookRow>(
    `select b.id, b.isbn, b.title, b.author, b.category, b.copies, b.shelf,
            b.copies - (select count(*)::int from library.issues i where i.book_id = b.id and i.returned_on is null) as available
       from library.books b ${w} order by b.title limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export interface IssueRow { id: string; title: string; full_name: string; admission_no: string; issued_on: string; due_on: string; returned_on: string | null; fine: number; days_late: number }

export async function listIssues(tx: Tx, f: { view?: string; q?: string; page?: number } = {}): Promise<Paged<IssueRow>> {
  const where: string[] = []; const params: unknown[] = [];
  if (f.view === 'overdue') where.push('i.returned_on is null and i.due_on < current_date');
  else if (f.view === 'returned') where.push('i.returned_on is not null');
  else where.push('i.returned_on is null');
  if (f.q) { params.push(`%${f.q.trim()}%`); where.push(`(s.full_name ilike $${params.length} or s.admission_no ilike $${params.length} or b.title ilike $${params.length})`); }
  const page = pageOf(f.page);
  const from = `from library.issues i join library.books b on b.id = i.book_id join sis.students s on s.id = i.student_id where ${where.join(' and ')}`;
  const total = (await tx.query<{ n: number }>(`select count(*)::int as n ${from}`, params)).rows[0]!.n;
  const rows = (await tx.query<IssueRow>(
    `select i.id, b.title, s.full_name, s.admission_no, i.issued_on::text, i.due_on::text, i.returned_on::text, i.fine::float8,
            greatest(coalesce(i.returned_on, current_date) - i.due_on, 0)::int as days_late
       ${from} order by i.due_on, i.issued_on limit ${PAGE_SIZE} offset ${(page - 1) * PAGE_SIZE}`, params)).rows;
  return { rows, total, page, pageSize: PAGE_SIZE };
}

export const issueSchema = z.object({ bookId: uuid, admissionNo: z.string().trim().min(3).max(30) });

/** Lends a copy for 14 days. Refuses when every copy is out. */
export async function issueBook(tx: Tx, collegeId: string, raw: unknown): Promise<{ dueOn: string }> {
  const p = issueSchema.parse(raw);
  const student = await studentByAdmission(tx, p.admissionNo);
  const book = (await tx.query<{ copies: number; out: number; title: string }>(
    `select b.copies, b.title, (select count(*)::int from library.issues i where i.book_id = b.id and i.returned_on is null) as out from library.books b where b.id = $1 for update`, [p.bookId])).rows[0] ?? notFound('Book');
  if (book.out >= book.copies) throw new AcademicsError(`Every copy of "${book.title}" is out`, 'conflict');
  const held = (await tx.query<{ n: number }>(`select count(*)::int as n from library.issues where student_id = $1 and returned_on is null`, [student.id])).rows[0]!.n;
  if (held >= 4) throw new AcademicsError(`${student.full_name} already holds 4 books`, 'conflict');
  const r = await tx.query<{ due_on: string }>(
    `insert into library.issues(college_id, book_id, student_id, due_on) values ($1,$2,$3, current_date + $4::int) returning due_on::text`, [collegeId, p.bookId, student.id, LOAN_DAYS]);
  return { dueOn: r.rows[0]!.due_on };
}

/** Takes a book back and charges the late fine. */
export async function returnBook(tx: Tx, issueId: string): Promise<{ fine: number }> {
  const r = await tx.query<{ fine: number }>(
    `update library.issues set returned_on = current_date, fine = greatest(current_date - due_on, 0) * $2 where id = $1 and returned_on is null returning fine::float8`, [issueId, FINE_PER_DAY]);
  if (!r.rows[0]) throw new AcademicsError('That loan is already returned or does not exist', 'not_found');
  return { fine: r.rows[0].fine };
}

export const bookSchema = z.object({
  isbn: z.string().trim().min(5).max(20), title: z.string().trim().min(2).max(200), author: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60).default('General'), copies: z.number().int().min(1).max(500), shelf: z.string().trim().max(30).optional(),
});
export async function addBook(tx: Tx, collegeId: string, raw: unknown): Promise<string> {
  const b = bookSchema.parse(raw);
  try {
    return (await tx.query<{ id: string }>(`insert into library.books(college_id, isbn, title, author, category, copies, shelf) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [collegeId, b.isbn, b.title, b.author, b.category, b.copies, b.shelf || null])).rows[0]!.id;
  } catch (e) {
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`A book with ISBN ${b.isbn} is already in the catalogue`, 'conflict');
    throw e;
  }
}

// ---------------------------------------------------------------- correcting and removing books
/** Corrects a book. Copies cannot go below the number currently lent out. */
export async function editBook(tx: Tx, id: string, raw: unknown): Promise<void> {
  const b = bookSchema.partial().parse(raw);
  const cur = (await tx.query<{ isbn: string; copies: number }>('select isbn, copies from library.books where id = $1', [uuid.parse(id)])).rows[0] ?? notFound('Book');
  if (b.copies !== undefined) {
    const out = (await tx.query<{ n: number }>('select count(*)::int as n from library.issues where book_id = $1 and returned_on is null', [id])).rows[0]!.n;
    if (b.copies < out) throw new AcademicsError(`${out} ${out === 1 ? 'copy is' : 'copies are'} lent out, so there must be at least ${out}`, 'conflict');
  }
  try {
    await tx.query(
      `update library.books set isbn = coalesce($2, isbn), title = coalesce($3, title), author = coalesce($4, author), category = coalesce($5, category),
              copies = coalesce($6, copies), shelf = case when $7::boolean then $8 else shelf end where id = $1`,
      [id, b.isbn ?? null, b.title ?? null, b.author ?? null, b.category ?? null, b.copies ?? null, b.shelf !== undefined, b.shelf || null]);
  } catch (e) {
    if (e instanceof Error && /duplicate key|unique constraint/i.test(e.message)) throw new AcademicsError(`A book with ISBN ${b.isbn ?? cur.isbn} is already in the catalogue`, 'conflict');
    throw e;
  }
}

/** Removes a book that has never been lent. One with a lending history stays, because the history refers to it. */
export async function deleteBook(tx: Tx, id: string): Promise<void> {
  if (!(await tx.query('select 1 from library.books where id = $1', [uuid.parse(id)])).rows[0]) notFound('Book');
  if ((await tx.query('select 1 from library.issues where book_id = $1', [id])).rows[0]) throw new AcademicsError('This book has a lending history, so it cannot be removed. Set its copies to match what the library holds instead', 'conflict');
  await tx.query('delete from library.books where id = $1', [id]);
}
