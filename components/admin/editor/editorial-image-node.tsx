"use client";

import { useState } from "react";
import {
  Node,
  ReactNodeViewRenderer,
  NodeViewWrapper,
  type NodeViewProps,
} from "@tiptap/react";
import {
  Check,
  Columns2,
  Expand,
  Maximize2,
  Trash2,
  Type,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type EditorialImageLayout = "normal" | "wide" | "full";

export function clampLayout(raw: unknown): EditorialImageLayout {
  if (raw === "wide" || raw === "full") return raw;
  return "normal";
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    editorialImage: {
      setEditorialImage: (options: {
        src: string;
        alt?: string;
        caption?: string;
        layout?: EditorialImageLayout;
      }) => ReturnType;
    };
  }
}

const LAYOUT_OPTIONS: Array<{
  value: EditorialImageLayout;
  label: string;
  icon: typeof Columns2;
}> = [
  { value: "normal", label: "Padrão", icon: Columns2 },
  { value: "wide", label: "Ampla", icon: Expand },
  { value: "full", label: "Tela Cheia", icon: Maximize2 },
];

export function EditorialImageNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const src = (node.attrs.src as string) ?? "";
  const alt = (node.attrs.alt as string) ?? "";
  const caption = (node.attrs.caption as string) ?? "";
  const layout = clampLayout(node.attrs.layout);

  const [showAltEditor, setShowAltEditor] = useState(false);
  const [altDraft, setAltDraft] = useState(alt);

  const handleSaveAlt = () => {
    updateAttributes({ alt: altDraft.trim() });
    setShowAltEditor(false);
  };

  return (
    <NodeViewWrapper
      as="figure"
      data-editorial-image-editor="true"
      data-layout={layout}
      contentEditable={false}
      className={cn(
        "group relative my-7 select-none transition-all duration-200",
        layout === "wide" && "sm:-mx-4",
        layout === "full" && "-mx-6"
      )}
    >
      {/* Floating Chancery Control Bar (on hover or selection) */}
      <div
        className={cn(
          "absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 rounded-xl bg-ink/95 px-2 py-1.5 text-cream shadow-xl border border-gold/25 backdrop-blur-md transition-all duration-150",
          selected || showAltEditor
            ? "opacity-100 translate-y-0"
            : "opacity-0 -translate-y-1 pointer-events-none group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto"
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-0.5 pr-1.5 border-r border-forest-700">
          {LAYOUT_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isActive = layout === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateAttributes({ layout: opt.value });
                }}
                title={`Largura: ${opt.label}`}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap",
                  isActive
                    ? "bg-gold text-ink shadow-2xs"
                    : "text-cream/80 hover:text-cream hover:bg-forest-800"
                )}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden sm:inline">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setAltDraft(alt);
            setShowAltEditor((prev) => !prev);
          }}
          title="Editar texto alternativo (Alt / SEO)"
          className={cn(
            "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap",
            showAltEditor
              ? "bg-forest-700 text-gold"
              : "text-cream/80 hover:text-cream hover:bg-forest-800"
          )}
        >
          <Type className="h-3 w-3" />
          <span>Alt</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            deleteNode();
          }}
          title="Remover imagem"
          className="inline-flex items-center justify-center rounded-lg p-1.5 text-cream/70 hover:text-red-300 hover:bg-red-950/60 transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Inline Quick Alt-Text Popover */}
      {showAltEditor && (
        <div
          className="absolute top-14 left-1/2 -translate-x-1/2 z-30 w-[92%] max-w-md rounded-xl bg-ink/98 border border-gold/30 p-3 shadow-2xl backdrop-blur-md"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">
              Texto Alternativo (Acessibilidade & SEO)
            </span>
            <button
              type="button"
              onClick={() => setShowAltEditor(false)}
              className="text-cream/60 hover:text-cream"
              aria-label="Fechar editor de alt"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={altDraft}
              onChange={(e) => setAltDraft(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSaveAlt();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setShowAltEditor(false);
                }
              }}
              placeholder="Descreva a imagem para leitores de tela..."
              className="flex-1 rounded-lg border border-forest-700 bg-forest-950 px-2.5 py-1.5 text-xs text-cream placeholder:text-cream/40 focus:outline-none focus:border-gold"
              autoFocus
            />
            <button
              type="button"
              onClick={handleSaveAlt}
              className="inline-flex items-center gap-1 rounded-lg bg-gold px-2.5 py-1.5 text-xs font-semibold text-ink hover:bg-champagne-200 transition-colors shrink-0"
            >
              <Check className="h-3 w-3" />
              OK
            </button>
          </div>
        </div>
      )}

      {/* Image Frame */}
      <div
        className={cn(
          "relative overflow-hidden border transition-all bg-cream-light",
          layout === "full" ? "rounded-none border-x-0" : "rounded-2xl",
          selected
            ? "border-gold ring-2 ring-gold/45 shadow-lg"
            : "border-forest-200/80 shadow-xs group-hover:border-forest-300"
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          loading="lazy"
          className="block w-full h-auto max-h-[560px] object-contain mx-auto !my-0 !rounded-none"
        />

        {/* Subtle layout indicator pill when wide/full */}
        {layout !== "normal" && (
          <span className="pointer-events-none absolute bottom-2.5 right-3 rounded-full bg-ink/75 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold backdrop-blur-xs">
            {layout === "wide" ? "Largura Ampla" : "Tela Cheia"}
          </span>
        )}
      </div>

      {/* Inline Editable Editorial Caption (<figcaption>) */}
      <div
        className={cn(
          "mt-2.5 px-2 transition-opacity",
          caption || selected
            ? "opacity-100"
            : "opacity-55 group-hover:opacity-100"
        )}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="text"
          value={caption}
          onChange={(e) => updateAttributes({ caption: e.target.value })}
          onKeyDown={(e) => {
            e.stopPropagation();
          }}
          placeholder="Escreva uma legenda editorial para esta imagem (opcional)..."
          aria-label="Legenda da imagem"
          className="w-full bg-transparent text-center text-xs italic text-forest-700 placeholder:text-forest-400/80 focus:outline-none focus:text-ink border-b border-transparent focus:border-gold/60 pb-1 transition-colors"
        />
      </div>
    </NodeViewWrapper>
  );
}

