"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { SITE_CONFIG, TEAM_IMAGES } from "@/lib/site-config";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBlogActionRatelimit } from "@/lib/upstash";
import type { Author } from "@/types/database";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const authorProfileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Informe o nome completo (mínimo 2 caracteres).")
    .max(120, "Nome muito longo."),
  oab: z
    .string()
    .trim()
    .max(80, "Registro OAB muito longo.")
    .optional()
    .or(z.literal("")),
  bio: z
    .string()
    .trim()
    .max(1500, "Biografia deve ter no máximo 1500 caracteres.")
    .optional()
    .or(z.literal("")),
  specialties: z
    .array(z.string().trim().min(1).max(60))
    .max(12, "Informe no máximo 12 especialidades.")
    .optional(),
  avatar_url: z
    .string()
    .trim()
    .max(500, "URL do avatar muito longa.")
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("/") ||
        val.startsWith("https://") ||
        val.startsWith("http://"),
      "Informe uma URL válida (https://...) ou caminho local (/images/...)."
    )
    .optional()
    .or(z.literal("")),
});

export type UpdateAuthorProfileInput = z.infer<typeof authorProfileSchema>;

export interface UpdateAuthorProfileResult {
  ok: boolean;
  error?: string;
  author?: Author;
}

function slugifyName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

async function resolveSessionAuthor(session: {
  userId: string;
  name: string | null;
  email: string | null;
}): Promise<{ author: Author | null; adminUserId: string | null; adminAuthorId: string | null }> {
  const supabase = createAdminClient();
  let adminUserId: string | null = null;
  let adminAuthorId: string | null = null;
  let resolvedEmail = session.email?.trim().toLowerCase() ?? null;
  let resolvedName = session.name?.trim() ?? null;

  // 1. If session.userId is a UUID in admin_users, check admin_users.author_id first
  if (UUID_REGEX.test(session.userId)) {
    try {
      const { data: adminUser } = await supabase
        .from("admin_users")
        .select("id, author_id, email, name")
        .eq("id", session.userId)
        .maybeSingle();

      if (adminUser) {
        adminUserId = adminUser.id;
        adminAuthorId = adminUser.author_id;
        resolvedEmail = resolvedEmail || adminUser.email?.trim().toLowerCase() || null;
        resolvedName = resolvedName || adminUser.name?.trim() || null;

        if (adminUser.author_id) {
          const { data: linkedAuthor } = await supabase
            .from("authors")
            .select("*")
            .eq("id", adminUser.author_id)
            .maybeSingle();

          if (linkedAuthor) {
            return {
              author: linkedAuthor as Author,
              adminUserId,
              adminAuthorId,
            };
          }
        }
      }
    } catch {
      // admin_users table may not exist yet before migration 004
    }
  }

  // 2. Direct id match in authors (legacy or seeded id === userId)
  const { data: directAuthor } = await supabase
    .from("authors")
    .select("*")
    .eq("id", session.userId)
    .maybeSingle();

  if (directAuthor) {
    return { author: directAuthor as Author, adminUserId, adminAuthorId };
  }

  // 3. Fallback: match by normalized email (via SITE_CONFIG.team) or slug candidates
  const candidateSlugs: string[] = [];
  if (resolvedEmail) {
    const teamMatch = SITE_CONFIG.team.find(
      (member) => member.email.trim().toLowerCase() === resolvedEmail
    );
    if (teamMatch?.slug) {
      candidateSlugs.push(teamMatch.slug);
    }
    const emailLocal = slugifyName(resolvedEmail.split("@")[0] ?? "");
    if (emailLocal) {
      candidateSlugs.push(emailLocal);
    }
  }
  if (resolvedName) {
    const nameSlug = slugifyName(resolvedName);
    if (nameSlug) {
      candidateSlugs.push(nameSlug);
    }
  }

  const uniqueSlugs = Array.from(new Set(candidateSlugs));
  if (uniqueSlugs.length > 0) {
    const { data: matchedAuthors } = await supabase
      .from("authors")
      .select("*")
      .in("slug", uniqueSlugs);

    if (matchedAuthors && matchedAuthors.length > 0) {
      // Respect priority order of uniqueSlugs
      for (const candidateSlug of uniqueSlugs) {
        const hit = matchedAuthors.find((row) => row.slug === candidateSlug);
        if (hit) {
          return { author: hit as Author, adminUserId, adminAuthorId };
        }
      }
    }
  }

  return { author: null, adminUserId, adminAuthorId };
}

