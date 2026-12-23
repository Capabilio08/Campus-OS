import { STATUS_TEXT } from '../lib/admissions';

export function StatusChip({ status }: { status: string }) {
  return <em className={`chip status-${status}`}>{STATUS_TEXT[status] ?? status}</em>;
}
