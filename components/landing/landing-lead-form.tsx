"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  MessageCircle,
  RotateCcw,
} from "lucide-react";
import { submitLandingLead } from "@/app/actions/landing-leads";
import { Button, buttonVariants } from "@/components/ui/button";
import { captureAttribution, getStoredAttribution } from "@/lib/attribution";
import { trackContactLead, trackWhatsAppClick } from "@/lib/tracking";
import { cn } from "@/lib/utils";

export interface TriageStepOption {
  label: string;
  description?: string;
}

export interface TriageStepConfig {
  id: string;
  question: string;
  helper?: string;
  summaryLabel: string;
  options: readonly (string | TriageStepOption)[];
}

export interface LandingLeadFormProps {
  sourcePage: "/penal" | "/proagro";
  defaultSubject: string;
  subjectLabel?: string;
  subjectOptions?: readonly string[];
  triageSteps?: readonly TriageStepConfig[];
  triageSubjectPrefix?: string;
  triageStep3Title?: string;
  triageStep3Helper?: string;
  nameLabel?: string;
  namePlaceholder?: string;
  phoneLabel?: string;
  phonePlaceholder?: string;
  showEmailField?: boolean;
  messageLabel?: string;
  messagePlaceholder?: string;
  messageOptional?: boolean;
  submitLabel?: string;
  submitVariant?: "primary" | "secondary";
  privacyNote?: string;
  trackingPlacement: string;
  trackingLabel: string;
}

function normalizeOption(option: string | TriageStepOption): TriageStepOption {
  return typeof option === "string" ? { label: option } : option;
}

