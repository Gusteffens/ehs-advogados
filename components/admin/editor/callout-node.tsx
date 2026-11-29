"use client";

import {
  Node,
  mergeAttributes,
  ReactNodeViewRenderer,
  NodeViewWrapper,
  NodeViewContent,
  type NodeViewProps,
} from "@tiptap/react";
import { AlertTriangle, BookmarkCheck, Scale, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type CalloutVariant = "attention" | "legal" | "summary";

export function clampCalloutVariant(raw: unknown): CalloutVariant {
  if (raw === "legal" || raw === "summary") return raw;
  return "attention";
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (variant?: CalloutVariant) => ReturnType;
    };
  }
}

const CALLOUT_META: Record<
  CalloutVariant,
  {
    label: string;
    shortLabel: string;
    icon: typeof AlertTriangle;
    wrapperClass: string;
    eyebrowClass: string;
  }
> = {
  attention: {
    label: "Ponto de Atenção",
    shortLabel: "Atenção",
    icon: AlertTriangle,
    wrapperClass:
      "border-l-4 border-l-gold-dark border-champagne-300/80 bg-champagne-50/90",
    eyebrowClass: "text-champagne-800",
  },
  legal: {
    label: "Base Legal & Jurisprudência",
    shortLabel: "Base Legal",
    icon: Scale,
    wrapperClass:
      "border-l-4 border-l-ink border-forest-200/90 bg-forest-50/85",
    eyebrowClass: "text-ink",
  },
  summary: {
    label: "Resumo Prático",
    shortLabel: "Resumo",
    icon: BookmarkCheck,
    wrapperClass:
      "border-l-4 border-l-forest-600 border-forest-200/80 bg-cream-light",
    eyebrowClass: "text-forest-800",
  },
};

export function CalloutNodeView({
  node,
  updateAttributes,
  deleteNode,
  selected,
}: NodeViewProps) {
  const variant = clampCalloutVariant(node.attrs.variant);
  const meta = CALLOUT_META[variant];
  const Icon = meta.icon;

  return (
    <NodeViewWrapper
      as="div"
      data-callout-editor={variant}
      className={cn(
        "group relative my-6 rounded-r-2xl rounded-l-md border px-5 py-4 transition-all",
        meta.wrapperClass,
        selected && "ring-2 ring-gold/50"
      )}
    >
      {/* Non-editable Chancery Eyebrow & Quick Switcher */}
      <div
        contentEditable={false}
        className="flex flex-wrap items-center justify-between gap-2 mb-2.5 pb-2 border-b border-forest-200/50 select-none"
      >
        <div
          className={cn(
            "inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em]",
            meta.eyebrowClass
          )}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" />
          <span>{meta.label}</span>
        </div>

        <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity">
          {(["attention", "legal", "summary"] as CalloutVariant[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => updateAttributes({ variant: v })}
              className={cn(
                "rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors",
                variant === v
                  ? "bg-ink text-cream"
                  : "bg-white/75 text-forest-700 hover:bg-white"
              )}
            >
              {CALLOUT_META[v].shortLabel}
            </button>
          ))}
          <button
            type="button"
            onClick={deleteNode}
            title="Remover bloco de destaque"
            className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-forest-600 hover:text-red-600 hover:bg-red-50 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Editable Callout Content */}
      <NodeViewContent className="[&>p:last-child]:mb-0 text-[15px] leading-relaxed" />
    </NodeViewWrapper>
  );
}

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: "attention" as CalloutVariant,
        parseHTML: (element) =>
          clampCalloutVariant(element.getAttribute("data-callout")),
        renderHTML: (attributes) => ({
          "data-callout": clampCalloutVariant(attributes.variant),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },

  addCommands() {
    return {
      setCallout:
        (variant: CalloutVariant = "attention") =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: { variant: clampCalloutVariant(variant) },
            content: [{ type: "paragraph" }],
          });
        },
    };
  },
});
