"use client";

import Image from "next/image";
import { useState } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { Hexagon, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogClose } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { GalleryGuestDeckAuthPrompt } from "@/components/gallery/gallery-guest-deck-auth-prompt";
import { canAddCardToDeck, useDeckEditor } from "@/lib/deck";
import { useDeckDetailsOptional } from "@/providers/DeckDetailsProvider";
import { usePrefersReducedMotion } from "@/lib/reduced-motion";
import { api } from "../../../../../../convex/_generated/api";
import {
  CardDetailsContentProvider,
} from "../content-context";
import { CardDetailsAdminJsonControls } from "../card-details-admin-json-controls";
import { CardVariantSaveDialog, CardVariantSaveTrigger } from "../card-variant-save-dialog";
import { OraclePrintingsCarousel } from "@/components/card/oracle-printings-carousel";
import { CardCollectionControl } from "@/components/collection/card-collection-control";
import { DeckSectionControls } from "../deck-section-controls";
import {
  CardDetailsReadoutPanel,
  CardDetailsReadoutSurface,
} from "../readout-panel";
import type { CardDetailsVariantProps } from "./types";

function CardDetailsPrintingsBlock({
  className,
  card,
  isAdmin,
  onSelectPrinting,
  onOpenVariant,
}: {
  className?: string;
  card: CardDetailsVariantProps["card"];
  isAdmin: boolean;
  onSelectPrinting?: CardDetailsVariantProps["onSelectPrinting"];
  onOpenVariant: () => void;
}) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full max-w-[340px] flex-col items-stretch gap-2 px-1",
        className
      )}
    >
      <OraclePrintingsCarousel
        oracleId={card.oracleId}
        selectedCardId={card._id}
        onSelectPrinting={(c) => onSelectPrinting?.(c)}
        className="max-w-none"
      />
      <CardCollectionControl card={card} />
      {isAdmin ? (
        <div className="flex justify-center">
          <CardVariantSaveTrigger
            disabled={!card.oracleId?.trim()}
            onClick={onOpenVariant}
          />
        </div>
      ) : null}
    </div>
  );
}

