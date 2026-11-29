"use client";

import type { Editor } from "@tiptap/react";
import {
  AlertTriangle,
  BookmarkCheck,
  Heading2,
  Heading3,
  ImagePlus,
  List,
  ListOrdered,
  Minus,
  Quote,
  Scale,
} from "lucide-react";
import { MAX_IMAGE_UPLOAD_LABEL } from "@/lib/admin/upload-client";
import { cn } from "@/lib/utils";

export interface SlashCommandItem {
  id: string;
  title: string;
  description: string;
  keywords: string[];
  icon: typeof ImagePlus;
  badge?: string;
}

export interface SlashMenuState {
  open: boolean;
  query: string;
  range: { from: number; to: number };
  top: number;
  left: number;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: "image",
    title: "Imagem no Texto",
    description: `Enviar foto ou gráfico (até ${MAX_IMAGE_UPLOAD_LABEL}) com legenda`,
    keywords: ["imagem", "foto", "figura", "image", "upload", "grafico"],
    icon: ImagePlus,
    badge: "Mídia",
  },
  {
    id: "h2",
    title: "Título de Seção (H2)",
    description: "Abre uma nova seção principal no sumário",
    keywords: ["h2", "titulo", "secao", "heading"],
    icon: Heading2,
    badge: "Estrutura",
  },
  {
    id: "h3",
    title: "Subtítulo (H3)",
    description: "Subdivisão interna de um tópico",
    keywords: ["h3", "subtitulo", "subheading"],
    icon: Heading3,
    badge: "Estrutura",
  },
  {
    id: "callout-attention",
    title: "Ponto de Atenção",
    description: "Caixa dourada para alertas, prazos e riscos",
    keywords: ["atencao", "alerta", "callout", "destaque", "aviso"],
    icon: AlertTriangle,
    badge: "Jurídico",
  },
  {
    id: "callout-legal",
    title: "Base Legal / Jurisprudência",
    description: "Quadro formal para leis, artigos e súmulas",
    keywords: ["legal", "lei", "jurisprudencia", "artigo", "sumula", "stj", "stf"],
    icon: Scale,
    badge: "Jurídico",
  },
  {
    id: "callout-summary",
    title: "Resumo Prático",
    description: "Síntese objetiva com recomendações práticas",
    keywords: ["resumo", "sintese", "pratico", "conclusao", "checklist"],
    icon: BookmarkCheck,
    badge: "Jurídico",
  },
  {
    id: "blockquote",
    title: "Citação Editorial",
    description: "Destaque tipográfico com barra dourada",
    keywords: ["citacao", "quote", "trecho", "epigrafe"],
    icon: Quote,
    badge: "Texto",
  },
  {
    id: "bullet-list",
    title: "Lista com Marcadores",
    description: "Enumeração de tópicos e requisitos",
    keywords: ["lista", "marcadores", "bullet", "ul", "itens"],
    icon: List,
    badge: "Texto",
  },
  {
    id: "ordered-list",
    title: "Lista Numerada",
    description: "Passo a passo ou ordem cronológica",
    keywords: ["numerada", "ordered", "ol", "passos", "etapas"],
    icon: ListOrdered,
    badge: "Texto",
  },
  {
    id: "divider",
    title: "Divisor Dourado",
    description: "Linha sutil para separar blocos narrativos",
    keywords: ["divisor", "linha", "hr", "separador"],
    icon: Minus,
    badge: "Estilo",
  },
];

export function filterSlashCommands(query: string): SlashCommandItem[] {
  const q = query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  if (!q) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter((item) => {
    const haystack = `${item.title} ${item.description} ${item.keywords.join(" ")}`
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    return haystack.includes(q);
  });
}

export function runSlashCommand(
  editor: Editor,
  cmd: SlashCommandItem,
  range: { from: number; to: number } | undefined,
  onTriggerImageUpload: () => void
) {
  const chain = editor.chain().focus();
  if (range) {
    chain.deleteRange(range);
  }

  switch (cmd.id) {
    case "image":
      chain.run();
      onTriggerImageUpload();
      break;
    case "h2":
      chain.toggleHeading({ level: 2 }).run();
      break;
    case "h3":
      chain.toggleHeading({ level: 3 }).run();
      break;
    case "callout-attention":
      chain.setCallout("attention").run();
      break;
    case "callout-legal":
      chain.setCallout("legal").run();
      break;
    case "callout-summary":
      chain.setCallout("summary").run();
      break;
    case "blockquote":
      chain.toggleBlockquote().run();
      break;
    case "bullet-list":
      chain.toggleBulletList().run();
      break;
    case "ordered-list":
      chain.toggleOrderedList().run();
      break;
    case "divider":
      chain.setHorizontalRule().run();
      break;
    default:
      chain.run();
  }
}

interface SlashMenuProps {
  menu: SlashMenuState;
  items: SlashCommandItem[];
  selectedIndex: number;
  onHoverIndex: (index: number) => void;
  onSelect: (cmd: SlashCommandItem) => void;
}

export function SlashMenu({
  menu,
  items,
  selectedIndex,
  onHoverIndex,
  onSelect,
}: SlashMenuProps) {
  if (!menu.open) return null;

  return (
    <div
      data-slash-palette="true"
      role="listbox"
      aria-label="Comandos editoriais"
      style={{ top: menu.top, left: menu.left }}
      className="absolute z-40 w-80 max-w-[calc(100%-1.5rem)] rounded-2xl border border-forest-200 bg-white/98 shadow-2xl backdrop-blur-md overflow-hidden"
    >
      <div className="flex items-center justify-between px-3.5 py-2 bg-cream-light border-b border-forest-100">
        <span className="text-[10px] font-bold uppercase tracking-[0.15em] text-forest-700">
          Blocos Editoriais
        </span>
        <span className="text-[10px] text-forest-500">
          ↑↓ navegar · Enter inserir · Esc sair
        </span>
      </div>

      <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
        {items.length === 0 ? (
          <div className="px-3 py-4 text-center text-xs text-forest-500">
            Nenhum bloco encontrado para &ldquo;/{menu.query}&rdquo;
          </div>
        ) : (
          items.map((cmd, idx) => {
            const Icon = cmd.icon;
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={cmd.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => onHoverIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(cmd);
                }}
                className={cn(
                  "w-full flex items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                  isSelected
                    ? "bg-champagne-100/85 text-ink"
                    : "text-forest-800 hover:bg-cream/70"
                )}
              >
                <div
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors mt-0.5",
                    isSelected
                      ? "bg-ink text-gold border-ink"
                      : "bg-cream-light text-forest-700 border-forest-100"
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink truncate">
                      {cmd.title}
                    </span>
                    {cmd.badge && (
                      <span className="text-[9px] font-semibold uppercase tracking-wider text-forest-500 shrink-0">
                        {cmd.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-forest-600/90 leading-snug line-clamp-1 mt-0.5">
                    {cmd.description}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