export async function getMyAuthorProfile(): Promise<Author | null> {
  const session = await requireAdmin();
  try {
    const { author } = await resolveSessionAuthor(session);
    return author;
  } catch {
    return null;
  }
}

export async function updateMyAuthorProfile(
  rawInput: UpdateAuthorProfileInput
): Promise<UpdateAuthorProfileResult> {
  const session = await requireAdmin();

  const ratelimit = getBlogActionRatelimit();
  if (ratelimit) {
    try {
      const { success } = await ratelimit.limit(`author-profile:${session.userId}`);
      if (!success) {
        return {
          ok: false,
          error:
            "Muitas atualizações em sequência. Aguarde alguns segundos e tente novamente.",
        };
      }
    } catch (err) {
      console.error("Falha ao verificar rate limit de perfil de autor:", err);
    }
  }

  const parsed = authorProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || "Dados inválidos.",
    };
  }

  const { full_name, oab, bio, specialties, avatar_url } = parsed.data;
  const cleanedSpecialties = (specialties ?? [])
    .map((item) => item.trim())
    .filter(Boolean);

  const supabase = createAdminClient();

  let resolved: Awaited<ReturnType<typeof resolveSessionAuthor>>;
  try {
    resolved = await resolveSessionAuthor(session);
  } catch (err) {
    console.error("Failed to resolve author profile:", err);
    return { ok: false, error: "Erro ao consultar perfil de autor no banco." };
  }

  const { author: existing, adminUserId, adminAuthorId } = resolved;

  if (existing) {
    const { data: updated, error: updateError } = await supabase
      .from("authors")
      .update({
        full_name,
        oab: oab || null,
        bio: bio || null,
        specialties: cleanedSpecialties.length > 0 ? cleanedSpecialties : null,
        avatar_url: avatar_url || null,
      })
      .eq("id", existing.id)
      .select("*")
      .single();

    if (updateError) {
      console.error("Failed to update author profile:", updateError.message);
      return { ok: false, error: "Não foi possível salvar o perfil de autor." };
    }

    // Persist author_id link on admin_users if missing or outdated
    if (adminUserId && adminAuthorId !== existing.id) {
      try {
        await supabase
          .from("admin_users")
          .update({ author_id: existing.id })
          .eq("id", adminUserId);
      } catch {
        // Non-blocking link sync
      }
    }

    revalidatePath("/admin/perfil");
    revalidatePath("/blog");
    revalidatePath("/equipe");
    revalidatePath("/");

    return { ok: true, author: updated };
  }

  const baseSlug = slugifyName(full_name) || `autor-${session.userId.slice(-6)}`;
  const { data: slugConflict } = await supabase
    .from("authors")
    .select("id")
    .eq("slug", baseSlug)
    .maybeSingle();

  const finalSlug = slugConflict
    ? `${baseSlug}-${session.userId.slice(-5).toLowerCase()}`
    : baseSlug;

  const { data: inserted, error: insertError } = await supabase
    .from("authors")
    .insert({
      id: session.userId,
      full_name,
      slug: finalSlug,
      oab: oab || null,
      bio: bio || null,
      specialties: cleanedSpecialties.length > 0 ? cleanedSpecialties : null,
      avatar_url: avatar_url || null,
    })
    .select("*")
    .single();

  if (insertError) {
    console.error("Failed to create author profile:", insertError.message);
    return { ok: false, error: "Não foi possível criar o perfil de autor." };
  }

  // Persist author_id link on admin_users so future lookups stay bound to this row
  if (adminUserId) {
    try {
      await supabase
        .from("admin_users")
        .update({ author_id: inserted.id })
        .eq("id", adminUserId);
    } catch {
      // Non-blocking link sync
    }
  }

  revalidatePath("/admin/perfil");
  revalidatePath("/blog");
  revalidatePath("/equipe");
  revalidatePath("/");

  return { ok: true, author: inserted };
}

