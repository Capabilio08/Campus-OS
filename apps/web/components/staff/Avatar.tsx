import { initialsOf } from "@/lib/org/format";

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  return (
    <span className="o-logo-tile flex shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold" style={{ width: size, height: size }} aria-hidden="true">
      {initialsOf(name.replace(/\s*\(.*\)/, ""))}
    </span>
  );
}
