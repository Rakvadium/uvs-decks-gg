"use client";

import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Minus / count / plus. Reaching zero is allowed: callers decide what zero means. */
export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max = 9999,
  label,
  className,
}: {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  label: string;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-1", className)} role="group" aria-label={label}>
      <Button
        variant="destructiveOutline"
        size="icon-xs"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(value - 1)}
      >
        <Minus />
      </Button>
      <span className="min-w-8 flex-1 text-center text-sm font-bold tabular-nums" aria-live="polite">
        {value}
      </span>
      <Button variant="outline" size="icon-xs" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus />
      </Button>
    </div>
  );
}
