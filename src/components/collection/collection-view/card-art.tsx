import Image from "next/image";
import { cn } from "@/lib/utils";
import type { CachedCard } from "@/lib/universus/card-store";

/** Card face at the standard trading-card ratio; falls back to the name when there is no scan. */
export function CardArt({
  card,
  sizes,
  className,
}: {
  card: Pick<CachedCard, "name" | "imageUrl">;
  sizes: string;
  className?: string;
}) {
  return (
    <div className={cn("relative aspect-[2.5/3.5] w-full overflow-hidden rounded-xl bg-muted-tint", className)}>
      {card.imageUrl ? (
        <Image src={card.imageUrl} alt={card.name} fill sizes={sizes} className="object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center p-2 text-center text-xs text-muted-foreground">
          {card.name}
        </span>
      )}
    </div>
  );
}
