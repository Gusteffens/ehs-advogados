"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  MessageCircle,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { WhatsAppLink } from "@/components/tracking/whatsapp-link";
import { SITE_CONFIG } from "@/lib/site-config";
import { cn } from "@/lib/utils";

type VerificationResult =
  | {
      status: "verified";
      channelType: "phone" | "email" | "domain" | "cnpj";
      label: string;
      detail: string;
      matchedValue: string;
    }
  | {
      status: "unrecognized";
      detectedKind: "phone" | "email" | "cnpj" | "unknown";
      rawInput: string;
    };

const OFFICIAL_DOMAINS = ["erlohaas.com.br", "ehsadvogados.com.br"] as const;

function stripDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Normaliza números brasileiros removendo caracteres não numéricos,
 * prefixo internacional +55 (quando presente) e zero à esquerda do DDD.
 */
function normalizeBrazilPhone(value: string): string {
  let digits = stripDigits(value);

  // Remove prefixo internacional 0055 ou 55 quando o número tem DDD + telefone (12 ou 13 dígitos)
  if (digits.startsWith("0055") && digits.length >= 14) {
    digits = digits.slice(4);
  } else if (
    digits.startsWith("55") &&
    (digits.length === 12 || digits.length === 13)
  ) {
    digits = digits.slice(2);
  }

  // Remove zero à esquerda do DDD (ex.: 049984001053 -> 49984001053)
  if (
    digits.startsWith("0") &&
    (digits.length === 11 || digits.length === 12)
  ) {
    digits = digits.slice(1);
  }

  return digits;
}

interface OfficialPhoneEntry {
  normalized: string;
  label: string;
  display: string;
}

function buildOfficialPhones(): OfficialPhoneEntry[] {
  const entries: OfficialPhoneEntry[] = [];
  const seen = new Set<string>();

  const addPhone = (raw: string | undefined, label: string, display: string) => {
    if (!raw) return;
    const normalized = normalizeBrazilPhone(raw);
    if (!normalized) return;

    const variants = [normalized];
    // Celular BR com 11 dígitos (DDD + 9 + 8 dígitos): aceitar também variante de 10 dígitos exibida pelo WhatsApp Business
    if (normalized.length === 11 && normalized[2] === "9") {
      variants.push(`${normalized.slice(0, 2)}${normalized.slice(3)}`);
    } else if (normalized.length === 10 && /^[6-9]/.test(normalized[2] ?? "")) {
      variants.push(`${normalized.slice(0, 2)}9${normalized.slice(2)}`);
    }

    for (const variant of variants) {
      if (seen.has(variant)) continue;
      seen.add(variant);
      entries.push({ normalized: variant, label, display });
    }
  };

  addPhone(
    SITE_CONFIG.contact.whatsapp,
    "WhatsApp Oficial do Escritório",
    SITE_CONFIG.contact.whatsappDisplay
  );
  addPhone(
    SITE_CONFIG.contact.phone,
    "Telefone / WhatsApp Oficial do Escritório",
    SITE_CONFIG.contact.whatsappDisplay
  );
  addPhone(
    SITE_CONFIG.contact.secondaryPhone,
    "Telefone Oficial do Escritório",
    SITE_CONFIG.contact.secondaryPhoneDisplay
  );

  // Compatível com eventuais contatos individuais na equipe
  for (const member of SITE_CONFIG.team) {
    const maybeMember = member as typeof member & {
      whatsapp?: string;
      phone?: string;
    };
    if (maybeMember.whatsapp) {
      addPhone(
        maybeMember.whatsapp,
        `WhatsApp Oficial — ${member.name}`,
        maybeMember.whatsapp
      );
    }
    if (maybeMember.phone) {
      addPhone(
        maybeMember.phone,
        `Telefone Oficial — ${member.name}`,
        maybeMember.phone
      );
    }
  }

  return entries;
}

const OFFICIAL_PHONES = buildOfficialPhones();
const OFFICIAL_CNPJ_DIGITS = stripDigits(SITE_CONFIG.cnpj);