export interface TeamAuthorEntry {
  authorId: string | null;
  slug: string;
  full_name: string;
  role: string;
  oab: string;
  bio: string;
  specialties: string[];
  avatar_url: string;
  fallbackImage: string;
  email: string;
  isSitePartner: boolean;
  inDatabase: boolean;
}

const INSTITUTIONAL_SLUGS = new Set(["escritorio-ehs"]);

function normalizeNameForMatch(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^(dr\.?|dra\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildFallbackTeamEntries(): TeamAuthorEntry[] {
  return SITE_CONFIG.team.map((member) => ({
    authorId: null,
    slug: member.slug,
    full_name: member.name,
    role: member.role,
    oab: member.oab,
    bio: member.bio,
    specialties: [...member.specialties],
    avatar_url: "",
    fallbackImage: TEAM_IMAGES[member.slug] || member.image,
    email: member.email,
    isSitePartner: true,
    inDatabase: false,
  }));
}

export async function listAllTeamAuthors(): Promise<TeamAuthorEntry[]> {
  await requireAdmin();

  let dbAuthors: Author[] = [];
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("authors")
      .select("*")
      .order("full_name", { ascending: true });

    if (error || !data) {
      return buildFallbackTeamEntries();
    }

    dbAuthors = data as Author[];
  } catch {
    return buildFallbackTeamEntries();
  }

  const matchedIds = new Set<string>();

  const siteEntries: TeamAuthorEntry[] = SITE_CONFIG.team.map((member) => {
    const normalizedMemberName = normalizeNameForMatch(member.name);
    const match =
      dbAuthors.find(
        (row) => row.slug.trim().toLowerCase() === member.slug.toLowerCase()
      ) ??
      dbAuthors.find(
        (row) => normalizeNameForMatch(row.full_name) === normalizedMemberName
      );

    if (match) {
      matchedIds.add(match.id);
    }

    const dbSpecialties = (match?.specialties ?? [])
      .map((item) => item.trim())
      .filter(Boolean);

    return {
      authorId: match?.id ?? null,
      slug: match?.slug?.trim() || member.slug,
      full_name: match?.full_name?.trim() || member.name,
      role: member.role,
      oab: match?.oab?.trim() || member.oab,
      bio: match?.bio?.trim() || member.bio,
      specialties:
        dbSpecialties.length > 0 ? dbSpecialties : [...member.specialties],
      avatar_url: match?.avatar_url?.trim() || "",
      fallbackImage: TEAM_IMAGES[member.slug] || member.image,
      email: member.email,
      isSitePartner: true,
      inDatabase: Boolean(match),
    };
  });

  const extraEntries: TeamAuthorEntry[] = dbAuthors
    .filter(
      (row) =>
        !matchedIds.has(row.id) &&
        !INSTITUTIONAL_SLUGS.has(row.slug.trim().toLowerCase())
    )
    .map((row) => ({
      authorId: row.id,
      slug: row.slug,
      full_name: row.full_name,
      role: "Advogado(a)",
      oab: row.oab?.trim() || "",
      bio: row.bio?.trim() || "",
      specialties: (row.specialties ?? []).map((s) => s.trim()).filter(Boolean),
      avatar_url: row.avatar_url?.trim() || "",
      fallbackImage: TEAM_IMAGES[row.slug] || "/images/logo-ehs-monogram.png",
      email: SITE_CONFIG.contact.email,
      isSitePartner: false,
      inDatabase: true,
    }));

  return [...siteEntries, ...extraEntries];
}

const upsertTeamAuthorSchema = z.object({
  authorId: z.string().trim().max(120).optional().or(z.literal("")),
  slug: z
    .string()
    .trim()
    .min(2, "Informe um slug válido (mínimo 2 caracteres).")
    .max(80, "Slug muito longo."),
  full_name: z
    .string()
    .trim()
    .min(2, "Informe o nome completo (mínimo 2 caracteres).")
    .max(120, "Nome muito longo."),
  oab: z
    .string()
    .trim()
    .max(80, "Registro OAB muito longo.")
    .nullable()
    .optional()
    .or(z.literal("")),
  bio: z
    .string()
    .trim()
    .max(1500, "Biografia deve ter no máximo 1500 caracteres.")
    .nullable()
    .optional()
    .or(z.literal("")),
  specialties: z
    .array(z.string().trim().min(1).max(60))
    .max(12, "Informe no máximo 12 especialidades.")
    .optional(),
  avatar_url: z
    .string()
    .trim()
    .max(500, "URL do avatar muito longa.")
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("/") ||
        val.startsWith("https://") ||
        val.startsWith("http://"),
      "Informe uma URL válida (https://...) ou caminho local (/images/...)."
    )
    .nullable()
    .optional()
    .or(z.literal("")),
});

