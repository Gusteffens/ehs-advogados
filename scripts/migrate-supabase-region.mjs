#!/usr/bin/env node
/**
 * Migrates all Supabase tables + "blog-covers" Storage files from an OLD
 * Supabase project (e.g. Ohio us-east-2) to a NEW project (e.g. São Paulo sa-east-1),
 * automatically rewriting Storage image URLs in posts and authors.
 *
 * Usage (PowerShell):
 *   $env:OLD_SUPABASE_URL="https://<old>.supabase.co"
 *   $env:OLD_SUPABASE_SERVICE_ROLE_KEY="<old-service-role-key>"
 *   $env:NEW_SUPABASE_URL="https://<new>.supabase.co"
 *   $env:NEW_SUPABASE_SERVICE_ROLE_KEY="<new-service-role-key>"
 *   node scripts/migrate-supabase-region.mjs
 */

import { writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const OLD_URL = process.env.OLD_SUPABASE_URL?.trim().replace(/\/+$/, "");
const OLD_KEY = process.env.OLD_SUPABASE_SERVICE_ROLE_KEY?.trim();
const NEW_URL = process.env.NEW_SUPABASE_URL?.trim().replace(/\/+$/, "");
const NEW_KEY = process.env.NEW_SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!OLD_URL || !OLD_KEY || !NEW_URL || !NEW_KEY) {
  console.error(
    "Missing env vars. Set OLD_SUPABASE_URL, OLD_SUPABASE_SERVICE_ROLE_KEY, NEW_SUPABASE_URL, NEW_SUPABASE_SERVICE_ROLE_KEY."
  );
  process.exit(1);
}

if (OLD_URL === NEW_URL) {
  console.error("OLD_SUPABASE_URL and NEW_SUPABASE_URL are identical. Aborting.");
  process.exit(1);
}

