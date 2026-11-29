"use server";

import { requireAdmin } from "@/lib/auth";
import {
  checkBlogActionRatelimit,
  cleanupUnusedContentImages,
  cleanupUnusedCoverImages,
  extractInlineContentImagePaths,
  getUniquePostSlug,
  normalizeSlug,
  parseOptionalIsoDate,
  parseTagsInput,
  postFormSchema,
  postStatusSchema,
  recordBlogSlugRedirect,
  resolveAuthorId,
  revalidateBlogPaths,
  syncPostTagsIfSupported,
  uuidListSchema,
  uuidSchema,
} from "@/lib/blog/admin-helpers";
import { sanitizeBlogHtml } from "@/lib/sanitize-blog-html";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateReadingTime } from "@/lib/utils";
import type {
  BlogActionResult,
  BulkActionResult,
  CategoryActionResult,
  PostStatus,
} from "@/types/blog";
import {
  createCategory as createCategoryAction,
  deleteCategory as deleteCategoryAction,
  updateCategory as updateCategoryAction,
  type UpdateCategoryInput,
} from "./blog-categories";

export async function createPost(
  formData: FormData
): Promise<BlogActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const parsed = postFormSchema.safeParse({
    title: formData.get("title"),
    slug: formData.get("slug"),
    content: formData.get("content"),
    excerpt: formData.get("excerpt"),
    category_id: formData.get("category_id"),
    status: formData.get("status"),
    cover_image_url: formData.get("cover_image_url"),
    author_id: formData.get("author_id"),
    published_at: formData.get("published_at"),
    tags: formData.get("tags"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dados do artigo inválidos.",
    };
  }

  try {
    const supabase = createAdminClient();
    const sanitizedContent = sanitizeBlogHtml(parsed.data.content);
    const reading_time_min = calculateReadingTime(sanitizedContent);
    const author_id = await resolveAuthorId(
      supabase,
      parsed.data.author_id,
      userId
    );
    const slug = await getUniquePostSlug(
      supabase,
      parsed.data.slug || parsed.data.title
    );

    const customPublishedAt = parseOptionalIsoDate(parsed.data.published_at);
    const published_at =
      customPublishedAt ??
      (parsed.data.status === "published" ? new Date().toISOString() : null);

    const { data: inserted, error } = await supabase
      .from("posts")
      .insert({
        title: parsed.data.title,
        slug,
        content: sanitizedContent,
        excerpt: parsed.data.excerpt || null,
        category_id: parsed.data.category_id || null,
        status: parsed.data.status,
        cover_image_url: parsed.data.cover_image_url || null,
        author_id,
        reading_time_min,
        published_at,
      })
      .select("id, slug, published_at, updated_at")
      .single();

    if (error || !inserted) {
      console.error("Failed to create post:", error);
      return {
        ok: false,
        error: "Não foi possível criar o artigo. Tente novamente.",
      };
    }

    const rawTags = formData.get("tags");
    if (typeof rawTags === "string") {
      await syncPostTagsIfSupported(
        supabase,
        inserted.id,
        parseTagsInput(rawTags)
      );
    }

    revalidateBlogPaths({ slugs: [inserted.slug] });

    return {
      ok: true,
      id: inserted.id,
      slug: inserted.slug,
      published_at: inserted.published_at,
      updated_at: inserted.updated_at,
    };
  } catch (err) {
    console.error("createPost exception:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Não foi possível criar o artigo.",
    };
  }
}

