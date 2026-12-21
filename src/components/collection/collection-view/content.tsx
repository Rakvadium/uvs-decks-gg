"use client";

import { BookMarked, Layers, Library, Plus, ScanLine } from "lucide-react";
import { useStartAuth } from "@/components/auth/use-start-auth";
import {
  FloatingActionPill,
  FloatingPageBar,
  FloatingPageLayout,
  FloatingPageTitle,
  FloatingSearchCapsule,
  FloatingTabsPill,
} from "@/components/shell/floating-page-bar";
import { MobileLargeTitle } from "@/components/shell/mobile-large-title";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { CollectionBinderTab } from "./binder-tab";
import { CollectionCardsTab } from "./cards-tab";
import { CollectionViewProvider, useCollectionViewContext } from "./context";
import { CollectionDialogsProvider, useCollectionDialogs } from "./dialogs";
import { CollectionNeedsTab } from "./needs-tab";
import { CollectionViewStats } from "./stats";
import type { CollectionSort, CollectionTab } from "./hook";

const TAB_ITEMS = [
  { value: "cards", label: "Cards", icon: Library },
  { value: "binder", label: "Trade binder", icon: BookMarked },
  { value: "needs", label: "Needs", icon: Layers },
] as const;

const SORT_ITEMS: Array<{ value: CollectionSort; label: string }> = [
  { value: "name", label: "Name" },
  { value: "set", label: "Set" },
  { value: "quantity", label: "Copies" },
  { value: "value", label: "Value" },
];

function CollectionActions() {
  const dialogs = useCollectionDialogs();
  return (
    <>
      <FloatingActionPill variant="floating" onClick={dialogs.openScan}>
        <ScanLine className="size-3.5" />
        <span className="text-xs">Scan</span>
      </FloatingActionPill>
      <FloatingActionPill onClick={dialogs.openAdd}>
        <Plus className="size-3.5" />
        <span className="text-xs">Add cards</span>
      </FloatingActionPill>
    </>
  );
}

function CollectionFloatingBar() {
  const { tab, setTab, search, setSearch, stats } = useCollectionViewContext();
  return (
    <FloatingPageBar
      left={
        <>
          <FloatingPageTitle>Collection</FloatingPageTitle>
          <FloatingTabsPill
            value={tab}
            onValueChange={(value) => setTab(value as CollectionTab)}
            items={TAB_ITEMS.map((item) => ({
              ...item,
              badge: item.value === "binder" && stats.binderCopies > 0 ? stats.binderCopies : undefined,
            }))}
          />
        </>
      }
      center={
        <FloatingSearchCapsule
          value={search}
          onChange={setSearch}
          placeholder="Search your collection…"
          name="collection-search-desktop"
          aria-label="Search your collection"
        />
      }
      right={<CollectionActions />}
    />
  );
}

/** Desktop keeps tabs, search and actions in the floating bar; on phones they sit above the content. */
function CollectionMobileToolbar() {
  const { tab, setTab, search, setSearch } = useCollectionViewContext();
  const dialogs = useCollectionDialogs();
  return (
    <div className="mb-4 space-y-3 md:hidden">
      <SegmentedControl
        size="sm"
        stretch
        aria-label="Collection sections"
        value={tab}
        onValueChange={(value) => setTab(value as CollectionTab)}
        items={TAB_ITEMS.map(({ value, label, icon }) => ({ value, label, icon }))}
      />
      <SearchField value={search} onValueChange={setSearch} placeholder="Search your collection…" aria-label="Search your collection" />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={dialogs.openScan}>
          <ScanLine /> Scan
        </Button>
        <Button onClick={dialogs.openAdd}>
          <Plus /> Add cards
        </Button>
      </div>
    </div>
  );
}

function CollectionSortRow() {
  const { sort, setSort } = useCollectionViewContext();
  return (
    <div className="flex items-center gap-2">
      <span className="chrome-label-case text-xs text-muted-foreground">Sort</span>
      <SegmentedControl
        size="xs"
        aria-label="Sort collection"
        value={sort}
        onValueChange={(value) => setSort(value as CollectionSort)}
        items={SORT_ITEMS}
      />
    </div>
  );
}

function SignedOutState() {
  const startAuth = useStartAuth();
  return (
    <EmptyState
      variant="page"
      icon={Library}
      title="Sign in to track your collection"
      description="Keep every card you own in one place, see what your decks still need, and set up a trade binder."
      action={<Button onClick={() => startAuth()}>Sign in</Button>}
    />
  );
}

function CollectionViewBody() {
  const { authLoading, isAuthenticated, tab, collection } = useCollectionViewContext();

  if (authLoading) return <LoadingState size="lg" className="h-full" />;
  if (!isAuthenticated) return <SignedOutState />;

  return (
    <div className="space-y-5">
      <CollectionViewStats />
      {tab !== "needs" ? <CollectionSortRow /> : null}
      {collection.isLoading ? <LoadingState label="Loading your collection…" /> : null}
      {tab === "cards" ? <CollectionCardsTab /> : null}
      {tab === "binder" ? <CollectionBinderTab /> : null}
      {tab === "needs" ? <CollectionNeedsTab /> : null}
    </div>
  );
}

export function CollectionView() {
  return (
    <CollectionViewProvider>
      <CollectionDialogsProvider>
        <FloatingPageLayout bar={<CollectionFloatingBar />} pageWash="glow">
          <MobileLargeTitle className="mb-4">Collection</MobileLargeTitle>
          <CollectionMobileToolbar />
          <CollectionViewBody />
        </FloatingPageLayout>
      </CollectionDialogsProvider>
    </CollectionViewProvider>
  );
}
