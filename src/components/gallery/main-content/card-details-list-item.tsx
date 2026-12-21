import { useMemo, useRef, useState } from "react";
import { Panel } from "@/components/ui/panel";
import Image from "next/image";
import { FileText, Hexagon, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCardNavigation } from "@/components/card/navigation-context";
import { OraclePrintingsCarousel } from "@/components/card/oracle-printings-carousel";
import { CardCollectionControl } from "@/components/collection/card-collection-control";
import { usePrefersReducedMotion } from "@/lib/reduced-motion";
import { useTcgDraggable } from "@/lib/dnd";
import { cn } from "@/lib/utils";
import type { CachedCard } from "@/lib/universus/card-store";
import { CardDeckControlsStandard } from "./card-deck-controls";
import { useGalleryCardMap } from "./card-map-context";
import { useGameModule } from "@/games/game-context";

interface CardDetailsListItemProps {
  card: CachedCard;
  onOpenCardDetails?: (card: CachedCard) => void;
  imagePriority?: boolean;
}

export function CardDetailsListItem({ card, onOpenCardDetails, imagePriority = false }: CardDetailsListItemProps) {
  const { CardDetailsContent, CardDetailsDialog } = useGameModule().ui;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  // Another printing of this card picked in the carousel; deck controls and drag use it.
  const [picked, setPicked] = useState<{ baseId: string; card: CachedCard } | null>(null);
  const printing = picked?.baseId === card._id ? picked.card : null;
  const prefersReducedMotion = usePrefersReducedMotion();
  const { getBackCard } = useGalleryCardMap();
  const nav = useCardNavigation();
  const backCard = getBackCard(card);
  const hasBack = Boolean(backCard) && !printing;
  const displayCard = useMemo(
    () => printing ?? (isFlipped && backCard ? backCard : card),
    [printing, isFlipped, backCard, card]
  );
  const dragPreviewImageRef = useRef<HTMLImageElement | null>(null);
  const { isDragging, dragHandleProps } = useTcgDraggable({
    card: printing ?? card,
    sourceId: "gallery-details",
    previewImageRef: dragPreviewImageRef,
  });

  return (
    <>
      <Panel className={cn("p-4 transition-opacity md:p-6", isDragging && "opacity-70")}>
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <div className="space-y-4">
            <div className="relative mx-auto w-full max-w-[260px] lg:mx-0">
              <div
                className={cn(
                  "relative aspect-[2.5/3.5] w-full overflow-hidden rounded-xl border border-surface bg-muted-soft",
                  "shadow-[var(--chrome-card-image-glow-rest)]"
                )}
                style={{
                  ...dragHandleProps.style,
                  cursor: isDragging ? "grabbing" : dragHandleProps.style.cursor,
                }}
                onMouseDown={dragHandleProps.onMouseDown}
                onTouchStart={dragHandleProps.onTouchStart}
                onDragStart={(event) => event.preventDefault()}
              >
                {displayCard.imageUrl ? (
                  <Image
                    ref={dragPreviewImageRef}
                    src={displayCard.imageUrl}
                    alt={displayCard.name}
                    fill
                    sizes="(max-width: 1024px) min(90vw, 320px), 320px"
                    quality={95}
                    className="object-cover"
                    priority={imagePriority}
                    loading={imagePriority ? undefined : "lazy"}
                    draggable={false}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center border border-border/50 bg-muted/50">
                    <div className="text-center">
                      <Hexagon className="mx-auto mb-2 h-10 w-10 text-primary/30" />
                      <span className="chrome-label-case text-xs text-muted-foreground">No Image</span>
                    </div>
                  </div>
                )}
              </div>
              {!prefersReducedMotion ? (
                <div className="absolute -inset-3 -z-10 rounded-xl bg-gradient-to-r from-primary/10 via-secondary/10 to-primary/10 blur-2xl" />
              ) : null}
            </div>

            <OraclePrintingsCarousel
              oracleId={card.oracleId}
              selectedCardId={displayCard._id}
              onSelectPrinting={(next) => setPicked(next._id === card._id ? null : { baseId: card._id, card: next })}
              className="mx-auto max-w-[260px] lg:mx-0"
            />
            <CardCollectionControl card={displayCard} className="mx-auto max-w-[260px] lg:mx-0" />

            <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
              {hasBack ? (
                <Button variant="outline" size="sm" onClick={() => setIsFlipped((value) => !value)} className="gap-2">
                  <RotateCcw
                    className={cn(
                      "h-4 w-4",
                      !prefersReducedMotion && "transition-transform duration-150",
                      isFlipped && "rotate-180"
                    )}
                  />
                  <span className="chrome-label-case text-xs">{isFlipped ? "Front" : "Back"}</span>
                </Button>
              ) : null}

              <CardDeckControlsStandard card={printing ?? card} />

              <Button
                variant="outline"
                size="sm"
                onClick={() => (onOpenCardDetails ? onOpenCardDetails(card) : setIsDialogOpen(true))}
                className="gap-2"
              >
                <FileText className="h-4 w-4" />
                <span className="chrome-label-case text-xs">Open Dialog</span>
              </Button>
            </div>
          </div>

          <CardDetailsContent card={displayCard} className="overflow-visible p-0" />
        </div>
      </Panel>

      {onOpenCardDetails ? null : (
        <CardDetailsDialog
          card={card}
          backCard={backCard}
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          cards={nav?.cards}
          getBackCard={nav?.getBackCard}
        />
      )}
    </>
  );
}