export async function updatePost(
  id: string,
  formData: FormData
): Promise<BlogActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) {
    return { ok: false, error: "Identificador do artigo inválido." };
  }

  const parsed = postFormSchema.safeParse({
    title: formData.get("title"),
    slug: formData.get("slug"),
    content: formData.get("content"),
    excerpt: formData.get("excerpt"),
    category_id: formData.get("category_id"),
    status: formData.get("status"),
    cover_image_url: formData.get("cover_image_url"),
    author_id: formData.get("author_id"),
    published_at: formData.get("published_at"),
    tags: formData.get("tags"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dados do artigo inválidos.",
    };
  }

  try {
    const supabase = createAdminClient();
    const { data: existingPost, error: existingError } = await supabase
      .from("posts")
      .select("slug, status, published_at, cover_image_url, content")
      .eq("id", idParsed.data)
      .maybeSingle();

    if (existingError || !existingPost) {
      console.error("Failed to load existing post for update:", existingError);
      return { ok: false, error: "Artigo não encontrado." };
    }

    const sanitizedContent = sanitizeBlogHtml(parsed.data.content);
    const reading_time_min = calculateReadingTime(sanitizedContent);
    const author_id = await resolveAuthorId(
      supabase,
      parsed.data.author_id,
      userId
    );

    let nextSlug = existingPost.slug;
    if (parsed.data.slug) {
      const normalizedRequested = normalizeSlug(parsed.data.slug);
      if (normalizedRequested !== existingPost.slug) {
        nextSlug = await getUniquePostSlug(
          supabase,
          normalizedRequested,
          idParsed.data
        );
      }
    }

    const customPublishedAt = parseOptionalIsoDate(parsed.data.published_at);
    // Preserve original published_at when reverting to draft or republishing
    const published_at =
      customPublishedAt ??
      (parsed.data.status === "published"
        ? (existingPost.published_at ?? new Date().toISOString())
        : existingPost.published_at);

    const nextCoverUrl = parsed.data.cover_image_url || null;
    const nowIso = new Date().toISOString();

    const { error } = await supabase
      .from("posts")
      .update({
        title: parsed.data.title,
        slug: nextSlug,
        content: sanitizedContent,
        excerpt: parsed.data.excerpt || null,
        category_id: parsed.data.category_id || null,
        status: parsed.data.status,
        cover_image_url: nextCoverUrl,
        author_id,
        reading_time_min,
        updated_at: nowIso,
        published_at,
      })
      .eq("id", idParsed.data);

    if (error) {
      console.error("Failed to update post:", error);
      return {
        ok: false,
        error: "Não foi possível atualizar o artigo. Tente novamente.",
      };
    }

    const rawTags = formData.get("tags");
    if (typeof rawTags === "string") {
      await syncPostTagsIfSupported(
        supabase,
        idParsed.data,
        parseTagsInput(rawTags)
      );
    }

    // Record automatic 301 slug redirect when a published post changes its slug
    if (existingPost.status === "published" && existingPost.slug !== nextSlug) {
      await recordBlogSlugRedirect(supabase, existingPost.slug, nextSlug);
    }

    // Best-effort cleanup of replaced/removed cover image
    if (
      existingPost.cover_image_url &&
      existingPost.cover_image_url !== nextCoverUrl
    ) {
      void cleanupUnusedCoverImages(supabase, [existingPost.cover_image_url]);
    }

    // Best-effort cleanup of removed inline content images
    const previousContentImages = extractInlineContentImagePaths(
      existingPost.content
    );
    if (previousContentImages.size > 0) {
      const nextContentImages = extractInlineContentImagePaths(sanitizedContent);
      const removedContentImages = Array.from(previousContentImages).filter(
        (path) => !nextContentImages.has(path)
      );
      if (removedContentImages.length > 0) {
        void cleanupUnusedContentImages(supabase, removedContentImages);
      }
    }

    revalidateBlogPaths({
      slugs: [existingPost.slug, nextSlug],
      postId: idParsed.data,
    });

    return {
      ok: true,
      id: idParsed.data,
      slug: nextSlug,
      published_at,
      updated_at: nowIso,
    };
  } catch (err) {
    console.error("updatePost exception:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o artigo.",
    };
  }
}