function verifyChannelInput(rawInput: string): VerificationResult | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // 1. E-mail (contém @)
  if (trimmed.includes("@")) {
    const cleanedEmail = trimmed.replace(/^mailto:/i, "").trim().toLowerCase();
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(cleanedEmail)) {
      return {
        status: "unrecognized",
        detectedKind: "email",
        rawInput: trimmed,
      };
    }

    if (cleanedEmail === SITE_CONFIG.contact.email.toLowerCase()) {
      return {
        status: "verified",
        channelType: "email",
        label: "E-mail Institucional Oficial do Escritório",
        detail:
          "Endereço eletrônico principal utilizado para atendimento e recebimento de documentos.",
        matchedValue: SITE_CONFIG.contact.email,
      };
    }

    const matchedMember = SITE_CONFIG.team.find(
      (member) => member.email.toLowerCase() === cleanedEmail
    );
    if (matchedMember) {
      return {
        status: "verified",
        channelType: "email",
        label: `E-mail Profissional — ${matchedMember.name}`,
        detail: `${matchedMember.role} · ${matchedMember.oab}`,
        matchedValue: matchedMember.email,
      };
    }

    const domain = cleanedEmail.split("@")[1] ?? "";
    if (
      OFFICIAL_DOMAINS.includes(domain as (typeof OFFICIAL_DOMAINS)[number])
    ) {
      return {
        status: "verified",
        channelType: "domain",
        label: `Domínio Institucional Oficial (@${domain})`,
        detail:
          "Este endereço pertence ao domínio oficial do escritório, embora não seja um e-mail individual listado na página da equipe. Em caso de pedido financeiro, confirme sempre pelo WhatsApp oficial.",
        matchedValue: cleanedEmail,
      };
    }

    return {
      status: "unrecognized",
      detectedKind: "email",
      rawInput: trimmed,
    };
  }

  const digits = stripDigits(trimmed);

  // 2. CNPJ (14 dígitos ou padrão de CNPJ com barra)
  if (digits.length === 14 && OFFICIAL_CNPJ_DIGITS) {
    if (digits === OFFICIAL_CNPJ_DIGITS) {
      return {
        status: "verified",
        channelType: "cnpj",
        label: `CNPJ Oficial — ${SITE_CONFIG.legalName}`,
        detail: `Registro institucional ativo · ${SITE_CONFIG.oab}`,
        matchedValue: SITE_CONFIG.cnpj,
      };
    }

    return {
      status: "unrecognized",
      detectedKind: "cnpj",
      rawInput: trimmed,
    };
  }

  // 3. Telefone / WhatsApp
  if (digits.length >= 8) {
    const normalizedPhone = normalizeBrazilPhone(trimmed);
    const matchedPhone = OFFICIAL_PHONES.find(
      (entry) => entry.normalized === normalizedPhone
    );

    if (matchedPhone) {
      return {
        status: "verified",
        channelType: "phone",
        label: matchedPhone.label,
        detail:
          "Número autorizado para comunicação oficial com clientes em horário comercial (8h às 18h).",
        matchedValue: matchedPhone.display,
      };
    }

    return {
      status: "unrecognized",
      detectedKind: "phone",
      rawInput: trimmed,
    };
  }

  return {
    status: "unrecognized",
    detectedKind: "unknown",
    rawInput: trimmed,
  };
}

function shouldAutoVerify(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;
  if (trimmed.includes("@")) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(
      trimmed.replace(/^mailto:/i, "").trim()
    );
  }
  const digits = stripDigits(trimmed);
  return digits.length >= 10;
}