export function LandingLeadForm({
  sourcePage,
  defaultSubject,
  subjectLabel = "Assunto",
  subjectOptions,
  triageSteps,
  triageSubjectPrefix,
  triageStep3Title = "Informe seus dados para continuar",
  triageStep3Helper = "Registramos seu resumo com sigilo e já abrimos o WhatsApp pronto para o atendimento.",
  nameLabel = "Nome completo",
  namePlaceholder = "Como podemos chamar você?",
  phoneLabel = "Telefone / WhatsApp",
  phonePlaceholder = "(49) 99999-9999",
  showEmailField = false,
  messageLabel = "Mensagem",
  messagePlaceholder = "Descreva brevemente a situação, sem incluir documentos ou dados sensíveis.",
  messageOptional,
  submitLabel = "Enviar e abrir WhatsApp",
  submitVariant = "secondary",
  privacyNote = "Sua solicitação é registrada com sigilo pela equipe EHS Advocacia e abre o WhatsApp com a mensagem preenchida.",
  trackingPlacement,
  trackingLabel,
}: LandingLeadFormProps) {
  const hasTriage = Boolean(triageSteps && triageSteps.length > 0);
  const totalSteps = hasTriage ? triageSteps!.length + 1 : 1;
  const isMessageOptional = messageOptional ?? hasTriage;

  const [currentStep, setCurrentStep] = useState(0);
  const [triageAnswers, setTriageAnswers] = useState<Record<string, string>>(
    {}
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState(
    subjectOptions && subjectOptions.length > 0
      ? subjectOptions[0]
      : defaultSubject
  );
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    whatsappUrl: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    captureAttribution();
  }, []);

  const handleSelectOption = (stepId: string, optionLabel: string) => {
    setError(null);
    setTriageAnswers((prev) => ({ ...prev, [stepId]: optionLabel }));
    setCurrentStep((prev) => Math.min(prev + 1, totalSteps - 1));
  };

  const handleBack = () => {
    setError(null);
    setCurrentStep((prev) => Math.max(0, prev - 1));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setError(null);
    setSubmitting(true);

    try {
      const stored = getStoredAttribution();
      const attribution =
        Object.keys(stored).length > 0 ? stored : captureAttribution();

      let finalSubject = subjectOptions ? subject : defaultSubject;
      let finalMessage = message.trim();

      if (hasTriage && triageSteps) {
        const firstAnswer = triageAnswers[triageSteps[0].id];
        if (firstAnswer) {
          finalSubject = triageSubjectPrefix
            ? `${triageSubjectPrefix} — ${firstAnswer}`
            : firstAnswer;
        }

        const summaryLines = triageSteps
          .map((step) => {
            const answer = triageAnswers[step.id];
            return answer ? `${step.summaryLabel}: ${answer}` : null;
          })
          .filter(Boolean) as string[];

        if (finalMessage) {
          summaryLines.push(`${messageLabel}: ${finalMessage}`);
        }

        finalMessage = summaryLines.join("\n");
      }

      const result = await submitLandingLead({
        name,
        phone,
        email: showEmailField ? email : undefined,
        subject: finalSubject,
        message: finalMessage,
        sourcePage,
        utm_source: attribution.utm_source,
        utm_medium: attribution.utm_medium,
        utm_campaign: attribution.utm_campaign,
        gclid: attribution.gclid,
        fbclid: attribution.fbclid,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      const eventId =
        result.leadId ??
        (typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `lp-${Date.now()}`);

      trackContactLead(eventId, finalSubject);
      trackWhatsAppClick({
        page: sourcePage,
        placement: trackingPlacement,
        label:
          hasTriage || subjectOptions
            ? `${trackingLabel} (${finalSubject})`
            : trackingLabel,
      });

      setSubmitted({
        whatsappUrl: result.whatsappUrl,
        name: name.trim(),
      });

      // Attempt to open WhatsApp immediately; confirmation card remains as fallback if popup is blocked
      window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
    } catch {
      setError(
        "Não foi possível enviar sua solicitação. Verifique sua conexão e tente novamente."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmitted(null);
    setError(null);
    setCurrentStep(0);
    setTriageAnswers({});
    setName("");
    setPhone("");
    setEmail("");
    setMessage("");
    setSubject(
      subjectOptions && subjectOptions.length > 0
        ? subjectOptions[0]
        : defaultSubject
    );
  };

  if (submitted) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-2xl bg-white border border-forest-200 p-7 sm:p-9 shadow-lg shadow-forest-900/5 space-y-6"
      >
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-forest-900 text-gold">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-block font-body text-xs font-semibold uppercase tracking-[0.18em] text-gold-dark mb-1">
              Solicitação registrada
            </span>
            <h3 className="font-display text-2xl font-bold text-ink leading-snug">
              Recebemos seus dados, {submitted.name}
            </h3>
            <p className="mt-2 text-sm text-forest-600 leading-relaxed">
              Seu contato já está registrado com nossa equipe. Caso o WhatsApp
              não tenha aberto automaticamente no seu navegador, clique no botão
              abaixo para continuar o atendimento agora.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <a
            href={submitted.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              trackWhatsAppClick({
                page: sourcePage,
                placement: `${trackingPlacement}-fallback`,
                label: `${trackingLabel} (Botão Fallback)`,
              })
            }
            className={cn(
              buttonVariants({ variant: "secondary", size: "lg" }),
              "flex-1 no-underline text-base"
            )}
          >
            <MessageCircle className="h-4 w-4" />
            Abrir WhatsApp agora
            <ArrowRight className="h-4 w-4" />
          </a>

          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={handleReset}
            className="text-forest-600 hover:text-ink"
          >
            <RotateCcw className="h-4 w-4" />
            Enviar nova mensagem
          </Button>
        </div>
      </div>
    );
  }

  const activeTriageStep =
    hasTriage && triageSteps && currentStep < triageSteps.length
      ? triageSteps[currentStep]
      : null;

  return (
    <div
      id="whatsapp-contact-form"
      className="rounded-2xl bg-white border border-forest-100 p-6 sm:p-8 shadow-lg shadow-forest-900/5"
    >
      {/* ── Crisp Progress Indicator (3-Step Triage) ── */}
      {hasTriage && (
        <div className="mb-6 pb-5 border-b border-forest-100">
          <div className="flex items-center justify-between gap-3 mb-2.5">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-gold-dark">
              Passo {currentStep + 1} de {totalSteps}
            </span>
            <span className="text-xs font-medium text-forest-500">
              {currentStep < totalSteps - 1
                ? "Triagem rápida"
                : "Seus dados de contato"}
            </span>
          </div>

          <div
            className="grid gap-2"
            style={{
              gridTemplateColumns: `repeat(${totalSteps}, minmax(0, 1fr))`,
            }}
            role="progressbar"
            aria-valuenow={currentStep + 1}
            aria-valuemin={1}
            aria-valuemax={totalSteps}
            aria-label={`Passo ${currentStep + 1} de ${totalSteps}`}
          >
            {Array.from({ length: totalSteps }).map((_, idx) => {
              const isCompleted = idx < currentStep;
              const isCurrent = idx === currentStep;
              return (
                <div
                  key={idx}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300",
                    isCompleted
                      ? "bg-forest-900"
                      : isCurrent
                        ? "bg-gold-dark"
                        : "bg-forest-100"
                  )}
                />
              );
            })}
          </div>
        </div>
      )}

      {/* ── Step 1 & Step 2: Interactive Triage Options ── */}
      {activeTriageStep ? (
        <div className="space-y-6">
          <div>
            <h3 className="font-display text-2xl sm:text-[1.65rem] font-bold text-ink leading-snug">
              {activeTriageStep.question}
            </h3>
            {activeTriageStep.helper && (
              <p className="mt-1.5 text-sm text-forest-600 leading-relaxed">
                {activeTriageStep.helper}
              </p>
            )}
          </div>

          <div
            className={cn(
              "grid grid-cols-1 gap-3",
              activeTriageStep.options.length === 4 && "sm:grid-cols-2"
            )}
          >
            {activeTriageStep.options.map((rawOption) => {
              const option = normalizeOption(rawOption);
              const isSelected =
                triageAnswers[activeTriageStep.id] === option.label;

              return (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    handleSelectOption(activeTriageStep.id, option.label)
                  }
                  className={cn(
                    "group relative flex items-start justify-between gap-3 rounded-xl border p-4 text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2",
                    isSelected
                      ? "border-forest-900 bg-forest-900 text-cream shadow-md shadow-forest-900/15"
                      : "border-forest-200/90 bg-cream-light/50 text-ink hover:border-gold-dark hover:bg-champagne-50/70 hover:shadow-sm"
                  )}
                >
                  <div className="min-w-0">
                    <span
                      className={cn(
                        "block font-body text-sm sm:text-[0.95rem] font-semibold leading-snug",
                        isSelected ? "text-cream" : "text-ink"
                      )}
                    >
                      {option.label}
                    </span>
                    {option.description && (
                      <span
                        className={cn(
                          "mt-1 block text-xs leading-relaxed",
                          isSelected ? "text-cream/80" : "text-forest-600"
                        )}
                      >
                        {option.description}
                      </span>
                    )}
                  </div>

                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all",
                      isSelected
                        ? "border-gold bg-gold text-ink"
                        : "border-forest-300 bg-white text-forest-400 group-hover:border-gold-dark group-hover:text-gold-dark"
                    )}
                  >
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          {currentStep > 0 && (
            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleBack}
                className="text-forest-600 hover:text-ink cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Button>

              {triageAnswers[activeTriageStep.id] && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    setCurrentStep((prev) =>
                      Math.min(prev + 1, totalSteps - 1)
                    )
                  }
                  className="cursor-pointer"
                >
                  Continuar
                  <ArrowRight className="h-4 w-4" />
                </Button>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ── Step 3 (or Classic Single-Step Form) ── */
        <form onSubmit={handleSubmit} className="space-y-5">
          {hasTriage && triageSteps && (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-2xl font-bold text-ink leading-snug">
                  {triageStep3Title}
                </h3>
                {triageStep3Helper && (
                  <p className="mt-1 text-sm text-forest-600 leading-relaxed">
                    {triageStep3Helper}
                  </p>
                )}
              </div>

              {/* Selected Triage Summary */}
              <div className="rounded-xl border border-champagne-300/80 bg-champagne-50/60 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-gold-dark">
                    Resumo selecionado
                  </span>
                  <button
                    type="button"
                    onClick={handleBack}
                    className="text-xs font-semibold text-forest-700 underline underline-offset-2 hover:text-ink cursor-pointer"
                  >
                    Alterar
                  </button>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs sm:text-sm">
                  {triageSteps.map((step) => (
                    <div key={step.id} className="min-w-0">
                      <dt className="inline text-forest-600">
                        {step.summaryLabel}:{" "}
                      </dt>
                      <dd className="inline font-semibold text-ink">
                        {triageAnswers[step.id]}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex flex-col gap-2">
              <label
                htmlFor="lp-contact-name"
                className="text-xs font-bold uppercase tracking-wider text-forest-900"
              >
                {nameLabel}
              </label>
              <input
                id="lp-contact-name"
                name="name"
                type="text"
                autoComplete="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={namePlaceholder}
                disabled={submitting}
                className="w-full rounded-xl border border-forest-200 bg-cream-light/50 px-4 py-3 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/40 transition-all disabled:opacity-60"
              />
            </div>

            <div className="flex flex-col gap-2">
              <label
                htmlFor="lp-contact-phone"
                className="text-xs font-bold uppercase tracking-wider text-forest-900"
              >
                {phoneLabel}
              </label>
              <input
                id="lp-contact-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={phonePlaceholder}
                disabled={submitting}
                className="w-full rounded-xl border border-forest-200 bg-cream-light/50 px-4 py-3 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/40 transition-all disabled:opacity-60"
              />
            </div>

            {!hasTriage && subjectOptions && subjectOptions.length > 0 && (
              <div
                className={cn(
                  "flex flex-col gap-2",
                  !showEmailField && "sm:col-span-2"
                )}
              >
                <label
                  htmlFor="lp-contact-subject"
                  className="text-xs font-bold uppercase tracking-wider text-forest-900"
                >
                  {subjectLabel}
                </label>
                <select
                  id="lp-contact-subject"
                  name="subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  disabled={submitting}
                  className="w-full rounded-xl border border-forest-200 bg-cream-light/50 px-4 py-3 text-sm text-ink focus:border-gold-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/40 transition-all disabled:opacity-60"
                >
                  {subjectOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {showEmailField && (
              <div
                className={cn(
                  "flex flex-col gap-2",
                  (hasTriage || !subjectOptions || subjectOptions.length === 0) &&
                    "sm:col-span-2"
                )}
              >
                <label
                  htmlFor="lp-contact-email"
                  className="text-xs font-bold uppercase tracking-wider text-forest-900"
                >
                  E-mail{" "}
                  <span className="font-normal text-forest-400">(opcional)</span>
                </label>
                <input
                  id="lp-contact-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  disabled={submitting}
                  className="w-full rounded-xl border border-forest-200 bg-cream-light/50 px-4 py-3 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/40 transition-all disabled:opacity-60"
                />
              </div>
            )}

            <div className="sm:col-span-2 flex flex-col gap-2">
              <label
                htmlFor="lp-contact-message"
                className="text-xs font-bold uppercase tracking-wider text-forest-900"
              >
                {messageLabel}{" "}
                {isMessageOptional && (
                  <span className="font-normal text-forest-400">(opcional)</span>
                )}
              </label>
              <textarea
                id="lp-contact-message"
                name="message"
                rows={hasTriage ? 3 : 5}
                maxLength={1000}
                required={!isMessageOptional}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={messagePlaceholder}
                disabled={submitting}
                className={cn(
                  "w-full rounded-xl border border-forest-200 bg-cream-light/50 px-4 py-3 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:bg-white focus:outline-none focus:ring-2 focus:ring-gold/40 transition-all resize-y disabled:opacity-60",
                  hasTriage ? "min-h-[96px]" : "min-h-[130px]"
                )}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="sm:col-span-2 flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <div className="sm:col-span-2 pt-1">
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3">
                {hasTriage && (
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleBack}
                    disabled={submitting}
                    className="sm:w-auto border-forest-200 text-forest-700 hover:bg-forest-50 hover:text-ink cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Voltar
                  </Button>
                )}

                <Button
                  variant={submitVariant}
                  size="lg"
                  type="submit"
                  disabled={submitting}
                  className="group flex-1 text-base cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Registrando solicitação...
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-4 w-4" />
                      {submitLabel}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </>
                  )}
                </Button>
              </div>
              <p className="mt-3 text-xs text-forest-600 leading-relaxed">
                {privacyNote}
              </p>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