export interface UpsertTeamAuthorInput {
  authorId?: string;
  slug: string;
  full_name: string;
  oab?: string | null;
  bio?: string | null;
  specialties?: string[];
  avatar_url?: string | null;
}

export async function upsertTeamAuthorProfile(
  rawInput: UpsertTeamAuthorInput
): Promise<UpdateAuthorProfileResult> {
  const session = await requireAdmin();

  const ratelimit = getBlogActionRatelimit();
  if (ratelimit) {
    try {
      const { success } = await ratelimit.limit(
        `team-author-upsert:${session.userId}`
      );
      if (!success) {
        return {
          ok: false,
          error:
            "Muitas atualizações em sequência. Aguarde alguns segundos e tente novamente.",
        };
      }
    } catch (err) {
      console.error("Falha ao verificar rate limit de equipe:", err);
    }
  }

  const parsed = upsertTeamAuthorSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || "Dados inválidos.",
    };
  }

  const { authorId, full_name, oab, bio, specialties, avatar_url } = parsed.data;
  const normalizedSlug = slugifyName(parsed.data.slug);
  if (!normalizedSlug || normalizedSlug.length < 2) {
    return { ok: false, error: "Informe um identificador (slug) válido." };
  }

  const cleanedSpecialties = (specialties ?? [])
    .map((item) => item.trim())
    .filter(Boolean);

  const payload = {
    full_name,
    oab: oab?.trim() || null,
    bio: bio?.trim() || null,
    specialties: cleanedSpecialties.length > 0 ? cleanedSpecialties : null,
    avatar_url: avatar_url?.trim() || null,
  };

  const supabase = createAdminClient();

  try {
    let targetId = authorId?.trim() || null;

    if (!targetId) {
      const { data: existingBySlug } = await supabase
        .from("authors")
        .select("id")
        .eq("slug", normalizedSlug)
        .maybeSingle();

      if (existingBySlug?.id) {
        targetId = existingBySlug.id;
      }
    }

    if (targetId) {
      const { data: updated, error: updateError } = await supabase
        .from("authors")
        .update(payload)
        .eq("id", targetId)
        .select("*")
        .single();

      if (updateError || !updated) {
        console.error("Failed to update team author:", updateError?.message);
        return {
          ok: false,
          error: "Não foi possível salvar as alterações deste integrante.",
        };
      }

      revalidatePath("/equipe");
      revalidatePath("/");
      revalidatePath("/blog");
      revalidatePath("/admin/perfil");

      return { ok: true, author: updated as Author };
    }

    const { data: inserted, error: insertError } = await supabase
      .from("authors")
      .insert({
        id: crypto.randomUUID(),
        slug: normalizedSlug,
        ...payload,
      })
      .select("*")
      .single();

    if (insertError || !inserted) {
      console.error("Failed to insert team author:", insertError?.message);
      return {
        ok: false,
        error: "Não foi possível cadastrar este integrante no banco de dados.",
      };
    }

    revalidatePath("/equipe");
    revalidatePath("/");
    revalidatePath("/blog");
    revalidatePath("/admin/perfil");

    return { ok: true, author: inserted as Author };
  } catch (err) {
    console.error("Unexpected error upserting team author:", err);
    return {
      ok: false,
      error: "Erro inesperado ao salvar integrante da equipe.",
    };
  }
}
