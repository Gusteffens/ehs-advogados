"use client";

import { useRef, useState, useTransition } from "react";
import {
  BadgeCheck,
  CheckCircle2,
  Globe,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  UploadCloud,
  User as UserIcon,
  UserPlus,
  X,
} from "lucide-react";
import {
  upsertTeamAuthorProfile,
  type TeamAuthorEntry,
} from "@/app/actions/admin-authors";
import { useToast } from "@/components/admin/toast-provider";
import { Button } from "@/components/ui/button";
import {
  ACCEPTED_IMAGE_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
  MAX_IMAGE_UPLOAD_LABEL,
  uploadAdminImage,
} from "@/lib/admin/upload-client";
import { cn, getErrorMessage } from "@/lib/utils";

const AVATAR_ACCEPTED_TYPES = new Set<string>(ACCEPTED_IMAGE_TYPES);
const AVATAR_ACCEPT_ATTR = ACCEPTED_IMAGE_TYPES.join(",");

function slugifyClient(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

interface TeamDirectoryPanelProps {
  initialMembers: TeamAuthorEntry[];
}

export function TeamDirectoryPanel({
  initialMembers,
}: TeamDirectoryPanelProps) {
  const { toast } = useToast();
  const [members, setMembers] = useState<TeamAuthorEntry[]>(initialMembers);
  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialMembers[0]?.slug ?? "__new__"
  );
  const [isCreatingNew, setIsCreatingNew] = useState(
    initialMembers.length === 0
  );
  const [isPending, startTransition] = useTransition();

  const initialSelected = initialMembers[0] ?? null;
  const [authorId, setAuthorId] = useState<string>(
    initialSelected?.authorId ?? ""
  );
  const [slug, setSlug] = useState<string>(initialSelected?.slug ?? "");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [fullName, setFullName] = useState<string>(
    initialSelected?.full_name ?? ""
  );
  const [oab, setOab] = useState<string>(initialSelected?.oab ?? "");
  const [bio, setBio] = useState<string>(initialSelected?.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string>(
    initialSelected?.avatar_url ?? ""
  );
  const [fallbackImage, setFallbackImage] = useState<string>(
    initialSelected?.fallbackImage ?? ""
  );
  const [isSitePartner, setIsSitePartner] = useState<boolean>(
    initialSelected?.isSitePartner ?? false
  );
  const [specialties, setSpecialties] = useState<string[]>(
    initialSelected?.specialties ?? []
  );
  const [specialtyDraft, setSpecialtyDraft] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingAvatar, setIsDraggingAvatar] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState(0);
  const [avatarUploadError, setAvatarUploadError] = useState<string | null>(
    null
  );

  const selectMember = (member: TeamAuthorEntry) => {
    setIsCreatingNew(false);
    setSelectedSlug(member.slug);
    setAuthorId(member.authorId ?? "");
    setSlug(member.slug);
    setSlugManuallyEdited(true);
    setFullName(member.full_name);
    setOab(member.oab);
    setBio(member.bio);
    setAvatarUrl(member.avatar_url);
    setFallbackImage(member.fallbackImage);
    setIsSitePartner(member.isSitePartner);
    setSpecialties([...member.specialties]);
    setSpecialtyDraft("");
    setFormError(null);
    setAvatarUploadError(null);
  };

  const startNewMember = () => {
    setIsCreatingNew(true);
    setSelectedSlug("__new__");
    setAuthorId("");
    setSlug("");
    setSlugManuallyEdited(false);
    setFullName("");
    setOab("");
    setBio("");
    setAvatarUrl("");
    setFallbackImage("");
    setIsSitePartner(false);
    setSpecialties([]);
    setSpecialtyDraft("");
    setFormError(null);
    setAvatarUploadError(null);
  };

  const handleAvatarFile = async (file: File) => {
    setAvatarUploadError(null);

    if (!AVATAR_ACCEPTED_TYPES.has(file.type)) {
      const msg = "Formato inválido. Utilize JPEG, PNG, WebP, AVIF ou GIF.";
      setAvatarUploadError(msg);
      toast.error("Formato não suportado", msg);
      return;
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      const msg = `A foto deve ter no máximo ${MAX_IMAGE_UPLOAD_LABEL}.`;
      setAvatarUploadError(msg);
      toast.error("Arquivo muito grande", msg);
      return;
    }

    setIsUploadingAvatar(true);
    setAvatarUploadProgress(5);
    try {
      const res = await uploadAdminImage(file, "covers", (pct) => {
        setAvatarUploadProgress(Math.max(5, Math.min(100, Math.round(pct))));
      });

      if (!res.ok) {
        const msg = res.error || "Não foi possível enviar a foto do integrante.";
        setAvatarUploadError(msg);
        toast.error("Falha no upload da foto", msg);
        return;
      }

      setAvatarUploadProgress(100);
      setAvatarUrl(res.url);
      toast.success(
        "Foto enviada",
        "Clique em \"Salvar Alterações na Equipe\" para publicar em /equipe, Home e Blog."
      );
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "Erro ao enviar a foto do integrante.");
      setAvatarUploadError(msg);
      toast.error("Erro no upload", msg);
    } finally {
      setIsUploadingAvatar(false);
      setAvatarUploadProgress(0);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = "";
      }
    }
  };

  const handleAvatarInputChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (file) {
      void handleAvatarFile(file);
    }
  };

  const handleAvatarDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingAvatar(false);
    if (isPending || isUploadingAvatar) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      void handleAvatarFile(file);
    }
  };

  const handleResetAvatar = () => {
    setAvatarUploadError(null);
    setAvatarUrl("");
    if (avatarInputRef.current) {
      avatarInputRef.current.value = "";
    }
  };

  const handleAddSpecialty = () => {
    const cleaned = specialtyDraft.trim();
    if (!cleaned) return;
    if (specialties.includes(cleaned)) {
      setSpecialtyDraft("");
      return;
    }
    if (specialties.length >= 12) {
      toast.info(
        "Limite atingido",
        "Você pode adicionar até 12 especialidades por integrante."
      );
      return;
    }
    setSpecialties((prev) => [...prev, cleaned]);
    setSpecialtyDraft("");
  };

  const handleRemoveSpecialty = (target: string) => {
    setSpecialties((prev) => prev.filter((item) => item !== target));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const resolvedSlug = isCreatingNew
      ? slugifyClient(slug || fullName)
      : slug;

    if (!resolvedSlug || resolvedSlug.length < 2) {
      const msg = "Informe um nome ou identificador (slug) válido.";
      setFormError(msg);
      toast.error("Dados incompletos", msg);
      return;
    }

    startTransition(async () => {
      const result = await upsertTeamAuthorProfile({
        authorId: authorId || undefined,
        slug: resolvedSlug,
        full_name: fullName,
        oab: oab || null,
        bio: bio || null,
        specialties,
        avatar_url: avatarUrl || null,
      });

      if (!result.ok || !result.author) {
        const message =
          result.error || "Não foi possível salvar as alterações da equipe.";
        setFormError(message);
        toast.error("Erro ao salvar integrante", message);
        return;
      }

      const saved = result.author;
      const updatedEntry: TeamAuthorEntry = {
        authorId: saved.id,
        slug: saved.slug,
        full_name: saved.full_name,
        role: isSitePartner ? "Advogado(a)" : "Advogado(a)",
        oab: saved.oab ?? "",
        bio: saved.bio ?? "",
        specialties: saved.specialties ?? [],
        avatar_url: saved.avatar_url ?? "",
        fallbackImage:
          fallbackImage || saved.avatar_url || "/images/logo-ehs-monogram.png",
        email:
          members.find((m) => m.slug === saved.slug)?.email ??
          "ehs.escritorio@gmail.com",
        isSitePartner,
        inDatabase: true,
      };

      setMembers((prev) => {
        const idx = prev.findIndex(
          (item) =>
            item.slug === saved.slug ||
            (item.authorId && item.authorId === saved.id)
        );
        if (idx >= 0) {
          const existing = prev[idx];
          const merged: TeamAuthorEntry = {
            ...existing,
            ...updatedEntry,
            role: existing.role,
            email: existing.email,
            fallbackImage: existing.fallbackImage,
            isSitePartner: existing.isSitePartner,
          };
          const next = [...prev];
          next[idx] = merged;
          return next;
        }
        return [...prev, updatedEntry];
      });

      setIsCreatingNew(false);
      setSelectedSlug(saved.slug);
      setAuthorId(saved.id);
      setSlug(saved.slug);

      toast.success(
        "Equipe atualizada",
        `${saved.full_name} já está sincronizado em /equipe, Home e Blog.`
      );
    });
  };

  const previewPhoto = avatarUrl || fallbackImage;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
      {/* Left Roster: Chancery Editorial Partner Directory */}
      <aside className="rounded-2xl bg-white border border-forest-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-4 bg-ink text-cream border-b border-gold/25">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
            Diretório Unificado
          </p>
          <h2 className="font-display text-lg font-bold mt-0.5">
            Sócios & Advogados
          </h2>
          <p className="text-[11px] text-cream/70 mt-1">
            Alterações refletem automaticamente na Home, /equipe e Blog.
          </p>
        </div>

        <div className="p-2.5 space-y-1.5">
          {members.map((member) => {
            const isSelected = !isCreatingNew && selectedSlug === member.slug;
            const thumb = member.avatar_url || member.fallbackImage;

            return (
              <button
                key={member.slug}
                type="button"
                onClick={() => selectMember(member)}
                className={cn(
                  "w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all cursor-pointer border",
                  isSelected
                    ? "bg-ink text-cream border-gold/50 shadow-xs"
                    : "bg-transparent text-ink border-transparent hover:bg-cream hover:border-forest-200/70"
                )}
              >
                <div
                  className={cn(
                    "relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border flex items-center justify-center",
                    isSelected
                      ? "border-gold/50 bg-forest-900"
                      : "border-forest-200 bg-cream-light"
                  )}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={thumb}
                      alt={member.full_name}
                      className="h-full w-full object-cover object-top"
                    />
                  ) : (
                    <UserIcon className="h-4 w-4 text-forest-500" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-sm font-semibold truncate",
                      isSelected ? "text-cream" : "text-ink"
                    )}
                  >
                    {member.full_name}
                  </p>
                  <p
                    className={cn(
                      "text-[11px] truncate font-mono mt-0.5",
                      isSelected ? "text-gold/90" : "text-forest-600"
                    )}
                  >
                    {member.oab || member.role}
                  </p>
                </div>

                <span
                  title={
                    member.inDatabase
                      ? "Sincronizado no banco de dados"
                      : "Usando dados padrão do site"
                  }
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    member.inDatabase
                      ? "bg-emerald-500"
                      : isSelected
                        ? "bg-gold/60"
                        : "bg-forest-300"
                  )}
                />
              </button>
            );
          })}
        </div>

        <div className="p-2.5 pt-1 border-t border-forest-100">
          <button
            type="button"
            onClick={startNewMember}
            className={cn(
              "w-full flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold transition-all cursor-pointer border border-dashed",
              isCreatingNew
                ? "bg-champagne-50 text-ink border-gold-dark"
                : "text-forest-700 border-forest-300 hover:bg-cream hover:border-gold-dark hover:text-ink"
            )}
          >
            <UserPlus className="h-4 w-4 text-gold-dark" />
            Adicionar Novo Integrante
          </button>
        </div>
      </aside>

      {/* Right Editor Pane */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-forest-200/80 p-6 sm:p-7 shadow-xs space-y-6"
      >
        {/* Header preview */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-forest-100 pb-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-forest-200 bg-cream flex items-center justify-center">
              {previewPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewPhoto}
                  alt={fullName || "Foto do integrante"}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <UserIcon className="h-7 w-7 text-forest-500" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display text-xl font-bold text-ink truncate">
                  {fullName || "Novo Integrante da Equipe"}
                </h3>
                {!isCreatingNew && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                    <Globe className="h-3 w-3" />
                    Site + Blog
                  </span>
                )}
              </div>
              <p className="text-xs text-forest-600 mt-1 flex items-center gap-1.5">
                <BadgeCheck className="h-3.5 w-3.5 text-gold-dark shrink-0" />
                <span className="truncate">
                  {oab || "Informe o registro OAB do advogado"}
                </span>
              </p>
            </div>
          </div>

          {!isCreatingNew && slug && (
            <span className="inline-flex items-center rounded-xl bg-cream px-3 py-1.5 text-xs font-mono text-forest-700 border border-forest-200/70 shrink-0">
              {slug}
            </span>
          )}
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {formError}
          </div>
        )}

        {/* Name & OAB */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="team-member-name"
              className="block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700"
            >
              Nome Completo *
            </label>
            <input
              id="team-member-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => {
                const nextName = e.target.value;
                setFullName(nextName);
                if (isCreatingNew && !slugManuallyEdited) {
                  setSlug(slugifyClient(nextName));
                }
              }}
              placeholder="Ex.: Dra. Luíza Klein Haas"
              className="w-full rounded-xl border border-forest-200 bg-cream-light px-4 py-2.5 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-champagne-400/30"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="team-member-oab"
              className="block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700"
            >
              Registro OAB
            </label>
            <input
              id="team-member-oab"
              type="text"
              value={oab}
              onChange={(e) => setOab(e.target.value)}
              placeholder="Ex.: OAB/SC 65.939"
              className="w-full rounded-xl border border-forest-200 bg-cream-light px-4 py-2.5 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-champagne-400/30"
            />
          </div>
        </div>

        {/* Slug input when creating a new member */}
        {isCreatingNew && (
          <div className="space-y-1.5">
            <label
              htmlFor="team-member-slug"
              className="block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700"
            >
              Identificador (Slug) *
            </label>
            <input
              id="team-member-slug"
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugManuallyEdited(true);
                setSlug(e.target.value);
              }}
              placeholder="ex.: nome-sobrenome"
              className="w-full rounded-xl border border-forest-200 bg-cream-light px-4 py-2.5 text-sm font-mono text-ink placeholder:text-forest-400 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-champagne-400/30"
            />
            <p className="text-[11px] text-forest-500">
              Usado para vincular os artigos do blog e o cartão na página de
              equipe.
            </p>
          </div>
        )}

        {/* Drag-and-drop Photo Upload */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="team-member-avatar-upload"
              className="block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700"
            >
              Foto Oficial do Advogado
            </label>
            {avatarUrl && !isUploadingAvatar && (
              <button
                type="button"
                onClick={handleResetAvatar}
                disabled={isPending}
                className="inline-flex items-center gap-1 text-xs font-medium text-forest-700 hover:text-red-600 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {fallbackImage
                  ? "Restaurar foto padrão do site"
                  : "Remover foto"}
              </button>
            )}
          </div>

          <input
            ref={avatarInputRef}
            id="team-member-avatar-upload"
            type="file"
            accept={AVATAR_ACCEPT_ATTR}
            onChange={handleAvatarInputChange}
            disabled={isPending || isUploadingAvatar}
            className="hidden"
          />

          <div
            role="button"
            tabIndex={isPending || isUploadingAvatar ? -1 : 0}
            aria-label="Enviar foto do integrante da equipe"
            onClick={() => {
              if (!isPending && !isUploadingAvatar) {
                avatarInputRef.current?.click();
              }
            }}
            onKeyDown={(e) => {
              if (
                (e.key === "Enter" || e.key === " ") &&
                !isPending &&
                !isUploadingAvatar
              ) {
                e.preventDefault();
                avatarInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isPending && !isUploadingAvatar) {
                setIsDraggingAvatar(true);
              }
            }}
            onDragLeave={() => setIsDraggingAvatar(false)}
            onDrop={handleAvatarDrop}
            className={cn(
              "flex flex-col sm:flex-row items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition-all cursor-pointer",
              isDraggingAvatar
                ? "border-gold bg-champagne-50/80 scale-[1.005]"
                : "border-forest-200 bg-cream-light/70 hover:border-gold-dark/70 hover:bg-cream/60",
              (isPending || isUploadingAvatar) &&
                "opacity-80 pointer-events-none"
            )}
          >
            <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-forest-200 bg-white flex items-center justify-center shadow-2xs">
              {previewPhoto ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewPhoto}
                  alt={fullName || "Prévia da foto"}
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <UserIcon className="h-8 w-8 text-forest-400" />
              )}

              {isUploadingAvatar && (
                <div className="absolute inset-0 flex items-center justify-center bg-ink/70 text-gold">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 text-center sm:text-left space-y-1">
              {isUploadingAvatar ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-ink tabular-nums">
                    Enviando foto... {avatarUploadProgress}%
                  </p>
                  <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-forest-100 mx-auto sm:mx-0">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-gold-dark via-gold to-forest-700 transition-all duration-200"
                      style={{ width: `${avatarUploadProgress}%` }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                    {previewPhoto ? (
                      <ImagePlus className="h-4 w-4 text-gold-dark" />
                    ) : (
                      <UploadCloud className="h-4 w-4 text-gold-dark" />
                    )}
                    <span>
                      {avatarUrl
                        ? "Foto personalizada ativa — arraste ou clique para trocar"
                        : "Arraste uma nova foto ou clique para substituir a foto padrão"}
                    </span>
                  </div>
                  <p className="text-[11px] text-forest-600/80">
                    JPEG, PNG, WebP ou AVIF · Até {MAX_IMAGE_UPLOAD_LABEL} ·
                    Retrato vertical (3:4) ou quadrado recomendado
                  </p>
                </>
              )}
            </div>
          </div>

          {avatarUploadError && (
            <p className="text-xs text-red-600" role="alert">
              {avatarUploadError}
            </p>
          )}
        </div>

        {/* Bio */}
        <div className="space-y-1.5">
          <label
            htmlFor="team-member-bio"
            className="block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700"
          >
            Biografia Profissional
          </label>
          <textarea
            id="team-member-bio"
            rows={4}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Apresentação exibida nos cartões da Home, página /equipe e assinatura dos artigos..."
            className="w-full rounded-xl border border-forest-200 bg-cream-light px-4 py-3 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-champagne-400/30 leading-relaxed"
          />
          <p className="text-[11px] text-forest-500 text-right">
            {bio.length} / 1500 caracteres
          </p>
        </div>

        {/* Specialties */}
        <div className="space-y-2.5">
          <label
            htmlFor="team-member-specialty-input"
            className="block text-xs font-semibold uppercase tracking-[0.12em] text-forest-700"
          >
            Áreas de Especialidade
          </label>

          <div className="flex gap-2">
            <input
              id="team-member-specialty-input"
              type="text"
              value={specialtyDraft}
              onChange={(e) => setSpecialtyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSpecialty();
                }
              }}
              placeholder="Ex.: Direito do Agronegócio"
              className="flex-1 rounded-xl border border-forest-200 bg-cream-light px-4 py-2.5 text-sm text-ink placeholder:text-forest-400 focus:border-gold-dark focus:outline-none focus:ring-2 focus:ring-champagne-400/30"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddSpecialty}
              className="h-auto px-4"
            >
              <Plus className="h-4 w-4" />
              Adicionar
            </Button>
          </div>

          {specialties.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {specialties.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1.5 rounded-full border border-champagne-300 bg-champagne-50 px-3 py-1 text-xs font-medium text-ink"
                >
                  {item}
                  <button
                    type="button"
                    onClick={() => handleRemoveSpecialty(item)}
                    aria-label={`Remover ${item}`}
                    className="text-forest-600 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-forest-100">
          <p className="text-xs text-forest-600 flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-gold-dark shrink-0" />
            Publicação imediata em /equipe, Home e artigos do Blog.
          </p>

          <Button
            type="submit"
            variant="secondary"
            size="md"
            disabled={isPending || isUploadingAvatar}
            className="bg-ink text-gold hover:bg-primary hover:text-gold shrink-0"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Salvando...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                {isCreatingNew
                  ? "Cadastrar na Equipe"
                  : "Salvar Alterações na Equipe"}
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}