export async function togglePostStatus(
  id: string,
  status: PostStatus
): Promise<BlogActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) {
    return { ok: false, error: "Identificador do artigo inválido." };
  }

  const statusParsed = postStatusSchema.safeParse(status);
  if (!statusParsed.success) {
    return { ok: false, error: "Status inválido." };
  }

  const supabase = createAdminClient();
  const { data: existingPost, error: loadError } = await supabase
    .from("posts")
    .select("slug, published_at")
    .eq("id", idParsed.data)
    .maybeSingle();

  if (loadError || !existingPost) {
    return { ok: false, error: "Artigo não encontrado." };
  }

  // Preserve original published_at when reverting to draft or republishing
  const nextPublishedAt =
    statusParsed.data === "published"
      ? (existingPost.published_at ?? new Date().toISOString())
      : existingPost.published_at;

  const nowIso = new Date().toISOString();

  const { error } = await supabase
    .from("posts")
    .update({
      status: statusParsed.data,
      published_at: nextPublishedAt,
      updated_at: nowIso,
    })
    .eq("id", idParsed.data);

  if (error) {
    console.error("Failed to toggle post status:", error);
    return { ok: false, error: "Não foi possível alterar o status do artigo." };
  }

  revalidateBlogPaths({
    slugs: [existingPost.slug],
    postId: idParsed.data,
  });

  return {
    ok: true,
    id: idParsed.data,
    slug: existingPost.slug,
    published_at: nextPublishedAt,
    updated_at: nowIso,
  };
}

export async function bulkUpdatePostsStatus(
  ids: string[],
  status: PostStatus
): Promise<BulkActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const idsParsed = uuidListSchema.safeParse(ids);
  if (!idsParsed.success) {
    return {
      ok: false,
      error: idsParsed.error.issues[0]?.message ?? "Artigos inválidos.",
    };
  }

  const statusParsed = postStatusSchema.safeParse(status);
  if (!statusParsed.success) {
    return { ok: false, error: "Status inválido." };
  }

  const supabase = createAdminClient();
  const { data: existingPosts, error: fetchError } = await supabase
    .from("posts")
    .select("id, slug, published_at")
    .in("id", idsParsed.data);

  if (fetchError) {
    console.error("Failed to fetch posts for bulk status update:", fetchError);
    return { ok: false, error: "Não foi possível localizar os artigos." };
  }

  const nowIso = new Date().toISOString();
  const targetRows = existingPosts ?? [];

  if (statusParsed.data === "draft") {
    // Preserve published_at on all rows when reverting to draft
    const { error } = await supabase
      .from("posts")
      .update({ status: "draft", updated_at: nowIso })
      .in("id", idsParsed.data);

    if (error) {
      console.error("Failed bulk draft update:", error);
      return { ok: false, error: "Falha ao mover artigos para rascunho." };
    }
  } else {
    // Split into posts that already have published_at vs those that need one
    const withDateIds = targetRows
      .filter((r) => Boolean(r.published_at))
      .map((r) => r.id);
    const withoutDateIds = targetRows
      .filter((r) => !r.published_at)
      .map((r) => r.id);

    if (withDateIds.length > 0) {
      const { error } = await supabase
        .from("posts")
        .update({ status: "published", updated_at: nowIso })
        .in("id", withDateIds);
      if (error) {
        console.error("Failed bulk publish (withDate):", error);
        return { ok: false, error: "Falha ao publicar artigos selecionados." };
      }
    }

    if (withoutDateIds.length > 0) {
      const { error } = await supabase
        .from("posts")
        .update({
          status: "published",
          published_at: nowIso,
          updated_at: nowIso,
        })
        .in("id", withoutDateIds);
      if (error) {
        console.error("Failed bulk publish (withoutDate):", error);
        return { ok: false, error: "Falha ao publicar artigos selecionados." };
      }
    }
  }

  revalidateBlogPaths({ slugs: targetRows.map((p) => p.slug) });

  return { ok: true, count: targetRows.length };
}

