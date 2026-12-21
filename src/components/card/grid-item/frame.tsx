"use client";

import { type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { OwnedBadge } from "@/components/collection/owned-badge";
import { CardDeckActions } from "./deck-actions";
import { CardFlipControl } from "./flip-control";
import { useCardGridItemContext } from "./context";

export function CardGridItemFrame({ children }: { children: ReactNode }) {
  const {
    card,
    deckCount,
    dragHandleProps,
    handleCardClick,
    handleKeyDown,
    isDragging,
    isHovered,
    prefersReducedMotion,
    setIsHovered,
  } = useCardGridItemContext();

  return (
    <div
      className={cn(
        "group relative aspect-[2.5/3.5] cursor-pointer [contain:layout_paint]",
        prefersReducedMotion ? "transition-none" : "transition-opacity duration-150",
        isDragging
          ? "z-20 opacity-60"
          : isHovered && !prefersReducedMotion && "z-10"
      )}
      style={{
        ...dragHandleProps.style,
        cursor: isDragging ? "grabbing" : dragHandleProps.style.cursor,
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
      onDragStart={(event) => event.preventDefault()}
      onClick={handleCardClick}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      onMouseDown={dragHandleProps.onMouseDown}
      onTouchStart={dragHandleProps.onTouchStart}
    >
      <div
        className={cn(
          "pointer-events-none absolute -inset-px z-0 rounded-xl transition-opacity duration-150",
          isDragging ? "opacity-0" : isHovered ? "opacity-70" : "opacity-25"
        )}
        style={{
          background: "var(--chrome-card-frame-halo)",
          opacity: isDragging
            ? 0
            : isHovered
              ? "var(--chrome-card-frame-halo-hover-opacity, 0.7)"
              : undefined,
          boxShadow: isDragging
            ? "none"
            : isHovered
              ? "var(--chrome-card-frame-glow-hover)"
              : "var(--chrome-card-frame-glow-rest)",
        }}
      />

      {children}
      <OwnedBadge card={card} needed={deckCount} className="pointer-events-none absolute left-1.5 top-1.5 z-sticky" />
      <CardFlipControl />
      <CardDeckActions />
    </div>
  );
}
