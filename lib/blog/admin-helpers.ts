import "server-only";

import { revalidatePath, updateTag } from "next/cache";
import slugify from "slugify";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBlogActionRatelimit } from "@/lib/upstash";

export type AdminSupabaseClient = ReturnType<typeof createAdminClient>;

export const STORAGE_BUCKET = "blog-covers";

export const uuidSchema = z.string().uuid("Identificador inválido.");
export const uuidListSchema = z
  .array(uuidSchema)
  .min(1, "Selecione ao menos um artigo.")
  .max(100, "Limite de 100 artigos por operação em lote.");

export const postStatusSchema = z.enum(["draft", "published"]);

export const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : ""),
    z.string().max(max)
  );

export const coverImageUrlSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : ""),
  z
    .string()
    .max(2048)
    .refine(
      (val) =>
        val === "" ||
        val.startsWith("https://") ||
        val.startsWith("http://") ||
        val.startsWith("/"),
      "URL de imagem de capa inválida."
    )
);

export const postFormSchema = z.object({
  title: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : ""),
    z.string().min(1, "O título é obrigatório.").max(300, "Título muito longo.")
  ),
  slug: optionalTrimmedString(200),
  content: z.preprocess(
    (value) => (typeof value === "string" ? value : ""),
    z.string().max(200_000, "Conteúdo excede o limite permitido.")
  ),
  excerpt: optionalTrimmedString(1000),
  category_id: optionalTrimmedString(100),
  status: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() ? value.trim() : "draft",
    postStatusSchema
  ),
  cover_image_url: coverImageUrlSchema,
  author_id: optionalTrimmedString(100),
  published_at: optionalTrimmedString(64),
  tags: optionalTrimmedString(1000),
});

export const categoryFormSchema = z.object({
  name: z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : ""),
    z
      .string()
      .min(2, "O nome da categoria deve ter pelo menos 2 caracteres.")
      .max(80, "Nome da categoria muito longo.")
  ),
  slug: optionalTrimmedString(100),
  color_hex: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() ? value.trim() : "#E8D49A",
    z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, "Cor hexadecimal inválida (ex.: #E8D49A).")
  ),
  description: optionalTrimmedString(300),
});

export const categoryIdSchema = z
  .string()
  .trim()
  .min(1, "Categoria inválida.")
  .max(100);

export async function checkBlogActionRatelimit(
  userId: string
): Promise<string | null> {
  const ratelimit = getBlogActionRatelimit();
  if (!ratelimit) return null;

  try {
    const result = await ratelimit.limit(`blog_action_${userId}`);
    if (!result.success) {
      return "Muitas operações em sequência. Aguarde um instante e tente novamente.";
    }
    return null;
  } catch (error) {
    console.error("Falha ao consultar rate limit do blog:", error);
    return null;
  }
}

export interface RevalidateBlogPathsOptions {
  slugs?: Array<string | null | undefined>;
  postId?: string;
  includePublic?: boolean;
  includeAdmin?: boolean;
  includeCategories?: boolean;
  extraPaths?: string[];
}

export function revalidateBlogPaths(
  options: RevalidateBlogPathsOptions = {}
): void {
  const {
    slugs = [],
    postId,
    includePublic = true,
    includeAdmin = true,
    includeCategories = false,
    extraPaths = [],
  } = options;

  try {
    if (includeCategories) {
      updateTag("blog-categories");
    }
    if (includePublic || includeCategories) {
      updateTag("blog-posts");
    }
  } catch {
    // Ignore outside request context
  }

  if (includePublic) {
    revalidatePath("/");
    revalidatePath("/blog");
    revalidatePath("/sitemap.xml");

    const uniqueSlugs = new Set(slugs.filter((s): s is string => Boolean(s)));
    for (const slug of uniqueSlugs) {
      revalidatePath(`/blog/${slug}`);
    }
  }

  if (includeAdmin) {
    revalidatePath("/admin");
    revalidatePath("/admin/posts");
    if (postId) {
      revalidatePath(`/admin/posts/${postId}`);
    }
  }

  if (includeCategories) {
    revalidatePath("/blog");
    revalidatePath("/admin/categorias");
  }

  for (const path of extraPaths) {
    revalidatePath(path);
  }
}