export function CardDetailsV2({
  card,
  backCard,
  displayCard,
  hasBack,
  isFlipped,
  onToggleFlip,
  mobileNavigationPrevious,
  mobileNavigationNext,
  onAdminCardSaved,
  onSelectPrinting,
  onVariantCreated,
}: CardDetailsVariantProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const { isAuthenticated, isLoading: isAuthLoading } = useConvexAuth();
  const currentUser = useQuery(api.user.currentUser, isAuthenticated ? {} : "skip");
  const isAdmin = currentUser?.role === "Admin";
  const [variantOpen, setVariantOpen] = useState(false);
  const hasBackFace = Boolean(backCard);
  const transitionClass = prefersReducedMotion ? "duration-0" : "duration-300 ease-out";
  const heroSizes = "(max-width: 768px) min(92vw, 340px), 340px";
  const { hasDeck } = useDeckEditor();
  const deckDetails = useDeckDetailsOptional();
  const canEditViewedDeck = deckDetails?.isOwner ?? true;
  const showDeckControlsBar = canEditViewedDeck && hasDeck && canAddCardToDeck(card);
  const showGuestDeckAuth = canEditViewedDeck && !isAuthLoading && !isAuthenticated;
  const needsBottomChrome = showDeckControlsBar || showGuestDeckAuth || Boolean(isAdmin);

  return (
    <CardDetailsContentProvider card={displayCard}>
      <div className="flex w-full max-md:h-full max-md:min-h-0 max-md:overflow-y-auto max-md:overscroll-contain max-md:!pointer-events-auto flex-col gap-4 p-3 md:h-[min(85vh,calc(100dvh-2rem))] md:max-h-[min(85vh,calc(100dvh-2rem))] md:min-h-0 md:flex-1 md:flex-row md:items-stretch md:gap-5 md:overflow-hidden md:pb-3 md:pl-3 md:!pointer-events-auto md:pt-12">
        <div
          className={cn(
            "flex w-full shrink-0 flex-col items-center justify-center max-md:pointer-events-none md:h-full md:min-h-0",
            "lg:sticky lg:top-0 lg:w-[400px] lg:max-w-[400px] lg:self-start"
          )}
        >
          <div className="w-full">
            <div className="flex w-full items-center justify-center gap-3 max-md:pointer-events-none">
              <div
                className={cn(
                  "shrink-0 justify-center md:hidden max-md:pointer-events-auto",
                  mobileNavigationPrevious ? "flex w-10" : "hidden"
                )}
              >
                {mobileNavigationPrevious}
              </div>
              <div className="w-full max-w-[260px] md:max-w-[340px]">
                <div className="relative aspect-[2.5/3.5] w-full" style={{ perspective: 1000 }}>
                  {!hasBackFace ? (
                    <div
                      className="absolute inset-0 overflow-hidden rounded-(--radius-2xl)"
                      style={{ boxShadow: "var(--chrome-card-image-glow-rest)" }}
                    >
                      {displayCard.imageUrl ? (
                        <Image
                          src={displayCard.imageUrl}
                          alt={displayCard.name}
                          fill
                          sizes={heroSizes}
                          className="object-cover"
                          priority
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center border border-border/50 bg-muted/50">
                          <Hexagon className="h-12 w-12 text-primary/30" />
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div
                        className={cn(
                          "absolute inset-0 overflow-hidden rounded-(--radius-2xl) transition-opacity",
                          transitionClass,
                          isFlipped ? "pointer-events-none opacity-0" : "opacity-100"
                        )}
                        style={{ boxShadow: "var(--chrome-card-image-glow-rest)" }}
                      >
                        {card.imageUrl ? (
                          <Image
                            src={card.imageUrl}
                            alt={card.name}
                            fill
                            sizes={heroSizes}
                            className="object-cover"
                            priority={!isFlipped}
                            loading={!isFlipped ? undefined : "lazy"}
                            fetchPriority={isFlipped ? "low" : undefined}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center border border-border/50 bg-muted/50">
                            <Hexagon className="h-12 w-12 text-primary/30" />
                          </div>
                        )}
                      </div>
                      <div
                        className={cn(
                          "absolute inset-0 overflow-hidden rounded-(--radius-2xl) transition-opacity",
                          transitionClass,
                          !isFlipped ? "pointer-events-none opacity-0" : "opacity-100"
                        )}
                        style={{ boxShadow: "var(--chrome-card-image-glow-rest)" }}
                      >
                        {backCard!.imageUrl ? (
                          <Image
                            src={backCard!.imageUrl}
                            alt={backCard!.name}
                            fill
                            sizes={heroSizes}
                            className="object-cover"
                            priority={isFlipped}
                            loading={isFlipped ? undefined : "lazy"}
                            fetchPriority={!isFlipped ? "low" : undefined}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center border border-border/50 bg-muted/50">
                            <Hexagon className="h-12 w-12 text-primary/30" />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                  {hasBack && (
                    <button
                      type="button"
                      onClick={onToggleFlip}
                      className="absolute bottom-0 right-0 z-10 flex items-center gap-2 rounded-tab-tl border border-primary/25 bg-card/95 px-3 py-2 text-muted-foreground shadow-none backdrop-blur-sm transition-colors hover:border-primary/40 hover:text-primary max-md:pointer-events-auto md:bottom-auto md:left-0 md:right-auto md:top-0 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      <RotateCcw
                        className={cn(
                          "h-3.5 w-3.5",
                          !prefersReducedMotion &&
                            "transition-transform duration-150",
                          isFlipped && "rotate-180"
                        )}
                      />
                      <span className="chrome-label-case text-[10px]">
                        {isFlipped ? "Front" : "Back"}
                      </span>
                    </button>
                  )}
                </div>
              </div>
              <div
                className={cn(
                  "shrink-0 justify-center md:hidden max-md:pointer-events-auto",
                  mobileNavigationNext ? "flex w-10" : "hidden"
                )}
              >
                {mobileNavigationNext}
              </div>
            </div>
            <CardDetailsPrintingsBlock
              className="mt-3 max-md:pointer-events-auto"
              card={card}
              isAdmin={Boolean(isAdmin)}
              onSelectPrinting={onSelectPrinting}
              onOpenVariant={() => setVariantOpen(true)}
            />
          </div>
        </div>

        <div className="relative flex min-w-0 max-md:flex-none flex-col max-md:!pointer-events-auto md:min-h-0 md:flex-1">
          <div className="relative flex min-w-0 flex-col overflow-hidden max-md:overflow-visible rounded-xl border border-primary/25 bg-card/95 backdrop-blur-md md:h-full md:max-h-full md:min-h-0 md:flex-1">
            <DialogClose asChild>
              <Button
                shape="tab-tr"
                type="button"
                variant="outline"
                size="icon"
                className="pointer-events-auto absolute top-0 right-0 z-30 hidden !border-primary/25 bg-card/95 shadow-none backdrop-blur-sm hover:!border-primary/40 hover:shadow-none md:inline-flex"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </Button>
            </DialogClose>
            <CardDetailsReadoutSurface
              className="min-h-0 min-w-0 flex-1 max-md:overflow-visible"
              scrollableClassName={cn(
                needsBottomChrome ? "pb-16" : undefined,
                "max-md:flex-none max-md:max-h-none max-md:overflow-y-visible max-md:overscroll-auto"
              )}
            >
              <CardDetailsReadoutPanel />
              {showGuestDeckAuth ? (
                <div className="px-4 pb-4 pt-1 md:px-5">
                  <GalleryGuestDeckAuthPrompt compact />
                </div>
              ) : null}
            </CardDetailsReadoutSurface>
            {showGuestDeckAuth ? null : (
              <DeckSectionControls
                key={card._id}
                card={card}
                layout="detailsBar"
              />
            )}
            <CardDetailsAdminJsonControls
              card={displayCard}
              enabled={Boolean(isAdmin)}
              onSaved={onAdminCardSaved}
            />
          </div>
        </div>

        {isAdmin && card.oracleId?.trim() ? (
          <CardVariantSaveDialog
            templateCard={card}
            open={variantOpen}
            onOpenChange={setVariantOpen}
            onCreated={(c) => onVariantCreated?.(c)}
          />
        ) : null}
      </div>
    </CardDetailsContentProvider>
  );
}
