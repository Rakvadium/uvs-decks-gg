"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { CachedCard } from "@/lib/universus/card-store";
import { AddCardsDialog } from "./add-cards-dialog";
import { PrintingsDialog } from "./printings-dialog";

// The camera code only loads when someone opens the scanner.
const ScanDialog = dynamic(() => import("./scan-dialog").then((module) => module.ScanDialog), { ssr: false });

interface CollectionDialogsValue {
  openAdd: () => void;
  openScan: () => void;
  openPrintings: (card: CachedCard) => void;
}

const CollectionDialogsContext = createContext<CollectionDialogsValue | null>(null);

export function CollectionDialogsProvider({ children }: { children: ReactNode }) {
  const [addOpen, setAddOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [printingsCard, setPrintingsCard] = useState<CachedCard | null>(null);

  const openAdd = useCallback(() => setAddOpen(true), []);
  const openScan = useCallback(() => setScanOpen(true), []);
  const openPrintings = useCallback((card: CachedCard) => setPrintingsCard(card), []);
  const value = useMemo(() => ({ openAdd, openScan, openPrintings }), [openAdd, openScan, openPrintings]);

  return (
    <CollectionDialogsContext.Provider value={value}>
      {children}
      <AddCardsDialog open={addOpen} onOpenChange={setAddOpen} onOpenPrintings={openPrintings} />
      {scanOpen ? <ScanDialog open onOpenChange={setScanOpen} /> : null}
      <PrintingsDialog card={printingsCard} onClose={() => setPrintingsCard(null)} />
    </CollectionDialogsContext.Provider>
  );
}

export function useCollectionDialogs(): CollectionDialogsValue {
  const context = useContext(CollectionDialogsContext);
  if (!context) throw new Error("useCollectionDialogs must be used within CollectionDialogsProvider");
  return context;
}