export function normalizeSlug(source: string): string {
  return (
    slugify(source, {
      lower: true,
      strict: true,
      locale: "pt",
    }) || `artigo-${Date.now()}`
  );
}

export function normalizeCategorySlug(source: string): string {
  return slugify(source, {
    lower: true,
    strict: true,
    locale: "pt",
  });
}

export function parseOptionalIsoDate(
  raw: string | null | undefined
): string | null {
  if (!raw || !raw.trim()) return null;
  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function parseTagsInput(raw: string | null | undefined): string[] | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (Array.isArray(parsed)) {
        return Array.from(
          new Set(
            parsed
              .filter((t): t is string => typeof t === "string")
              .map((t) => t.trim())
              .filter(Boolean)
              .slice(0, 15)
          )
        );
      }
    } catch {
      // Fallback to comma split
    }
  }

  return Array.from(
    new Set(
      trimmed
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 15)
    )
  );
}

export function extractStoragePathFromPublicUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${STORAGE_BUCKET}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + marker.length).split("?")[0];
  if (!rawPath) return null;
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
}

export async function cleanupUnusedCoverImages(
  supabase: AdminSupabaseClient,
  urls: Array<string | null | undefined>
): Promise<void> {
  const uniqueUrls = Array.from(
    new Set(urls.filter((u): u is string => Boolean(u)))
  );
  if (uniqueUrls.length === 0) return;

  try {
    const pathsToRemove: string[] = [];

    for (const url of uniqueUrls) {
      const storagePath = extractStoragePathFromPublicUrl(url);
      if (!storagePath) continue;

      // Verify no remaining post still references this exact cover image
      const { count, error: countError } = await supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .eq("cover_image_url", url);

      if (!countError && (count ?? 0) === 0) {
        pathsToRemove.push(storagePath);
      }
    }

    if (pathsToRemove.length > 0) {
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(pathsToRemove);
      if (error) {
        console.warn("Storage cover cleanup warning:", error.message);
      }
    }
  } catch (error) {
    console.warn("Best-effort cover cleanup failed:", error);
  }
}

export function extractInlineContentImagePaths(
  html: string | null | undefined
): Set<string> {
  const paths = new Set<string>();
  if (!html) return paths;

  const regex = new RegExp(
    `/storage/v1/object/public/${STORAGE_BUCKET}/(content/[^"'\\s<>?]+)`,
    "gi"
  );
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    const rawPath = match[1];
    if (!rawPath) continue;
    try {
      paths.add(decodeURIComponent(rawPath));
    } catch {
      paths.add(rawPath);
    }
  }

  return paths;
}

export async function cleanupUnusedContentImages(
  supabase: AdminSupabaseClient,
  storagePaths: Iterable<string>
): Promise<void> {
  const uniquePaths = Array.from(new Set(storagePaths)).filter((p) =>
    p.startsWith("content/")
  );
  if (uniquePaths.length === 0) return;

  try {
    const pathsToRemove: string[] = [];

    for (const storagePath of uniquePaths) {
      // Verify no remaining post still references this inline content image
      const { count, error: countError } = await supabase
        .from("posts")
        .select("id", { count: "exact", head: true })
        .ilike("content", `%/${STORAGE_BUCKET}/${storagePath}%`);

      if (!countError && (count ?? 0) === 0) {
        pathsToRemove.push(storagePath);
      }
    }

    if (pathsToRemove.length > 0) {
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove(pathsToRemove);
      if (error) {
        console.warn("Storage inline image cleanup warning:", error.message);
      }
    }
  } catch (error) {
    console.warn("Best-effort inline image cleanup failed:", error);
  }
}

export async function recordBlogSlugRedirect(
  supabase: AdminSupabaseClient,
  oldSlug: string,
  newSlug: string
): Promise<void> {
  if (!oldSlug || !newSlug || oldSlug === newSlug) return;

  try {
    const { error } = await supabase.from("blog_redirects").upsert(
      {
        old_slug: oldSlug,
        new_slug: newSlug,
      },
      { onConflict: "old_slug" }
    );

    if (error) {
      const msg = error.message.toLowerCase();
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        msg.includes("does not exist") ||
        msg.includes("could not find the table")
      ) {
        return;
      }
      console.warn("Best-effort slug redirect upsert warning:", error.message);
    }
  } catch (error) {
    console.warn("Best-effort slug redirect upsert failed:", error);
  }
}

