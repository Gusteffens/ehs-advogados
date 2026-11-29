"use client";

import { ListTree } from "lucide-react";
import { cn } from "@/lib/utils";

export interface EditorHeading {
  id: string;
  level: 2 | 3;
  text: string;
  pos: number;
}

interface LiveTocCardProps {
  headings: EditorHeading[];
  onSelectHeading: (heading: EditorHeading) => void;
}

export function LiveTocCard({ headings, onSelectHeading }: LiveTocCardProps) {
  return (
    <div className="rounded-2xl bg-white border border-forest-100 p-5 shadow-2xs">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <ListTree className="h-3.5 w-3.5 text-gold-dark shrink-0" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-forest-600">
            Sumário ao Vivo
          </span>
        </div>
        {headings.length > 0 && (
          <span className="inline-flex items-center rounded-full bg-cream px-2 py-0.5 text-[10px] font-semibold tabular-nums text-forest-700 border border-forest-100">
            {headings.length} {headings.length === 1 ? "seção" : "seções"}
          </span>
        )}
      </div>

      {headings.length === 0 ? (
        <div className="rounded-xl border border-dashed border-forest-200/80 bg-cream/35 px-3.5 py-3 text-xs text-forest-600/85 leading-relaxed">
          Adicione títulos <strong className="text-ink">H2</strong> ou{" "}
          <strong className="text-ink">H3</strong> no texto (ou digite{" "}
          <kbd className="rounded bg-white px-1 py-0.5 font-mono text-[10px] font-bold text-ink border border-forest-200">
            /
          </kbd>
          ) para montar a estrutura navegável do artigo.
        </div>
      ) : (
        <nav aria-label="Estrutura de títulos do artigo">
          <ul className="space-y-0.5 max-h-60 overflow-y-auto pr-1">
            {headings.map((heading) => {
              const isH2 = heading.level === 2;
              return (
                <li key={heading.id}>
                  <button
                    type="button"
                    onClick={() => onSelectHeading(heading)}
                    title={heading.text}
                    className={cn(
                      "group w-full flex items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-cream/80",
                      isH2 ? "text-ink" : "pl-5 text-forest-700"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 shrink-0 rounded-full transition-colors",
                        isH2
                          ? "h-1.5 w-1.5 bg-gold-dark group-hover:bg-ink"
                          : "h-1 w-1 bg-forest-300 group-hover:bg-gold-dark"
                      )}
                    />
                    <span
                      className={cn(
                        "min-w-0 flex-1 leading-snug line-clamp-2",
                        isH2
                          ? "text-xs font-semibold text-ink group-hover:text-forest-900"
                          : "text-[11px] font-medium text-forest-600 group-hover:text-ink"
                      )}
                    >
                      {heading.text}
                    </span>
                    <span className="mt-0.5 shrink-0 font-mono text-[9px] font-semibold uppercase tracking-wider text-forest-400 group-hover:text-gold-dark">
                      H{heading.level}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
