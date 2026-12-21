"use client";

import { Panel } from "@/components/ui/panel";
import { formatCents } from "@/lib/collection/price";
import { useCollectionViewContext } from "./context";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Panel className="flex flex-col gap-0.5 px-3 py-2.5">
      <span className="chrome-label-case text-[11px] text-muted-foreground">{label}</span>
      <span className="text-xl font-bold tabular-nums">{value}</span>
      {hint ? <span className="text-[11px] text-muted-foreground">{hint}</span> : null}
    </Panel>
  );
}

export function CollectionViewStats() {
  const { stats } = useCollectionViewContext();
  const unpriced = stats.totalCopies - stats.pricedCopies;

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label="Total cards" value={stats.totalCopies.toLocaleString()} />
      <Stat label="Unique printings" value={stats.uniquePrintings.toLocaleString()} />
      <Stat
        label="Est. value"
        value={stats.hasPrices ? formatCents(stats.valueCents) : "No prices yet"}
        hint={stats.hasPrices && unpriced > 0 ? `${unpriced.toLocaleString()} cards unpriced` : undefined}
      />
      <Stat
        label="In trade binder"
        value={stats.binderCopies.toLocaleString()}
        hint={stats.hasPrices && stats.binderCopies > 0 ? formatCents(stats.binderValueCents) : undefined}
      />
    </div>
  );
}