const oldClient = createClient(OLD_URL, OLD_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const newClient = createClient(NEW_URL, NEW_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const TABLES = [
  { name: "authors", onConflict: "id" },
  { name: "categories", onConflict: "id" },
  { name: "tags", onConflict: "id" },
  { name: "posts", onConflict: "id" },
  { name: "post_tags", onConflict: "post_id,tag_id" },
  { name: "contact_leads", onConflict: "id" },
  { name: "instagram_config", onConflict: "id" },
  { name: "admin_users", onConflict: "id" },
  { name: "blog_redirects", onConflict: "old_slug" },
  { name: "article_analytics_daily", onConflict: "post_id,metric_date" },
  { name: "article_sessions", onConflict: "id" },
  { name: "article_events", onConflict: "id" },
  { name: "article_view_dedup", onConflict: "post_id,view_date,visitor_hash" },
];

const BUCKET = "blog-covers";
const SKIP_STORAGE = process.argv.includes("--skip-storage");
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function toDeterministicUuid(rawId) {
  const str = String(rawId);
  if (UUID_REGEX.test(str)) {
    return str;
  }
  const num = Number.parseInt(str, 10);
  if (Number.isFinite(num) && num >= 0) {
    return `00000000-0000-4000-8000-${String(num).padStart(12, "0")}`;
  }
  // Fallback hex encoding for arbitrary non-numeric strings
  const hex = Buffer.from(str, "utf8").toString("hex").padEnd(32, "0").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function rewriteOrigin(value) {
  if (typeof value !== "string" || !value.includes(OLD_URL)) {
    return value;
  }
  return value.split(OLD_URL).join(NEW_URL);
}

async function fetchAllRows(client, tableName) {
  const rows = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await client
      .from(tableName)
      .select("*")
      .range(from, from + pageSize - 1);

    if (error) {
      const msg = (error.message || "").toLowerCase();
      if (
        error.code === "42P01" ||
        error.code === "PGRST205" ||
        msg.includes("does not exist") ||
        msg.includes("could not find the table")
      ) {
        return { missing: true, rows: [] };
      }
      throw new Error(`Read failed on ${tableName}: ${error.message}`);
    }

    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return { missing: false, rows };
}

async function listStorageRecursive(client, bucket, prefix = "") {
  const files = [];
  const { data, error } = await client.storage.from(bucket).list(prefix, {
    limit: 1000,
    offset: 0,
  });

  if (error) {
    throw new Error(`Storage list failed (${bucket}/${prefix}): ${error.message}`);
  }

  for (const item of data ?? []) {
    const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
    // Folders in Supabase Storage have id === null and metadata === null
    if (item.id === null && item.metadata === null) {
      const nested = await listStorageRecursive(client, bucket, fullPath);
      files.push(...nested);
    } else if (item.name !== ".emptyFolderPlaceholder") {
      files.push({
        path: fullPath,
        contentType: item.metadata?.mimetype || undefined,
      });
    }
  }

  return files;
}

async function migrateStorage() {
  console.log(`\n[1/3] Listing Storage files in "${BUCKET}"...`);
  const files = await listStorageRecursive(oldClient, BUCKET);
  console.log(`Found ${files.length} file(s) in "${BUCKET}".`);

  let copied = 0;
  let failed = 0;

  for (const file of files) {
    const { data: blob, error: dlErr } = await oldClient.storage
      .from(BUCKET)
      .download(file.path);

    if (dlErr || !blob) {
      console.error(`  ✗ Download failed for ${file.path}: ${dlErr?.message}`);
      failed += 1;
      continue;
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const contentType = file.contentType || blob.type || "application/octet-stream";

    const { error: upErr } = await newClient.storage
      .from(BUCKET)
      .upload(file.path, buffer, {
        contentType,
        upsert: true,
      });

    if (upErr) {
      console.error(`  ✗ Upload failed for ${file.path}: ${upErr.message}`);
      failed += 1;
      continue;
    }

    copied += 1;
    console.log(`  ✓ ${file.path} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  console.log(`Storage migration complete: ${copied} copied, ${failed} failed.`);
  if (failed > 0) {
    throw new Error(`Aborting DB migration because ${failed} storage file(s) failed.`);
  }
}

async function migrateTables() {
  console.log("\n[2/3] Exporting & backing up tables from OLD project...");
  const backup = { exportedAt: new Date().toISOString(), oldUrl: OLD_URL, newUrl: NEW_URL, tables: {} };

  for (const { name } of TABLES) {
    const { missing, rows } = await fetchAllRows(oldClient, name);
    if (missing) {
      console.log(`  - ${name}: not present in OLD project (skipped)`);
      continue;
    }
    backup.tables[name] = rows;
    console.log(`  ✓ ${name}: ${rows.length} row(s) exported`);
  }

  writeFileSync(".migration-backup.json", JSON.stringify(backup, null, 2), "utf8");
  console.log("Backup saved to .migration-backup.json (gitignored).");

  console.log("\n[3/3] Importing tables into NEW project (rewriting Storage URLs & normalizing category UUIDs)...");
  const categoryIdMap = new Map();

  for (const { name, onConflict } of TABLES) {
    const rawRows = backup.tables[name];
    if (!rawRows || rawRows.length === 0) {
      continue;
    }

    const transformed = rawRows.map((row) => {
      if (name === "categories") {
        const mappedId = toDeterministicUuid(row.id);
        categoryIdMap.set(String(row.id), mappedId);
        return {
          ...row,
          id: mappedId,
        };
      }
      if (name === "posts") {
        const mappedCategoryId =
          row.category_id != null
            ? (categoryIdMap.get(String(row.category_id)) ?? toDeterministicUuid(row.category_id))
            : null;
        return {
          ...row,
          category_id: mappedCategoryId,
          cover_image_url: rewriteOrigin(row.cover_image_url),
          content: rewriteOrigin(row.content),
        };
      }
      if (name === "authors") {
        return {
          ...row,
          avatar_url: rewriteOrigin(row.avatar_url),
        };
      }
      return row;
    });

    const batchSize = 200;
    for (let i = 0; i < transformed.length; i += batchSize) {
      const batch = transformed.slice(i, i + batchSize);
      const { error } = await newClient
        .from(name)
        .upsert(batch, { onConflict });

      if (error) {
        throw new Error(`Upsert failed on ${name} (batch ${i}): ${error.message}`);
      }
    }

    const { count } = await newClient
      .from(name)
      .select("*", { count: "exact", head: true });

    console.log(`  ✓ ${name}: imported ${transformed.length} row(s) (NEW count: ${count ?? "?"})`);
  }
}

try {
  if (!SKIP_STORAGE) {
    await migrateStorage();
  } else {
    console.log("\n[1/3] Skipping Storage (--skip-storage enabled).");
  }
  await migrateTables();
  console.log("\n✅ Supabase region migration finished cleanly!");
} catch (err) {
  console.error("\n❌ Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
