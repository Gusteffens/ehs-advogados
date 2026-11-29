"use server";

import { requireAdmin } from "@/lib/auth";
import {
  categoryFormSchema,
  categoryIdSchema,
  checkBlogActionRatelimit,
  normalizeCategorySlug,
  revalidateBlogPaths,
} from "@/lib/blog/admin-helpers";
import { createAdminClient } from "@/lib/supabase/admin";
import type { CategoryActionResult } from "@/types/blog";

export interface UpdateCategoryInput {
  name: string;
  slug?: string;
  color_hex?: string;
  description?: string | null;
}

export async function createCategory(
  formData: FormData
): Promise<CategoryActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const parsed = categoryFormSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    color_hex: formData.get("color_hex"),
    description: formData.get("description"),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dados da categoria inválidos.",
    };
  }

  const slug = normalizeCategorySlug(parsed.data.slug || parsed.data.name);

  if (!slug) {
    return {
      ok: false,
      error: "Não foi possível gerar um slug válido para a categoria.",
    };
  }

  const supabase = createAdminClient();
  const basePayload = {
    name: parsed.data.name,
    slug,
    color_hex: parsed.data.color_hex,
  };

  let insertedId: string | undefined;
  let insertError: { code?: string; message: string } | null = null;

  if (parsed.data.description) {
    const untyped = supabase as unknown as {
      from: (table: string) => {
        insert: (row: Record<string, unknown>) => {
          select: (cols: string) => {
            single: () => Promise<{
              data: { id: string } | null;
              error: { code?: string; message: string } | null;
            }>;
          };
        };
      };
    };

    const res = await untyped
      .from("categories")
      .insert({ ...basePayload, description: parsed.data.description })
      .select("id")
      .single();

    if (res.error && res.error.message.toLowerCase().includes("description")) {
      const fallback = await supabase
        .from("categories")
        .insert(basePayload)
        .select("id")
        .single();
      insertedId = fallback.data?.id;
      insertError = fallback.error;
    } else {
      insertedId = res.data?.id;
      insertError = res.error;
    }
  } else {
    const res = await supabase
      .from("categories")
      .insert(basePayload)
      .select("id")
      .single();
    insertedId = res.data?.id;
    insertError = res.error;
  }

  if (insertError) {
    console.error("Failed to create category:", insertError);
    if (insertError.code === "23505") {
      return {
        ok: false,
        error: "Já existe uma categoria com este nome ou slug.",
      };
    }
    return { ok: false, error: "Não foi possível criar a categoria." };
  }

  revalidateBlogPaths({
    includePublic: false,
    includeAdmin: false,
    includeCategories: true,
  });

  return { ok: true, id: insertedId };
}

export async function updateCategory(
  id: string,
  data: UpdateCategoryInput
): Promise<CategoryActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const parsedId = categoryIdSchema.safeParse(id);
  if (!parsedId.success) {
    return { ok: false, error: "Identificador de categoria inválido." };
  }

  const parsed = categoryFormSchema.safeParse({
    name: data.name,
    slug: data.slug ?? "",
    color_hex: data.color_hex ?? "#E8D49A",
    description: data.description ?? "",
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Dados da categoria inválidos.",
    };
  }

  const slug = normalizeCategorySlug(parsed.data.slug || parsed.data.name);

  if (!slug) {
    return {
      ok: false,
      error: "Não foi possível gerar um slug válido para a categoria.",
    };
  }

  const supabase = createAdminClient();
  const basePayload = {
    name: parsed.data.name,
    slug,
    color_hex: parsed.data.color_hex,
  };

  let updateError: { code?: string; message: string } | null = null;

  if (data.description !== undefined) {
    const untyped = supabase as unknown as {
      from: (table: string) => {
        update: (row: Record<string, unknown>) => {
          eq: (
            col: string,
            val: string
          ) => Promise<{
            error: { code?: string; message: string } | null;
          }>;
        };
      };
    };

    const res = await untyped
      .from("categories")
      .update({
        ...basePayload,
        description: parsed.data.description || null,
      })
      .eq("id", parsedId.data);

    if (res.error && res.error.message.toLowerCase().includes("description")) {
      const fallback = await supabase
        .from("categories")
        .update(basePayload)
        .eq("id", parsedId.data);
      updateError = fallback.error;
    } else {
      updateError = res.error;
    }
  } else {
    const res = await supabase
      .from("categories")
      .update(basePayload)
      .eq("id", parsedId.data);
    updateError = res.error;
  }

  if (updateError) {
    console.error("Failed to update category:", updateError);
    if (updateError.code === "23505") {
      return {
        ok: false,
        error: "Já existe uma categoria com este nome ou slug.",
      };
    }
    return { ok: false, error: "Não foi possível atualizar a categoria." };
  }

  revalidateBlogPaths({
    includePublic: false,
    includeAdmin: false,
    includeCategories: true,
    extraPaths: ["/admin/posts"],
  });

  return { ok: true, id: parsedId.data };
}

export async function deleteCategory(
  id: string
): Promise<CategoryActionResult> {
  const { userId } = await requireAdmin();
  const limitError = await checkBlogActionRatelimit(userId);
  if (limitError) return { ok: false, error: limitError };

  const parsedId = categoryIdSchema.safeParse(id);
  if (!parsedId.success) {
    return { ok: false, error: "Identificador de categoria inválido." };
  }

  const supabase = createAdminClient();
  const { error: unlinkError } = await supabase
    .from("posts")
    .update({ category_id: null })
    .eq("category_id", parsedId.data);

  if (unlinkError) {
    console.error("Failed to unlink posts from category:", unlinkError);
    return {
      ok: false,
      error: "Não foi possível desvincular os artigos desta categoria.",
    };
  }

  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", parsedId.data);

  if (error) {
    console.error("Failed to delete category:", error);
    return { ok: false, error: "Não foi possível excluir a categoria." };
  }

  revalidateBlogPaths({
    includePublic: false,
    includeAdmin: false,
    includeCategories: true,
    extraPaths: ["/admin/posts"],
  });

  return { ok: true, id: parsedId.data };
}
