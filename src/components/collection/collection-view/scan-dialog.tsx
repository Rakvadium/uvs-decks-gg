"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, useMutation } from "convex/react";
import { Camera, CameraOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconToolbarButton } from "@/components/ui/icon-toolbar-button";
import { Panel } from "@/components/ui/panel";
import { Spinner } from "@/components/ui/spinner";
import { useGameId } from "@/games/game-context";
import { toastConvexError } from "@/lib/convex-error-toast";
import { CardArt } from "./card-art";
import { QuantityStepper } from "./quantity-stepper";

type Candidate = {
  cardId: Id<"cards">;
  name: string;
  imageUrl?: string;
  setCode?: string;
  collectorNumber?: string;
  isVariant?: boolean;
};

type ScanEntry =
  | { id: number; status: "reading" }
  | { id: number; status: "no-match"; read?: string }
  | { id: number; status: "matched"; candidates: Candidate[]; choice: number; quantity: number };

const FRAME_MAX_HEIGHT = 960;
/** The on-screen guide covers the central part of the video, so only that part is sent. */
const GUIDE_HEIGHT_RATIO = 0.86;
const CARD_RATIO = 2.5 / 3.5;

function describePrinting(candidate: Candidate) {
  return [candidate.setCode, candidate.collectorNumber].filter(Boolean).join(" · ");
}

