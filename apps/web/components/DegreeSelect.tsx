'use client';
import { useRouter } from 'next/navigation';

interface Option { id: string; name: string; students: number }

/** Dropdown that reloads the overview with ?degree=<id>. Empty value means all degrees. */
export function DegreeSelect({ options, value }: { options: Option[]; value: string }) {
  const router = useRouter();
  return (
    <label className="degree-select">Programme level
      <select value={value} onChange={(e) => router.push(e.target.value ? `/app/students?degree=${e.target.value}` : '/app/students')}>
        <option value="">All programmes</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.students.toLocaleString('en-IN')})</option>)}
      </select>
    </label>
  );
}