export async function bulkDeletePosts(ids: string[]): Promise<BulkActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const idsParsed = uuidListSchema.safeParse(ids);
  if (!idsParsed.success) {
    return {
      ok: false,
      error: idsParsed.error.issues[0]?.message ?? "Artigos inválidos.",
    };
  }

  const supabase = createAdminClient();
  const { data: existingPosts } = await supabase
    .from("posts")
    .select("slug, cover_image_url, content")
    .in("id", idsParsed.data);

  const { error } = await supabase
    .from("posts")
    .delete()
    .in("id", idsParsed.data);

  if (error) {
    console.error("Failed bulk delete posts:", error);
    return { ok: false, error: "Não foi possível excluir os artigos." };
  }

  const rows = existingPosts ?? [];
  void cleanupUnusedCoverImages(
    supabase,
    rows.map((r) => r.cover_image_url)
  );
  const removedContentImages = rows.flatMap((r) =>
    Array.from(extractInlineContentImagePaths(r.content))
  );
  if (removedContentImages.length > 0) {
    void cleanupUnusedContentImages(supabase, removedContentImages);
  }

  revalidateBlogPaths({ slugs: rows.map((p) => p.slug) });

  return { ok: true, count: rows.length || idsParsed.data.length };
}

export async function deletePost(id: string): Promise<BlogActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const idParsed = uuidSchema.safeParse(id);
  if (!idParsed.success) {
    return { ok: false, error: "Identificador do artigo inválido." };
  }

  const supabase = createAdminClient();
  const { data: existingPost } = await supabase
    .from("posts")
    .select("slug, cover_image_url, content")
    .eq("id", idParsed.data)
    .maybeSingle();

  const { error } = await supabase
    .from("posts")
    .delete()
    .eq("id", idParsed.data);

  if (error) {
    console.error("Failed to delete post:", error);
    return {
      ok: false,
      error: "Não foi possível excluir o artigo. Tente novamente.",
    };
  }

  if (existingPost?.cover_image_url) {
    void cleanupUnusedCoverImages(supabase, [existingPost.cover_image_url]);
  }
  const removedContentImages = extractInlineContentImagePaths(
    existingPost?.content
  );
  if (removedContentImages.size > 0) {
    void cleanupUnusedContentImages(supabase, removedContentImages);
  }

  revalidateBlogPaths({ slugs: [existingPost?.slug] });

  return { ok: true, id: idParsed.data, slug: existingPost?.slug };
}

export async function duplicatePost(postId: string): Promise<BlogActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const idParsed = uuidSchema.safeParse(postId);
  if (!idParsed.success) {
    return { ok: false, error: "Identificador do artigo inválido." };
  }

  try {
    const supabase = createAdminClient();
    const { data: original, error: loadError } = await supabase
      .from("posts")
      .select(
        "title, content, excerpt, cover_image_url, author_id, category_id, reading_time_min"
      )
      .eq("id", idParsed.data)
      .maybeSingle();

    if (loadError || !original) {
      console.error("Failed to load post to duplicate:", loadError);
      return { ok: false, error: "Artigo não encontrado para duplicação." };
    }

    const copyTitle = `Cópia de ${original.title}`.slice(0, 300);
    const uniqueSlug = await getUniquePostSlug(supabase, copyTitle);

    const { data: inserted, error: insertError } = await supabase
      .from("posts")
      .insert({
        title: copyTitle,
        slug: uniqueSlug,
        content: original.content,
        excerpt: original.excerpt,
        cover_image_url: original.cover_image_url,
        author_id: original.author_id,
        category_id: original.category_id,
        reading_time_min:
          original.reading_time_min ?? calculateReadingTime(original.content),
        status: "draft",
        published_at: null,
        views: 0,
      })
      .select("id, slug")
      .single();

    if (insertError || !inserted) {
      console.error("Failed to duplicate post:", insertError);
      return { ok: false, error: "Não foi possível duplicar o artigo." };
    }

    revalidateBlogPaths({ includePublic: false });
    return { ok: true, id: inserted.id, slug: inserted.slug };
  } catch (err) {
    console.error("duplicatePost exception:", err);
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Não foi possível duplicar o artigo.",
    };
  }
}

// Thin Turbopack-safe compatibility wrappers delegating to ./blog-categories
export async function createCategory(
  formData: FormData
): Promise<CategoryActionResult> {
  return createCategoryAction(formData);
}

export async function updateCategory(
  id: string,
  data: UpdateCategoryInput
): Promise<CategoryActionResult> {
  return updateCategoryAction(id, data);
}

export async function deleteCategory(
  id: string
): Promise<CategoryActionResult> {
  return deleteCategoryAction(id);
}
