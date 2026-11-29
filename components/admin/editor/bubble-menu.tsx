"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Check,
  Heading2,
  Heading3,
  Italic,
  Link2,
  Quote,
  Strikethrough,
  Unlink,
  X,
} from "lucide-react";
import { isSafeInputUrl } from "@/components/admin/editor/editor-toolbar";
import { cn } from "@/lib/utils";

interface BubblePosition {
  top: number;
  left: number;
  placement: "above" | "below";
}

interface EditorBubbleMenuProps {
  editor: Editor;
  containerRef: React.RefObject<HTMLDivElement | null>;
  disabled?: boolean;
}

function BubbleActionButton({
  onClick,
  active = false,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-lg transition-colors",
        active
          ? "bg-gold text-ink shadow-2xs"
          : "text-cream/85 hover:text-cream hover:bg-forest-800"
      )}
    >
      {children}
    </button>
  );
}

export function EditorBubbleMenu({
  editor,
  containerRef,
  disabled = false,
}: EditorBubbleMenuProps) {
  const [position, setPosition] = useState<BubblePosition | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [linkValue, setLinkValue] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const linkModeRef = useRef(false);

  useEffect(() => {
    linkModeRef.current = linkMode;
  }, [linkMode]);

  const computePosition = useCallback(() => {
    if (disabled) {
      setPosition(null);
      return;
    }

    const { selection } = editor.state;
    // Hide on empty selections or non-text node selections (e.g., images)
    if (
      selection.empty ||
      "node" in selection ||
      editor.isActive("editorialImage")
    ) {
      if (!linkModeRef.current) {
        setPosition(null);
      }
      return;
    }

    const selectedText = editor.state.doc
      .textBetween(selection.from, selection.to, " ")
      .trim();
    if (!selectedText) {
      if (!linkModeRef.current) {
        setPosition(null);
      }
      return;
    }

    const containerEl = containerRef.current;
    if (!containerEl) return;

    try {
      const startCoords = editor.view.coordsAtPos(selection.from);
      const endCoords = editor.view.coordsAtPos(selection.to);
      const containerRect = containerEl.getBoundingClientRect();

      const minTop = Math.min(startCoords.top, endCoords.top);
      const maxBottom = Math.max(startCoords.bottom, endCoords.bottom);

      const centerX =
        (startCoords.left + endCoords.right) / 2 - containerRect.left;
      const halfWidth = 150;
      const clampedLeft = Math.max(
        halfWidth + 8,
        Math.min(centerX, Math.max(halfWidth + 8, containerRect.width - halfWidth - 8))
      );

      const topAbove = minTop - containerRect.top - 10;
      if (topAbove < 64) {
        setPosition({
          top: maxBottom - containerRect.top + 10,
          left: clampedLeft,
          placement: "below",
        });
      } else {
        setPosition({
          top: topAbove,
          left: clampedLeft,
          placement: "above",
        });
      }
    } catch {
      setPosition(null);
    }
  }, [editor, containerRef, disabled]);

  useEffect(() => {
    const handleSelectionUpdate = () => {
      computePosition();
    };

    const handleBlur = ({ event }: { event: FocusEvent }) => {
      const related = event.relatedTarget as HTMLElement | null;
      if (related && bubbleRef.current?.contains(related)) {
        return;
      }
      setLinkMode(false);
      setLinkError(null);
      setPosition(null);
    };

    editor.on("selectionUpdate", handleSelectionUpdate);
    editor.on("transaction", handleSelectionUpdate);
    editor.on("blur", handleBlur);

    return () => {
      editor.off("selectionUpdate", handleSelectionUpdate);
      editor.off("transaction", handleSelectionUpdate);
      editor.off("blur", handleBlur);
    };
  }, [editor, computePosition]);

  // Close when clicking outside both the editor and the bubble
  useEffect(() => {
    if (!position) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (bubbleRef.current?.contains(target)) return;
      if (editor.view.dom.contains(target)) return;
      setLinkMode(false);
      setLinkError(null);
      setPosition(null);
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [position, editor]);

  if (!position || disabled) return null;

  const isLinkActive = editor.isActive("link");

  const openInlineLink = () => {
    const currentHref = (editor.getAttributes("link").href as string) ?? "";
    setLinkValue(currentHref);
    setLinkError(null);
    setLinkMode(true);
  };

  const closeInlineLink = () => {
    setLinkMode(false);
    setLinkError(null);
    editor.commands.focus();
  };

  const applyInlineLink = () => {
    const trimmed = linkValue.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkMode(false);
      setLinkError(null);
      return;
    }

    if (!isSafeInputUrl(trimmed, true)) {
      setLinkError("Use https://, http://, mailto: ou /");
      return;
    }

    editor
      .chain()
      .focus()
      .extendMarkRange("link")
      .setLink({ href: trimmed })
      .run();
    setLinkMode(false);
    setLinkError(null);
  };

  return (
    <div
      ref={bubbleRef}
      data-editor-bubble-menu="true"
      role="toolbar"
      aria-label="Formatação rápida da seleção"
      style={{ top: position.top, left: position.left }}
      className={cn(
        "absolute z-30 -translate-x-1/2 rounded-xl bg-ink/96 text-cream border border-gold/30 shadow-2xl backdrop-blur-md transition-opacity duration-150",
        position.placement === "above" && "-translate-y-full"
      )}
    >
      {linkMode ? (
        <div className="p-1.5 flex flex-col gap-1 min-w-[270px] max-w-[320px]">
          <div className="flex items-center gap-1">
            <input
              type="url"
              value={linkValue}
              onChange={(e) => {
                setLinkValue(e.target.value);
                setLinkError(null);
              }}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyInlineLink();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  closeInlineLink();
                }
              }}
              placeholder="https://exemplo.com.br"
              aria-label="URL do link rápido"
              className="flex-1 min-w-0 rounded-lg border border-forest-700 bg-forest-950 px-2.5 py-1 text-xs text-cream placeholder:text-cream/40 focus:outline-none focus:border-gold"
              autoFocus
            />
            <button
              type="button"
              onClick={applyInlineLink}
              title="Aplicar link"
              aria-label="Aplicar link"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gold text-ink hover:bg-champagne-200 transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            {isLinkActive && (
              <button
                type="button"
                onClick={() => {
                  editor
                    .chain()
                    .focus()
                    .extendMarkRange("link")
                    .unsetLink()
                    .run();
                  setLinkMode(false);
                  setLinkError(null);
                }}
                title="Remover link"
                aria-label="Remover link"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-red-300 hover:bg-red-950/60 transition-colors"
              >
                <Unlink className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={closeInlineLink}
              title="Cancelar"
              aria-label="Cancelar"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-cream/65 hover:text-cream hover:bg-forest-800 transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {linkError && (
            <span className="px-1 text-[10px] text-amber-300" role="alert">
              {linkError}
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-0.5 px-1.5 py-1">
          <BubbleActionButton
            title="Negrito (Ctrl+B)"
            active={editor.isActive("bold")}
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold className="h-3.5 w-3.5" />
          </BubbleActionButton>
          <BubbleActionButton
            title="Itálico (Ctrl+I)"
            active={editor.isActive("italic")}
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic className="h-3.5 w-3.5" />
          </BubbleActionButton>
          <BubbleActionButton
            title="Tachado"
            active={editor.isActive("strike")}
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough className="h-3.5 w-3.5" />
          </BubbleActionButton>

          <div className="w-px h-4 bg-forest-700 mx-1" />

          <BubbleActionButton
            title="Título H2"
            active={editor.isActive("heading", { level: 2 })}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
          >
            <Heading2 className="h-3.5 w-3.5" />
          </BubbleActionButton>
          <BubbleActionButton
            title="Subtítulo H3"
            active={editor.isActive("heading", { level: 3 })}
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
          >
            <Heading3 className="h-3.5 w-3.5" />
          </BubbleActionButton>
          <BubbleActionButton
            title="Citação editorial"
            active={editor.isActive("blockquote")}
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote className="h-3.5 w-3.5" />
          </BubbleActionButton>

          <div className="w-px h-4 bg-forest-700 mx-1" />

          <BubbleActionButton
            title="Link rápido"
            active={isLinkActive}
            onClick={openInlineLink}
          >
            <Link2 className="h-3.5 w-3.5" />
          </BubbleActionButton>
        </div>
      )}
    </div>
  );
}
