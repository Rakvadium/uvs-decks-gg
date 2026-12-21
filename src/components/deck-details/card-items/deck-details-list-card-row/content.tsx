"use client";

import { useCallback } from "react";
import { OwnedBadge } from "@/components/collection/owned-badge";
import { cn } from "@/lib/utils";
import { DeckCardRowControls } from "./controls";
import { DeckCardRowProvider, useDeckCardRowContext } from "./context";
import { DeckCardRowThumbnail } from "./thumbnail";
import type { DeckCardRowModel } from "./types";
import { useGameModule } from "@/games/game-context";

function DeckCardRowContent() {
  const { CardDetailsDialog } = useGameModule().ui;
  const {
    backCard,
    card,
    count,
    handleCardClick,
    handlePointerEnter,
    handlePointerMove,
    isDialogOpen,
    isDragging,
    isOwner,
    onHoverLeave,
    setIsDialogOpen,
    dragHandleProps,
  } = useDeckCardRowContext();

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        handleCardClick();
      }
    },
    [handleCardClick]
  );

  return (
    <>
      <div
        className={cn(
          "group relative flex min-h-9 max-md:min-h-11 cursor-pointer items-stretch overflow-hidden rounded-md border border-border/30 bg-card/30 transition-colors duration-150",
          "hover:border-primary/30 hover:bg-primary/6",
          isDragging && "opacity-60"
        )}
        style={{
          ...dragHandleProps.style,
          cursor: isDragging ? "grabbing" : "pointer",
        }}
        data-slot="deck-card-row"
        role="button"
        tabIndex={0}
        onMouseDown={dragHandleProps.onMouseDown}
        onTouchStart={dragHandleProps.onTouchStart}
        onDragStart={(event) => event.preventDefault()}
        onClick={handleCardClick}
        onKeyDown={handleKeyDown}
        onMouseEnter={(event) => {
          handlePointerEnter(event.currentTarget.getBoundingClientRect());
        }}
        onMouseMove={(event) => {
          handlePointerMove(event.currentTarget.getBoundingClientRect());
        }}
        onMouseLeave={onHoverLeave}
      >
        <DeckCardRowThumbnail />

        <div
          className={cn(
            "min-w-0 flex flex-1 items-center px-2.5 py-1.5",
            isOwner && "pr-28 max-md:pr-36"
          )}
        >
          <p className="truncate text-xs font-medium leading-tight">{card.name}</p>
          <OwnedBadge card={card} needed={count} className="ml-2 shrink-0" />
        </div>

        <span
          className={cn(
            "chrome-label-case flex items-center px-2 text-[10px] text-muted-foreground transition-opacity duration-150",
            isOwner && "group-hover:opacity-0 max-md:hidden"
          )}
        >
          x{count}
        </span>

        {isOwner ? <DeckCardRowControls /> : null}
      </div>

      <CardDetailsDialog
        card={card}
        backCard={backCard ?? undefined}
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
      />
    </>
  );
}

export function DeckCardRow({ model }: { model: DeckCardRowModel }) {
  return (
    <DeckCardRowProvider value={model}>
      <DeckCardRowContent />
    </DeckCardRowProvider>
  );
}
