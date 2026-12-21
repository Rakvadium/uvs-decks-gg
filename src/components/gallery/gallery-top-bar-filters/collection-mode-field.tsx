"use client";

import { Library } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useCollectionOptional } from "@/providers/CollectionProvider";
import { useGalleryFiltersOptional } from "@/providers/GalleryFiltersProvider";

/** Switches the gallery between the whole catalog and only the cards the viewer owns (any printing). */
export function GalleryCollectionModeField() {
  const collection = useCollectionOptional();
  const gallery = useGalleryFiltersOptional();
  if (!collection?.enabled || !gallery) return null;

  const ownedOnly = gallery.state.filters.ownedOnly === true;

  return (
    <div className="space-y-2">
      <span className="chrome-label-case flex items-center gap-1.5 text-xs text-muted-foreground">
        <Library className="size-3.5" /> Show
      </span>
      <SegmentedControl
        size="sm"
        stretch
        aria-label="Which cards to show"
        value={ownedOnly ? "owned" : "all"}
        onValueChange={(value) => gallery.actions.updateFilter("ownedOnly", value === "owned" ? true : undefined)}
        items={[
          { value: "all", label: "All cards" },
          { value: "owned", label: "My collection" },
        ]}
      />
    </div>
  );
}