/** Crops the video to the guide rectangle and returns a JPEG data URL. */
function captureFrame(video: HTMLVideoElement): string | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const cropHeight = vh * GUIDE_HEIGHT_RATIO;
  const cropWidth = Math.min(vw, cropHeight * CARD_RATIO * 1.1);
  const sx = (vw - cropWidth) / 2;
  const sy = (vh - cropHeight) / 2;
  const scale = Math.min(1, FRAME_MAX_HEIGHT / cropHeight);

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(cropWidth * scale);
  canvas.height = Math.round(cropHeight * scale);
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, sx, sy, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function ScanDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const game = useGameId();
  const identifyCard = useAction(api.collectionScan.identifyCard);
  const addMany = useMutation(api.collections.addMany);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nextId = useRef(1);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [entries, setEntries] = useState<ScanEntry[]>([]);
  const [saving, setSaving] = useState(false);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraReady(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("This browser cannot open a camera. Camera access needs a secure (https) connection.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        setCameraReady(true);
      } catch {
        setCameraError("Camera access was blocked. Allow it in your browser settings to scan cards.");
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, stopCamera]);

  const patchEntry = useCallback((id: number, next: ScanEntry) => {
    setEntries((current) => current.map((entry) => (entry.id === id ? next : entry)));
  }, []);

  const scan = useCallback(async () => {
    const video = videoRef.current;
    const frame = video ? captureFrame(video) : null;
    if (!frame) return;

    const id = nextId.current++;
    setEntries((current) => [{ id, status: "reading" }, ...current]);

    try {
      const { read, candidates } = await identifyCard({ game, imageDataUrl: frame });
      if (candidates.length === 0) {
        patchEntry(id, { id, status: "no-match", read: read.name });
        return;
      }
      // Scanning the same printing twice is one more copy, not a second line.
      setEntries((current) => {
        const top = candidates[0];
        const duplicate = current.find(
          (entry) => entry.status === "matched" && entry.candidates[entry.choice]?.cardId === top.cardId,
        );
        if (duplicate && duplicate.status === "matched") {
          return current
            .filter((entry) => entry.id !== id)
            .map((entry) => (entry.id === duplicate.id ? { ...duplicate, quantity: duplicate.quantity + 1 } : entry));
        }
        return current.map((entry) =>
          entry.id === id ? { id, status: "matched", candidates, choice: 0, quantity: 1 } : entry,
        );
      });
    } catch (error) {
      setEntries((current) => current.filter((entry) => entry.id !== id));
      toastConvexError(error, "Could not read that card");
    }
  }, [game, identifyCard, patchEntry]);

  const matched = entries.filter((entry): entry is Extract<ScanEntry, { status: "matched" }> => entry.status === "matched");
  const totalCopies = matched.reduce((sum, entry) => sum + entry.quantity, 0);

  const save = async () => {
    setSaving(true);
    try {
      const result = await addMany({
        game,
        items: matched.map((entry) => ({ cardId: entry.candidates[entry.choice].cardId, quantity: entry.quantity })),
      });
      toast.success(`Added ${result.copies} cards to your collection`);
      onOpenChange(false);
    } catch (error) {
      toastConvexError(error, "Could not save the scanned cards");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="content-md">
        <DialogHeader>
          <DialogTitle>Scan cards</DialogTitle>
          <DialogDescription>
            Hold one card inside the frame and tap Scan. Keep going through the whole stack, then add everything at once.
          </DialogDescription>
        </DialogHeader>

        <div className="relative overflow-hidden rounded-xl bg-muted-tint">
          <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" />
          {cameraReady ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-[7%] left-1/2 aspect-[2.5/3.5] -translate-x-1/2 rounded-xl border-2 border-on-scrim/70"
            />
          ) : null}
          {cameraError ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
              <CameraOff className="size-6" />
              {cameraError}
            </div>
          ) : null}
        </div>

        <Button className="mt-3 w-full" onClick={scan} disabled={!cameraReady}>
          <Camera /> Scan card
        </Button>

        {entries.length > 0 ? (
          <ul className="mt-4 space-y-2" aria-label="Scanned cards">
            {entries.map((entry) => (
              <li key={entry.id}>
                <Panel className="flex items-center gap-3 p-2">
                  {entry.status === "reading" ? (
                    <>
                      <Spinner size="sm" />
                      <span className="text-sm text-muted-foreground">Reading card…</span>
                    </>
                  ) : entry.status === "no-match" ? (
                    <>
                      <Badge size="sm" tone="warning">
                        No match
                      </Badge>
                      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                        {entry.read ? `Read “${entry.read}”` : "Could not read this card"}
                      </span>
                      <IconToolbarButton
                        label="Dismiss"
                        onClick={() => setEntries((current) => current.filter((e) => e.id !== entry.id))}
                      >
                        <Trash2 />
                      </IconToolbarButton>
                    </>
                  ) : (
                    <MatchedRow
                      entry={entry}
                      onChange={(next) => patchEntry(entry.id, next)}
                      onRemove={() => setEntries((current) => current.filter((e) => e.id !== entry.id))}
                    />
                  )}
                </Panel>
              </li>
            ))}
          </ul>
        ) : null}

        <Button className="mt-4 w-full" variant="secondary" onClick={save} disabled={matched.length === 0 || saving}>
          {saving ? <Spinner size="sm" /> : null}
          {totalCopies > 0 ? `Add ${totalCopies} card${totalCopies === 1 ? "" : "s"} to collection` : "Nothing to add yet"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function MatchedRow({
  entry,
  onChange,
  onRemove,
}: {
  entry: Extract<ScanEntry, { status: "matched" }>;
  onChange: (next: ScanEntry) => void;
  onRemove: () => void;
}) {
  const card = entry.candidates[entry.choice];
  return (
    <>
      <div className="w-10 shrink-0">
        <CardArt card={card} sizes="40px" className="rounded-md" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{card.name}</p>
        {entry.candidates.length > 1 ? (
          <select
            aria-label={`Printing of ${card.name}`}
            value={entry.choice}
            onChange={(event) => onChange({ ...entry, choice: Number(event.target.value) })}
            className="w-full max-w-full truncate rounded-control border border-surface bg-transparent px-1 py-0.5 text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {entry.candidates.map((candidate, index) => (
              <option key={candidate.cardId} value={index}>
                {describePrinting(candidate) || "Printing"}
                {candidate.isVariant ? " (alt art)" : ""}
              </option>
            ))}
          </select>
        ) : (
          <p className="truncate text-xs text-muted-foreground">{describePrinting(card)}</p>
        )}
      </div>
      <QuantityStepper
        className="w-28"
        value={entry.quantity}
        min={1}
        onChange={(next) => onChange({ ...entry, quantity: next })}
        label={`${card.name} scanned copies`}
      />
      <IconToolbarButton label="Remove scanned card" onClick={onRemove}>
        <Trash2 />
      </IconToolbarButton>
    </>
  );
}
