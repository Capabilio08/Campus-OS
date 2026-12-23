import Link from 'next/link';
import { Avatar } from './Avatar';
import { statusClass, statusLabel, type FacultyCard } from '../lib/faculty';

/** One faculty member as a card: photo, name, designation and whether they are in today. */
export function FacultyCardLink({ f }: { f: FacultyCard }) {
  return (
    <Link href={`/app/hr/faculty/${f.id}`} className="fcard">
      <Avatar name={f.full_name} photoDocumentId={f.photo_document_id} size={76} />
      <strong>{f.full_name}</strong>
      <span className="fcard-role">{f.designation}</span>
      <span className="fcard-id">{f.employee_no}</span>
      <em className={statusClass(f.today)}>{statusLabel(f.today)}</em>
    </Link>
  );
}
