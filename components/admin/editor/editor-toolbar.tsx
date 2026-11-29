"use client";

import { useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  Bold,
  Check,
  Code,
  Heading2,
  Heading3,
  ImageIcon,
  ImagePlus,
  Italic,
  LinkIcon,
  List,
  ListOrdered,
  Loader2,
  Minus,
  Quote,
  Redo,
  Scale,
  Sparkles,
  Strikethrough,
  Undo,
  X,
} from "lucide-react";
import { MAX_IMAGE_UPLOAD_LABEL } from "@/lib/admin/upload-client";
import { cn } from "@/lib/utils";

type PromptMode = "link" | "image" | null;

export function isSafeInputUrl(value: string, allowRelative: boolean): boolean {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return false;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return true;
  }
  if (
    allowRelative &&
    (trimmed.startsWith("/") ||
      trimmed.startsWith("mailto:") ||
      trimmed.startsWith("tel:"))
  ) {
    return true;
  }
  return false;
}

function ToolbarButton({
  onClick,
  active = false,
  disabled = false,
  children,
  title,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={cn(
        "flex h-8 w-8 items-center justify-center rounded-lg transition-all disabled:opacity-35 disabled:pointer-events-none",
        active
          ? "bg-gold/30 text-ink shadow-2xs ring-1 ring-gold/60"
          : "text-forest-600 hover:text-ink hover:bg-cream"
      )}
    >
      {children}
    </button>
  );
}

interface EditorToolbarProps {
  editor: Editor;
  isUploadingImage: boolean;
  uploadProgress: number;
  uploadError: string | null;
  onDismissUploadError: () => void;
  onTriggerImageUpload: () => void;
}