export const EditorialImage = Node.create({
  name: "editorialImage",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: "" },
      caption: { default: "" },
      layout: { default: "normal" as EditorialImageLayout },
    };
  },

  parseHTML() {
    return [
      {
        tag: "figure[data-editorial-image]",
        getAttrs: (dom) => {
          if (typeof dom === "string") return false;
          const img = dom.querySelector("img");
          const src = img?.getAttribute("src");
          if (!src) return false;
          const figcaption = dom.querySelector("figcaption");
          return {
            src,
            alt: img?.getAttribute("alt") ?? "",
            caption: figcaption?.textContent?.trim() ?? "",
            layout: clampLayout(dom.getAttribute("data-layout")),
          };
        },
      },
      {
        tag: "img[src]",
        getAttrs: (dom) => {
          if (typeof dom === "string") return false;
          if (dom.closest("figure[data-editorial-image]")) return false;
          const src = dom.getAttribute("src");
          if (!src) return false;
          return {
            src,
            alt: dom.getAttribute("alt") ?? "",
            caption: "",
            layout: "normal" as EditorialImageLayout,
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const src = (HTMLAttributes.src as string) ?? "";
    const alt = (HTMLAttributes.alt as string) ?? "";
    const caption = ((HTMLAttributes.caption as string) ?? "").trim();
    const layout = clampLayout(HTMLAttributes.layout);

    const figureAttrs = {
      "data-editorial-image": "true",
      "data-layout": layout,
    };

    const imgNode = ["img", { src, alt, loading: "lazy" }];

    if (caption) {
      return ["figure", figureAttrs, imgNode, ["figcaption", {}, caption]];
    }

    return ["figure", figureAttrs, imgNode];
  },

  addNodeView() {
    return ReactNodeViewRenderer(EditorialImageNodeView);
  },

  addCommands() {
    return {
      setEditorialImage:
        (options) =>
        ({ commands }) => {
          return commands.insertContent([
            {
              type: this.name,
              attrs: {
                src: options.src,
                alt: options.alt ?? "",
                caption: options.caption ?? "",
                layout: clampLayout(options.layout),
              },
            },
            { type: "paragraph" },
          ]);
        },
    };
  },
});
