"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

interface ViewLink { key: string; label: string; href: string }

export function ModuleViews({ views, label, activeKey }: {
  views: ViewLink[]; label: string; activeKey: string;
}) {
  const router = useRouter();
  return (
    <nav aria-label={`${label} views`} className="module-views">
      <label>
        <span>View</span>
        <select value={activeKey} onChange={(event) => {
          const view = views.find((item) => item.key === event.target.value);
          if (view) router.push(view.href);
        }}>
          {views.map((view) => <option key={view.key} value={view.key}>{view.label}</option>)}
        </select>
      </label>
      <div>
        {views.map((view) => (
          <Link key={view.key} href={view.href} aria-current={view.key === activeKey ? "page" : undefined}>
            {view.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