export function EditorToolbar({
  editor,
  isUploadingImage,
  uploadProgress,
  uploadError,
  onDismissUploadError,
  onTriggerImageUpload,
}: EditorToolbarProps) {
  const [promptMode, setPromptMode] = useState<PromptMode>(null);
  const [urlInput, setUrlInput] = useState("");
  const [altInput, setAltInput] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);

  const openPrompt = (mode: Exclude<PromptMode, null>) => {
    setUrlError(null);
    if (mode === "link") {
      const previousUrl = editor.getAttributes("link").href as
        | string
        | undefined;
      setUrlInput(previousUrl ?? "");
      setAltInput("");
    } else {
      setUrlInput("");
      setAltInput("");
    }
    setPromptMode(mode);
  };

  const closePrompt = () => {
    setPromptMode(null);
    setUrlInput("");
    setAltInput("");
    setUrlError(null);
  };

  const handleConfirmUrl = () => {
    const trimmed = urlInput.trim();

    if (promptMode === "link" && trimmed === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      closePrompt();
      return;
    }

    const allowRelative = promptMode === "link";
    if (!isSafeInputUrl(trimmed, allowRelative)) {
      setUrlError(
        promptMode === "link"
          ? "Informe uma URL válida começando com https://, http://, mailto: ou /."
          : "Informe uma URL de imagem válida começando com https:// ou http://."
      );
      return;
    }

    if (promptMode === "link") {
      editor
        .chain()
        .focus()
        .extendMarkRange("link")
        .setLink({ href: trimmed })
        .run();
    } else if (promptMode === "image") {
      editor
        .chain()
        .focus()
        .setEditorialImage({
          src: trimmed,
          alt: altInput.trim(),
          caption: "",
          layout: "normal",
        })
        .run();
    }

    closePrompt();
  };

  return (
    <div className="sticky top-16 z-10 rounded-t-2xl border-b border-forest-100 bg-cream-light/95 backdrop-blur-sm">
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
        role="toolbar"
        aria-label="Formatação do artigo"
      >
        <div className="flex flex-wrap items-center gap-0.5">
          <ToolbarButton
            title="Desfazer (Ctrl+Z)"
            onClick={() => editor.chain().focus().undo().run()}
            disabled={!editor.can().undo()}
          >
            <Undo className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Refazer (Ctrl+Y)"
            onClick={() => editor.chain().focus().redo().run()}
            disabled={!editor.can().redo()}
          >
            <Redo className="h-4 w-4" />
          </ToolbarButton>

          <div className="w-px h-5 bg-forest-200 mx-1.5" />

          <ToolbarButton
            title="Título H2"
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 2 }).run()
            }
            active={editor.isActive("heading", { level: 2 })}
          >
            <Heading2 className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Subtítulo H3"
            onClick={() =>
              editor.chain().focus().toggleHeading({ level: 3 }).run()
            }
            active={editor.isActive("heading", { level: 3 })}
          >
            <Heading3 className="h-4 w-4" />
          </ToolbarButton>

          <div className="w-px h-5 bg-forest-200 mx-1.5" />

          <ToolbarButton
            title="Negrito (Ctrl+B)"
            onClick={() => editor.chain().focus().toggleBold().run()}
            active={editor.isActive("bold")}
          >
            <Bold className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Itálico (Ctrl+I)"
            onClick={() => editor.chain().focus().toggleItalic().run()}
            active={editor.isActive("italic")}
          >
            <Italic className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Tachado"
            onClick={() => editor.chain().focus().toggleStrike().run()}
            active={editor.isActive("strike")}
          >
            <Strikethrough className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Código / Referência"
            onClick={() => editor.chain().focus().toggleCode().run()}
            active={editor.isActive("code")}
          >
            <Code className="h-4 w-4" />
          </ToolbarButton>

          <div className="w-px h-5 bg-forest-200 mx-1.5" />

          <ToolbarButton
            title="Lista com marcadores"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
            active={editor.isActive("bulletList")}
          >
            <List className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Lista numerada"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
            active={editor.isActive("orderedList")}
          >
            <ListOrdered className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Citação editorial"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
            active={editor.isActive("blockquote")}
          >
            <Quote className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Inserir caixa de destaque jurídico"
            onClick={() => editor.chain().focus().setCallout("attention").run()}
            active={editor.isActive("callout")}
          >
            <Scale className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            title="Divisor dourado"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
          >
            <Minus className="h-4 w-4" />
          </ToolbarButton>

          <div className="w-px h-5 bg-forest-200 mx-1.5" />

          <ToolbarButton
            title="Inserir ou editar link"
            onClick={() => openPrompt("link")}
            active={editor.isActive("link") || promptMode === "link"}
          >
            <LinkIcon className="h-4 w-4" />
          </ToolbarButton>

          <button
            type="button"
            onClick={onTriggerImageUpload}
            disabled={isUploadingImage}
            title={`Inserir imagem do computador (até ${MAX_IMAGE_UPLOAD_LABEL})`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-forest-50 border border-forest-200/80 px-2.5 text-xs font-semibold text-forest-800 hover:bg-gold/25 hover:border-gold/60 hover:text-ink transition-all disabled:opacity-45"
          >
            {isUploadingImage ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-dark" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5 text-gold-dark" />
            )}
            <span className="hidden sm:inline">Inserir Imagem</span>
          </button>

          <ToolbarButton
            title="Inserir imagem por URL"
            onClick={() => openPrompt("image")}
            active={promptMode === "image"}
          >
            <ImageIcon className="h-4 w-4" />
          </ToolbarButton>
        </div>

        <span className="hidden xl:inline-flex items-center gap-1.5 rounded-full bg-cream px-2.5 py-1 text-[10px] font-medium text-forest-600 border border-forest-100">
          <Sparkles className="h-3 w-3 text-gold-dark" />
          Digite{" "}
          <kbd className="rounded bg-white px-1 py-0.2 font-mono text-[10px] font-bold text-ink border border-forest-200">
            /
          </kbd>{" "}
          para blocos
        </span>
      </div>

      {/* Live Upload Progress Bar / Error Banner */}
      {(isUploadingImage || uploadError) && (
        <div
          className={cn(
            "px-4 py-2.5 border-t border-forest-100 text-xs flex flex-col gap-1.5",
            uploadError
              ? "bg-red-50 text-red-700"
              : "bg-champagne-50 text-forest-800"
          )}
          role={uploadError ? "alert" : "status"}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              {isUploadingImage && (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-gold-dark" />
              )}
              {uploadError ??
                `Enviando imagem para o artigo... ${uploadProgress}%`}
            </span>
            {uploadError && (
              <button
                type="button"
                onClick={onDismissUploadError}
                aria-label="Fechar aviso"
                className="text-red-600 hover:text-red-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {isUploadingImage && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-champagne-200">
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold-dark via-gold to-forest-700 transition-all duration-200"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Inline URL bar for link / image */}
      {promptMode && (
        <div className="px-4 py-3 border-t border-forest-100 bg-forest-50/75 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <input
              type="url"
              value={urlInput}
              onChange={(event) => {
                setUrlInput(event.target.value);
                setUrlError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleConfirmUrl();
                } else if (event.key === "Escape") {
                  closePrompt();
                }
              }}
              placeholder={
                promptMode === "link"
                  ? "https://exemplo.com.br (deixe vazio para remover)"
                  : "https://exemplo.com.br/imagem.jpg"
              }
              aria-label={
                promptMode === "link" ? "URL do link" : "URL da imagem"
              }
              className="flex-1 rounded-lg border border-forest-200 bg-white px-3 py-1.5 text-xs text-ink placeholder:text-forest-600/60 focus:outline-none focus:ring-2 focus:ring-champagne-500/40 focus:border-gold"
              autoFocus
            />
            {promptMode === "image" && (
              <input
                type="text"
                value={altInput}
                onChange={(event) => setAltInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    handleConfirmUrl();
                  } else if (event.key === "Escape") {
                    closePrompt();
                  }
                }}
                placeholder="Texto alternativo (alt) para acessibilidade/SEO"
                aria-label="Texto alternativo da imagem"
                className="sm:w-64 rounded-lg border border-forest-200 bg-white px-3 py-1.5 text-xs text-ink placeholder:text-forest-600/60 focus:outline-none focus:ring-2 focus:ring-champagne-500/40 focus:border-gold"
              />
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleConfirmUrl}
                className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-cream hover:bg-forest-800 transition-colors"
              >
                <Check className="h-3.5 w-3.5" />
                Aplicar
              </button>
              <button
                type="button"
                onClick={closePrompt}
                aria-label="Cancelar"
                className="inline-flex items-center justify-center rounded-lg border border-forest-200 bg-white p-1.5 text-forest-600 hover:bg-cream hover:text-ink transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          {urlError && (
            <p className="text-xs text-red-600" role="alert">
              {urlError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
