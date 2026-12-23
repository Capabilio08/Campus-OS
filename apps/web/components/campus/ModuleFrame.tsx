import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { moduleByKey } from "@/lib/campus/modules";
import { tintStyle } from "./Cards";
import { ModuleViews } from "./ModuleViews";

interface FrameProps {
  moduleKey: string;
  activeKey: string;
  heading?: ReactNode;
  children: ReactNode;
}

export function ModuleFrame({ moduleKey, activeKey, heading, children }: FrameProps) {
  const mod = moduleByKey(moduleKey);
  if (!mod) return <>{children}</>;
  const views = mod.views.map(({ key, label, href }) => ({
    key, label, href: href ?? `/org/campus/${mod.key}?v=${key}`,
  }));
  return (
    <div className="campus-module" style={tintStyle(mod.key)}>
      {heading ?? (
        <nav aria-label="Module location" className="module-location">
          <Link href={`/org/campus/${mod.key}`}>{mod.label}</Link>
        </nav>
      )}
      {views.length > 1 && <ModuleViews label={mod.label} views={views} activeKey={activeKey} />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
