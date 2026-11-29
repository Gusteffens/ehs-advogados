"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { ImagePlus } from "lucide-react";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_LABEL,
  uploadAdminImage,
} from "@/lib/admin/upload-client";
import { useToast } from "@/components/admin/toast-provider";
import { cn, getErrorMessage } from "@/lib/utils";
import {
  EditorialImage,
  type EditorialImageLayout,
} from "@/components/admin/editor/editorial-image-node";
import {
  Callout,
  type CalloutVariant,
} from "@/components/admin/editor/callout-node";
import {
  SlashMenu,
  filterSlashCommands,
  runSlashCommand,
  type SlashCommandItem,
  type SlashMenuState,
} from "@/components/admin/editor/slash-menu";
import { EditorToolbar } from "@/components/admin/editor/editor-toolbar";
import { EditorBubbleMenu } from "@/components/admin/editor/bubble-menu";
import type { EditorHeading } from "@/components/admin/editor/live-toc-card";

export type { EditorialImageLayout, CalloutVariant, EditorHeading };

export interface TiptapEditorActions {
  focusHeading: (pos: number) => void;
}

interface TiptapEditorProps {
  content?: string;
  onChange?: (html: string) => void;
  focusMode?: boolean;
  onHeadingsChange?: (headings: EditorHeading[]) => void;
  editorActionsRef?: MutableRefObject<TiptapEditorActions | null>;
}

function normalizeAcceptedTypes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === "string");
  }
  if (typeof raw === "string") {
    return raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (raw instanceof Set) {
    return Array.from(raw).filter(
      (item): item is string => typeof item === "string"
    );
  }
  return ["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"];
}

const ACCEPTED_LIST = normalizeAcceptedTypes(ACCEPTED_IMAGE_TYPES);
const ALLOWED_IMAGE_TYPES = new Set(ACCEPTED_LIST);
const ACCEPT_ATTR = ACCEPTED_LIST.join(",");

function countWordsFromHtml(html: string): number {
  const plain = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .trim();
  if (!plain) return 0;
  return plain.split(/\s+/).filter(Boolean).length;
}

function extractHeadings(editor: Editor): EditorHeading[] {
  const headings: EditorHeading[] = [];
  let index = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === "heading") {
      const level = node.attrs.level;
      if (level === 2 || level === 3) {
        const text = node.textContent.trim();
        if (text) {
          index += 1;
          headings.push({
            id: `h-${level}-${pos}-${index}`,
            level,
            text,
            pos,
          });
        }
      }
    }
    return true;
  });
  return headings;
}

