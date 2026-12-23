import type { ReactNode } from "react";

/** The one workstation layout: toolbar on top, explorer on the left, the work in the middle, what you hand in on the right, a status line below. */
export function WorkbenchFrame({ toolbar, explorerLabel, explorer, children, panelTitle, panel, status }: { toolbar: ReactNode; explorerLabel: string; explorer: ReactNode; children: ReactNode; panelTitle: string; panel: ReactNode; status: ReactNode }) {
  return (
    <div className="flex min-h-[560px] flex-1 flex-col overflow-hidden rounded-lg border border-[#cfcfcf]! bg-white text-[#212121]">
      <div role="toolbar" aria-label="Workstation actions" className="flex flex-wrap items-center gap-2 border-b border-[#cfcfcf]! bg-[#fafafa] px-2 py-1">{toolbar}</div>
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <nav aria-label={explorerLabel} className="shrink-0 overflow-y-auto border-b border-[#cfcfcf]! bg-[#f7f7f7] py-2 xl:w-[190px] xl:border-b-0 xl:border-r">
          <p className="px-3 pb-1 text-[11px] font-bold uppercase text-[#616161]">{explorerLabel}</p>
          {explorer}
        </nav>
        <div className="flex min-h-[360px] min-w-0 flex-1 flex-col overflow-auto">{children}</div>
        <section aria-label={panelTitle} className="shrink-0 overflow-y-auto border-t border-[#cfcfcf]! bg-[#fafafa] xl:w-[320px] xl:border-l xl:border-t-0">
          <h3 className="border-b border-[#cfcfcf]! px-3 py-2 text-[11px] font-bold uppercase text-[#616161]">{panelTitle}</h3>
          <div className="flex flex-col gap-3 p-3">{panel}</div>
        </section>
      </div>
      <footer className="border-t border-[#cfcfcf]! bg-[#fafafa] px-3 py-1 text-[11.5px] text-[#616161]">{status}</footer>
    </div>
  );
}

export const SIDE_ITEM = "flex w-full items-center gap-2 px-3 py-1.5 text-left font-lp-mono text-[12px]";
export const SUBMIT = "ml-auto inline-flex items-center gap-1.5 rounded-md bg-app-charcoal px-4 py-1.5 text-[12.5px] font-semibold text-white disabled:opacity-50";
