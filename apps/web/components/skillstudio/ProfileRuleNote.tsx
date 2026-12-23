import Link from "next/link";
import { Info } from "lucide-react";

/**
 * One plain sentence pair, so students do not confuse learning with proof.
 * SkillStudio teaches; only role Arena challenges move the profile.
 */
export function ProfileRuleNote({ where }: { where: "skillstudio" | "arena" }) {
  return (
    <aside aria-label="How your profile is updated" className="flex gap-3 rounded-2xl border border-[var(--m-rule)] bg-white p-4 text-[var(--m-ink)]">
      <Info size={18} aria-hidden className="mt-0.5 shrink-0 text-[var(--m-muted)]" />
      {where === "skillstudio" ? (
        <p className="text-[14.5px] leading-relaxed">
          <strong>SkillStudio is for learning only.</strong> Finishing lessons and module tests here does not change your profile. To show employers what you can do, solve the challenges for your role in the{" "}
          <Link href="/arena" className="font-bold underline">Arena</Link>. Only those update your profile.
        </p>
      ) : (
        <p className="text-[14.5px] leading-relaxed">
          <strong>Your profile is updated here.</strong> Only the challenges for your role in the Arena count as proof of your skills. Learning in{" "}
          <Link href="/skillstudio" className="font-bold underline">SkillStudio</Link> helps you get ready, but it does not change your profile by itself.
        </p>
      )}
    </aside>
  );
}