export async function syncPostTagsIfSupported(
  supabase: AdminSupabaseClient,
  postId: string,
  tagNames: string[] | null
): Promise<void> {
  if (tagNames === null) return;

  // tags/post_tags tables may or may not exist depending on deployed migrations
  const untyped = supabase as unknown as {
    from: (table: string) => {
      upsert: (
        rows: Array<Record<string, unknown>>,
        opts?: Record<string, unknown>
      ) => {
        select: (cols: string) => Promise<{
          data: Array<{ id: string; slug: string }> | null;
          error: { message: string } | null;
        }>;
      };
      delete: () => {
        eq: (
          col: string,
          val: string
        ) => Promise<{ error: { message: string } | null }>;
      };
      insert: (
        rows: Array<Record<string, unknown>>
      ) => Promise<{ error: { message: string } | null }>;
    };
  };

  try {
    const { error: deleteError } = await untyped
      .from("post_tags")
      .delete()
      .eq("post_id", postId);
    if (deleteError) {
      return; // Table likely does not exist yet
    }

    if (tagNames.length === 0) return;

    const tagPayload = tagNames
      .map((name) => ({
        name,
        slug: slugify(name, { lower: true, strict: true, locale: "pt" }),
      }))
      .filter((t) => Boolean(t.slug));

    if (tagPayload.length === 0) return;

    const { data: upsertedTags, error: upsertError } = await untyped
      .from("tags")
      .upsert(tagPayload, { onConflict: "slug" })
      .select("id, slug");

    if (upsertError || !upsertedTags || upsertedTags.length === 0) return;

    await untyped.from("post_tags").insert(
      upsertedTags.map((tag) => ({
        post_id: postId,
        tag_id: tag.id,
      }))
    );
  } catch {
    // Gracefully ignore when tags schema is absent
  }
}

export async function getUniquePostSlug(
  supabase: AdminSupabaseClient,
  preferredSource: string,
  excludePostId?: string
): Promise<string> {
  const baseSlug = normalizeSlug(preferredSource);

  let query = supabase
    .from("posts")
    .select("id, slug")
    .or(`slug.eq.${baseSlug},slug.like.${baseSlug}-%`);

  if (excludePostId) {
    query = query.neq("id", excludePostId);
  }

  const { data, error } = await query;

  if (error) {
    console.error("Failed to check slug uniqueness:", error);
    throw new Error("Não foi possível gerar um link único para o artigo.");
  }

  const existingSlugs = new Set((data ?? []).map((post) => post.slug));

  if (!existingSlugs.has(baseSlug)) {
    return baseSlug;
  }

  let suffix = 2;
  let candidate = `${baseSlug}-${suffix}`;

  while (existingSlugs.has(candidate)) {
    suffix += 1;
    candidate = `${baseSlug}-${suffix}`;
  }

  return candidate;
}

export async function resolveAuthorId(
  supabase: AdminSupabaseClient,
  formAuthorId: string,
  sessionUserId: string
): Promise<string | null> {
  if (formAuthorId) {
    return formAuthorId;
  }

  try {
    const { data: adminUser } = await supabase
      .from("admin_users")
      .select("author_id")
      .eq("id", sessionUserId)
      .maybeSingle();

    if (adminUser?.author_id) {
      return adminUser.author_id;
    }
  } catch {
    // Gracefully fall back if admin_users or author_id is unavailable
  }

  const { data: bySession } = await supabase
    .from("authors")
    .select("id")
    .eq("id", sessionUserId)
    .maybeSingle();

  if (bySession?.id) {
    return bySession.id;
  }

  const { data: first } = await supabase
    .from("authors")
    .select("id")
    .order("full_name")
    .limit(1)
    .maybeSingle();

  return first?.id ?? null;
}