export function TiptapEditor({
  content = "",
  onChange,
  focusMode = false,
  onHeadingsChange,
  editorActionsRef,
}: TiptapEditorProps) {
  const { toast } = useToast();
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [liveHtml, setLiveHtml] = useState(content);

  // Slash command palette state
  const [slashMenu, setSlashMenu] = useState<SlashMenuState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const imageFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastHeadingsKeyRef = useRef<string>("");
  const onHeadingsChangeRef = useRef(onHeadingsChange);

  useEffect(() => {
    onHeadingsChangeRef.current = onHeadingsChange;
  }, [onHeadingsChange]);

  const filteredSlashCommands = useMemo(() => {
    if (!slashMenu?.open) return [];
    return filterSlashCommands(slashMenu.query);
  }, [slashMenu]);

  // Keep refs fresh for TipTap's editorProps.handleKeyDown closure
  const slashMenuRef = useRef<SlashMenuState | null>(null);
  const slashIndexRef = useRef(0);
  const filteredCommandsRef = useRef<SlashCommandItem[]>([]);
  const executeSlashRef = useRef<(cmd: SlashCommandItem) => void>(() => {});

  useEffect(() => {
    slashMenuRef.current = slashMenu;
  }, [slashMenu]);

  useEffect(() => {
    slashIndexRef.current = slashIndex;
  }, [slashIndex]);

  useEffect(() => {
    filteredCommandsRef.current = filteredSlashCommands;
  }, [filteredSlashCommands]);

  const syncHeadings = useCallback((instance: Editor) => {
    const callback = onHeadingsChangeRef.current;
    if (!callback) return;
    const next = extractHeadings(instance);
    const key = next.map((h) => `${h.level}:${h.pos}:${h.text}`).join("|");
    if (key !== lastHeadingsKeyRef.current) {
      lastHeadingsKeyRef.current = key;
      callback(next);
    }
  }, []);

  const uploadAndInsertImage = useCallback(
    async (
      file: File,
      insertFn: (url: string, alt: string) => void
    ): Promise<void> => {
      setUploadError(null);

      if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
        const msg =
          "Formato de imagem inválido. Utilize JPEG, PNG, WebP, AVIF ou GIF.";
        setUploadError(msg);
        toast.error("Formato inválido", msg);
        return;
      }

      if (file.size <= 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
        const msg = `A imagem deve ter no máximo ${MAX_IMAGE_UPLOAD_LABEL}.`;
        setUploadError(msg);
        toast.error("Imagem muito grande", msg);
        return;
      }

      setIsUploadingImage(true);
      setUploadProgress(5);
      try {
        const res = await uploadAdminImage(file, "content", (pct) => {
          setUploadProgress(Math.max(5, Math.min(100, Math.round(pct))));
        });

        if (!res.ok) {
          const msg = res.error || "Não foi possível enviar a imagem.";
          setUploadError(msg);
          toast.error("Erro ao enviar imagem", msg);
          return;
        }

        setUploadProgress(100);
        const cleanBaseName = file.name
          .replace(/\.[^.]+$/, "")
          .replace(/[-_]+/g, " ")
          .trim();
        insertFn(res.url, cleanBaseName);
        toast.success(
          "Imagem inserida",
          "Adicione uma legenda abaixo da foto ou ajuste a largura no menu flutuante."
        );
      } catch (error: unknown) {
        console.error("Failed to upload editor image:", error);
        const msg = "Erro ao enviar imagem: " + getErrorMessage(error);
        setUploadError(msg);
        toast.error("Erro no upload", msg);
      } finally {
        setIsUploadingImage(false);
        setUploadProgress(0);
      }
    },
    [toast]
  );

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: "text-gold-dark underline underline-offset-3",
        },
      }),
      EditorialImage,
      Callout,
      Placeholder.configure({
        placeholder:
          "Comece a escrever seu artigo jurídico... Digite / para inserir imagens, caixas legais ou títulos.",
      }),
    ],
    content,
    onCreate: ({ editor: e }) => {
      syncHeadings(e);
    },
    onUpdate: ({ editor: e }) => {
      const html = e.getHTML();
      setLiveHtml(html);
      onChange?.(html);
      syncHeadings(e);
    },
    editorProps: {
      attributes: {
        class: cn(
          "prose-editorial blog-prose outline-none px-6 sm:px-8 py-6 transition-all",
          focusMode ? "min-h-[62vh]" : "min-h-[460px]"
        ),
      },
      handleKeyDown: (_view, event) => {
        const activeMenu = slashMenuRef.current;
        if (!activeMenu?.open) return false;

        const items = filteredCommandsRef.current;

        if (event.key === "Escape") {
          event.preventDefault();
          setSlashMenu(null);
          return true;
        }

        if (items.length === 0) return false;

        if (event.key === "ArrowDown") {
          event.preventDefault();
          setSlashIndex((prev) => (prev + 1) % items.length);
          return true;
        }

        if (event.key === "ArrowUp") {
          event.preventDefault();
          setSlashIndex((prev) => (prev - 1 + items.length) % items.length);
          return true;
        }

        if (event.key === "Enter") {
          event.preventDefault();
          const chosen = items[slashIndexRef.current] ?? items[0];
          if (chosen) {
            executeSlashRef.current(chosen);
          }
          return true;
        }

        return false;
      },
      handleDrop: (view, event) => {
        setIsDraggingFile(false);
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imageFile = Array.from(files).find((f) =>
          f.type.startsWith("image/")
        );
        if (!imageFile) return false;

        event.preventDefault();
        const dropCoords = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });

        void uploadAndInsertImage(imageFile, (url, alt) => {
          const { schema } = view.state;
          const imgNode = schema.nodes.editorialImage?.create({
            src: url,
            alt,
            caption: "",
            layout: "normal",
          });
          if (!imgNode) return;

          const insertPos = dropCoords?.pos ?? view.state.selection.from;
          const tr = view.state.tr.insert(insertPos, imgNode);
          view.dispatch(tr);
        });
        return true;
      },
      handlePaste: (view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        const imageItem = Array.from(items).find((item) =>
          item.type.startsWith("image/")
        );
        if (!imageItem) return false;

        const file = imageItem.getAsFile();
        if (!file) return false;

        event.preventDefault();
        void uploadAndInsertImage(file, (url, alt) => {
          const { schema } = view.state;
          const imgNode = schema.nodes.editorialImage?.create({
            src: url,
            alt,
            caption: "",
            layout: "normal",
          });
          if (!imgNode) return;

          const tr = view.state.tr.replaceSelectionWith(imgNode);
          view.dispatch(tr);
        });
        return true;
      },
    },
  });

  // Expose imperative focusHeading action for Live TOC navigation
  useEffect(() => {
    if (!editorActionsRef) return;
    if (!editor) {
      editorActionsRef.current = null;
      return;
    }

    editorActionsRef.current = {
      focusHeading: (pos: number) => {
        const docSize = editor.state.doc.content.size;
        const safePos = Math.max(1, Math.min(pos + 1, docSize));
        editor.chain().focus().setTextSelection(safePos).run();
        try {
          const domAtPos = editor.view.domAtPos(safePos);
          const rawNode = domAtPos.node;
          const element =
            rawNode instanceof HTMLElement ? rawNode : rawNode.parentElement;
          const headingEl = element?.closest("h2, h3") ?? element;
          headingEl?.scrollIntoView({ behavior: "smooth", block: "center" });
        } catch {
          // Ignore if DOM position is temporarily unavailable
        }
      },
    };

    return () => {
      editorActionsRef.current = null;
    };
  }, [editor, editorActionsRef]);

  // Ensure headings are synced once editor mounts
  useEffect(() => {
    if (!editor) return;
    syncHeadings(editor);
  }, [editor, syncHeadings]);

  // Update slash menu position & query whenever selection or text changes
  useEffect(() => {
    if (!editor) return;

    const evaluateSlashMenu = () => {
      const { selection } = editor.state;
      if (!selection.empty) {
        setSlashMenu(null);
        return;
      }

      const { $from } = selection;
      if ($from.parent.type.name !== "paragraph") {
        setSlashMenu(null);
        return;
      }

      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        "\n",
        "\0"
      );
      const match = /(?:^|\s)\/([^\s/]*)$/.exec(textBefore);
      if (!match) {
        setSlashMenu(null);
        return;
      }

      const query = match[1] ?? "";
      const slashLength = query.length + 1;
      const to = selection.from;
      const from = to - slashLength;

      const wrapperEl = wrapperRef.current;
      if (!wrapperEl) return;

      try {
        const coords = editor.view.coordsAtPos(to);
        const wrapperRect = wrapperEl.getBoundingClientRect();
        const menuWidth = 320;
        const rawLeft = coords.left - wrapperRect.left;
        const clampedLeft = Math.max(
          12,
          Math.min(rawLeft, Math.max(12, wrapperRect.width - menuWidth - 12))
        );
        const top = coords.bottom - wrapperRect.top + 8;

        setSlashMenu({
          open: true,
          query,
          range: { from, to },
          top,
          left: clampedLeft,
        });
        setSlashIndex(0);
      } catch {
        setSlashMenu(null);
      }
    };

    editor.on("update", evaluateSlashMenu);
    editor.on("selectionUpdate", evaluateSlashMenu);
    return () => {
      editor.off("update", evaluateSlashMenu);
      editor.off("selectionUpdate", evaluateSlashMenu);
    };
  }, [editor]);

  const executeSlashCommand = useCallback(
    (cmd: SlashCommandItem) => {
      if (!editor) return;
      const activeRange = slashMenuRef.current?.range;
      setSlashMenu(null);
      runSlashCommand(editor, cmd, activeRange, () => {
        imageFileInputRef.current?.click();
      });
    },
    [editor]
  );

  useEffect(() => {
    executeSlashRef.current = executeSlashCommand;
  }, [executeSlashCommand]);

  // Close slash menu on outside click
  useEffect(() => {
    if (!slashMenu?.open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest("[data-slash-palette]")) return;
      setSlashMenu(null);
    };
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, [slashMenu?.open]);

  const stats = useMemo(() => {
    const words = countWordsFromHtml(liveHtml);
    const readingMin = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
    return { words, readingMin };
  }, [liveHtml]);

  if (!editor) {
    return (
      <div
        className="rounded-2xl border border-forest-200 bg-white overflow-hidden"
        aria-busy="true"
        aria-label="Carregando editor de texto"
      >
        <div className="h-12 border-b border-forest-100 bg-cream/40 animate-pulse" />
        <div className="min-h-[460px] px-6 py-5 space-y-3">
          <div className="h-4 w-2/3 rounded bg-forest-100 animate-pulse" />
          <div className="h-4 w-full rounded bg-forest-50 animate-pulse" />
          <div className="h-4 w-5/6 rounded bg-forest-50 animate-pulse" />
        </div>
      </div>
    );
  }

  const handleFileInputChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    void uploadAndInsertImage(file, (url, alt) => {
      editor
        .chain()
        .focus()
        .setEditorialImage({ src: url, alt, caption: "", layout: "normal" })
        .run();
    });
  };

  return (
    <div
      ref={wrapperRef}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as globalThis.Node)) {
          setIsDraggingFile(false);
        }
      }}
      onDrop={() => setIsDraggingFile(false)}
      className={cn(
        "relative rounded-2xl border bg-white shadow-2xs transition-all",
        isDraggingFile
          ? "border-gold ring-2 ring-gold/45 bg-champagne-50/20"
          : "border-forest-200"
      )}
    >
      <input
        ref={imageFileInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        onChange={handleFileInputChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Sticky Editorial Toolbar */}
      <EditorToolbar
        editor={editor}
        isUploadingImage={isUploadingImage}
        uploadProgress={uploadProgress}
        uploadError={uploadError}
        onDismissUploadError={() => setUploadError(null)}
        onTriggerImageUpload={() => imageFileInputRef.current?.click()}
      />

      {/* Drag-and-drop overlay cue */}
      {isDraggingFile && (
        <div className="pointer-events-none absolute inset-x-4 bottom-14 top-16 z-30 flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-gold bg-champagne-50/85 backdrop-blur-xs">
          <ImagePlus className="h-8 w-8 text-gold-dark mb-2" />
          <p className="text-sm font-semibold text-ink">
            Solte a imagem para inserir no artigo
          </p>
          <p className="text-xs text-forest-700 mt-0.5">
            JPEG, PNG, WebP, AVIF ou GIF · Até {MAX_IMAGE_UPLOAD_LABEL}
          </p>
        </div>
      )}

      {/* Editor Canvas */}
      <div className="overflow-x-hidden">
        <EditorContent editor={editor} />
      </div>

      {/* Floating Selection BubbleMenu */}
      <EditorBubbleMenu
        editor={editor}
        containerRef={wrapperRef}
        disabled={Boolean(slashMenu?.open)}
      />

      {/* Floating Chancery Slash Command Palette (`/`) */}
      {slashMenu?.open && (
        <SlashMenu
          menu={slashMenu}
          items={filteredSlashCommands}
          selectedIndex={slashIndex}
          onHoverIndex={setSlashIndex}
          onSelect={executeSlashCommand}
        />
      )}

      {/* Live word count & reading time footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-b-2xl border-t border-forest-100 bg-cream/35 text-[11px] text-forest-600/85">
        <span>
          Digite <strong className="text-ink">/</strong> para inserir blocos ·
          Arraste ou cole imagens (até {MAX_IMAGE_UPLOAD_LABEL})
        </span>
        <div className="flex items-center gap-3 font-semibold tabular-nums text-ink/80">
          <span>
            {stats.words} {stats.words === 1 ? "palavra" : "palavras"}
          </span>
          <span aria-hidden="true" className="text-forest-300">
            ·
          </span>
          <span>
            {stats.readingMin > 0
              ? `~${stats.readingMin} min de leitura`
              : "0 min de leitura"}
          </span>
        </div>
      </div>
    </div>
  );
}
