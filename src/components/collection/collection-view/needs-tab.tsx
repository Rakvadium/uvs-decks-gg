"use client";

import { CheckCircle2, ClipboardCopy, Layers } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { Panel } from "@/components/ui/panel";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatShoppingList } from "@/lib/collection/needs";
import { CardArt } from "./card-art";
import { useCollectionViewContext } from "./context";

const THUMB_SIZES = "48px";

function NeedRow({
  cardId,
  have,
  need,
  note,
}: {
  cardId: string;
  have: number;
  need: number;
  note?: string;
}) {
  const { getCardById } = useCollectionViewContext();
  const card = getCardById(cardId);
  const missing = Math.max(0, need - have);

  return (
    <li className="flex items-center gap-3 py-1.5">
      <div className="w-10 shrink-0">{card ? <CardArt card={card} sizes={THUMB_SIZES} className="rounded-md" /> : null}</div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{card?.name ?? "Loading card…"}</p>
        {note ? <p className="truncate text-xs text-muted-foreground">{note}</p> : null}
      </div>
      <span className="text-xs text-muted-foreground tabular-nums">
        {have} / {need}
      </span>
      <Badge size="sm" tone={missing > 0 ? "destructive" : "success"} className="tabular-nums">
        {missing > 0 ? `Need ${missing}` : "Done"}
      </Badge>
    </li>
  );
}

export function CollectionNeedsTab() {
  const { deckNeeds, shoppingList, needsMode, setNeedsMode, getCardById } = useCollectionViewContext();

  if (deckNeeds === undefined) return <LoadingState label="Checking your decks…" />;

  if (deckNeeds.length === 0) {
    return (
      <EmptyState
        variant="page"
        icon={Layers}
        title="No decks to check yet"
        description="Build a deck and the cards you still need to collect will show up here."
      />
    );
  }

  const copyList = async () => {
    const lines = shoppingList.map((entry) => ({
      name: getCardById(entry.cardId)?.name ?? "Unknown card",
      missing: entry.missing,
    }));
    await navigator.clipboard.writeText(formatShoppingList(lines));
    toast.success("Shopping list copied");
  };

  const totalMissing = shoppingList.reduce((sum, entry) => sum + entry.missing, 0);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Panel className="p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">Shopping list</h2>
            <p className="text-xs text-muted-foreground">
              {shoppingList.length === 0
                ? "You own everything your decks need."
                : `${totalMissing} cards across ${shoppingList.length} entries`}
            </p>
          </div>
          <Button size="xs" variant="outline" onClick={copyList} disabled={shoppingList.length === 0}>
            <ClipboardCopy /> Copy
          </Button>
        </div>
        <SegmentedControl
          size="sm"
          stretch
          aria-label="How decks share copies"
          value={needsMode}
          onValueChange={(value) => setNeedsMode(value as typeof needsMode)}
          items={[
            { value: "sequential", label: "One deck at a time" },
            { value: "simultaneous", label: "All decks built" },
          ]}
        />
        {shoppingList.length === 0 ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-success">
            <CheckCircle2 className="size-4" /> Nothing left to find.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-hairline">
            {shoppingList.map((entry) => (
              <NeedRow
                key={entry.key}
                cardId={entry.cardId}
                have={entry.owned}
                need={entry.required}
                note={entry.deckNames.join(", ")}
              />
            ))}
          </ul>
        )}
      </Panel>

      <div className="space-y-3">
        {deckNeeds.map((deck) => {
          const missingEntries = deck.entries.filter((entry) => entry.owned < entry.required);
          const required = deck.entries.reduce((sum, entry) => sum + entry.required, 0);
          const covered = deck.entries.reduce((sum, entry) => sum + Math.min(entry.owned, entry.required), 0);
          const percent = required === 0 ? 100 : Math.round((covered / required) * 100);
          return (
            <Panel key={deck.deckId} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="min-w-0 truncate text-sm font-semibold">{deck.deckName}</h3>
                <Badge size="sm" tone={missingEntries.length === 0 ? "success" : "outline"}>
                  {percent}% owned
                </Badge>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-primary-wash" role="presentation">
                <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
              {missingEntries.length > 0 ? (
                <ul className="mt-2 divide-y divide-hairline">
                  {missingEntries.map((entry) => (
                    <NeedRow key={entry.cardId} cardId={entry.cardId} have={entry.owned} need={entry.required} />
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-muted-foreground">You own every card in this deck.</p>
              )}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}