export function ChannelVerifier() {
  const [input, setInput] = useState("");
  const [forceCheck, setForceCheck] = useState(false);

  const result = useMemo<VerificationResult | null>(() => {
    if (!input.trim()) return null;
    if (!forceCheck && !shouldAutoVerify(input)) return null;
    return verifyChannelInput(input);
  }, [input, forceCheck]);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!input.trim()) return;
    setForceCheck(true);
  };

  const handleClear = () => {
    setInput("");
    setForceCheck(false);
  };

  const confirmWhatsAppHref = useMemo(() => {
    const cleaned = input.trim();
    const message = cleaned
      ? `Olá, recebi um contato de "${cleaned}" em nome do escritório e gostaria de confirmar se é um canal oficial da EHS Advocacia.`
      : "Olá, gostaria de confirmar se um contato que recebi é oficial da EHS Advocacia.";
    return `${SITE_CONFIG.contact.whatsapp}?text=${encodeURIComponent(message)}`;
  }, [input]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-forest-200/80 bg-white shadow-xl shadow-forest-900/8">
      {/* Top editorial gold hairline */}
      <div
        className="h-1 w-full bg-gradient-to-r from-forest-900 via-gold to-forest-900"
        aria-hidden="true"
      />

      <div className="p-6 sm:p-8 lg:p-10">
        {/* Header */}
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <span className="mb-2 inline-flex items-center gap-2 font-body text-xs font-semibold uppercase tracking-[0.2em] text-gold-dark">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Verificador Antifraude em Tempo Real
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight text-ink">
              Alguém entrou em contato em nome do escritório?
            </h2>
            <p className="mt-2 max-w-2xl text-sm sm:text-base leading-relaxed text-forest-600">
              Cole ou digite abaixo o <strong>telefone/WhatsApp</strong>,{" "}
              <strong>e-mail</strong> ou <strong>CNPJ</strong> que entrou em
              contato com você para verificar instantaneamente se pertence à{" "}
              {SITE_CONFIG.legalName}.
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          <label
            htmlFor="channel-verifier-input"
            className="sr-only"
          >
            Telefone, WhatsApp, e-mail ou CNPJ para verificação
          </label>

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-forest-400"
                aria-hidden="true"
              />
              <input
                id="channel-verifier-input"
                type="text"
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setForceCheck(false);
                }}
                placeholder="Ex.: (49) 98400-1053, advogado@erlohaas.com.br ou CNPJ"
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-xl border border-forest-200 bg-cream-light/60 py-3.5 pl-11 pr-10 text-sm sm:text-base text-ink placeholder:text-forest-400 transition-all focus:border-gold-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/40"
              />
              {input && (
                <button
                  type="button"
                  onClick={handleClear}
                  aria-label="Limpar campo de verificação"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-forest-400 transition-colors hover:bg-forest-100 hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="submit"
              className={cn(
                buttonVariants({ variant: "primary", size: "lg" }),
                "shrink-0 cursor-pointer text-sm sm:text-base"
              )}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Verificar canal
            </button>
          </div>

          <p className="text-xs text-forest-500">
            Aceita números com ou sem DDD/+55, endereços de e-mail ou CNPJ. A
            consulta é local e nenhum dado digitado é armazenado.
          </p>
        </form>

        {/* Result Area */}
        <div className="mt-6" aria-live="polite" aria-atomic="true">
          {result?.status === "verified" && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-300 border-l-4 border-l-emerald-600 bg-emerald-50/90 p-5 sm:p-6 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                  <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-emerald-800">
                    Verificação positiva
                  </p>
                  <h3 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-emerald-950">
                    Canal Oficial Confirmado — Erlo, Haas &amp; Steffens
                  </h3>

                  <div className="mt-3 inline-flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white/90 px-3.5 py-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                      {result.label}
                    </span>
                    <span className="text-emerald-300" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-xs sm:text-sm font-semibold text-ink">
                      {result.matchedValue}
                    </span>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-emerald-900/90">
                    {result.detail}
                  </p>
                </div>
              </div>
            </div>
          )}

          {result?.status === "unrecognized" && (
            <div
              role="alert"
              className="rounded-2xl border border-red-300 border-l-4 border-l-red-700 bg-red-50/95 p-5 sm:p-6 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-700 text-white shadow-sm">
                  <ShieldAlert className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-red-700">
                    Alerta de segurança
                  </p>
                  <h3 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-red-950">
                    Atenção: Canal NÃO reconhecido
                  </h3>
                  <p className="mt-2 text-sm sm:text-[0.95rem] leading-relaxed text-red-950/90">
                    O dado informado (
                    <span className="font-mono font-semibold break-all">
                      {result.rawInput}
                    </span>
                    ) <strong>não corresponde</strong> a nenhum telefone,
                    WhatsApp, e-mail ou CNPJ oficial da{" "}
                    {SITE_CONFIG.legalName}. Criminosos utilizam fotos de
                    advogados e dados reais de processos para aplicar o golpe do
                    falso advogado.
                  </p>
                  <p className="mt-2 text-sm font-semibold text-red-900">
                    Não faça Pix, transferências, nem compartilhe códigos ou a
                    tela do celular. Confirme diretamente conosco pelo WhatsApp
                    oficial:
                  </p>

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                    <WhatsAppLink
                      href={confirmWhatsAppHref}
                      page="/seguranca"
                      placement="seguranca-verifier-alert-cta"
                      label="Confirmar contato suspeito no WhatsApp oficial"
                      className={cn(
                        buttonVariants({ variant: "secondary", size: "md" }),
                        "no-underline"
                      )}
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      Confirmar no WhatsApp oficial ({SITE_CONFIG.contact.whatsappDisplay})
                    </WhatsAppLink>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
