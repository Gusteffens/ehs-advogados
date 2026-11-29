import { ImageResponse } from "next/og";
import { getPublishedBlogPostBySlug } from "@/lib/data/blog";
import { SITE_CONFIG } from "@/lib/site-config";

export const alt = "Artigo do Blog Jurídico — Erlo, Haas & Steffens";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

function clampTitle(rawTitle: string, maxLength = 115): string {
  const normalized = rawTitle.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;

  const sliced = normalized.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const boundary = lastSpace > maxLength * 0.6 ? lastSpace : maxLength - 1;
  return `${sliced.slice(0, boundary).trimEnd()}…`;
}

type ImageResponseOptions = NonNullable<
  ConstructorParameters<typeof ImageResponse>[1]
>;

async function loadGoogleFont(
  family: string,
  weight: 400 | 600 | 700
): Promise<ArrayBuffer | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
      family
    )}:wght@${weight}&display=swap`;
    const cssResponse = await fetch(cssUrl, {
      headers: {
        // Request TrueType (.ttf) format supported by Satori (instead of woff2)
        "User-Agent":
          "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_6_8; de-at) AppleWebKit/533.21.1 (KHTML, like Gecko) Version/5.0.5 Safari/533.21.1",
      },
      next: { revalidate: 86400 },
    });
    if (!cssResponse.ok) return null;

    const css = await cssResponse.text();
    const match = css.match(
      /src:\s*url\(([^)]+)\)\s*format\(['"](?:truetype|opentype|woff)['"]\)/
    );
    const fontUrl = match?.[1]?.replace(/^['"]|['"]$/g, "");
    if (!fontUrl) return null;

    const fontResponse = await fetch(fontUrl, {
      next: { revalidate: 86400 },
    });
    if (!fontResponse.ok) return null;

    return await fontResponse.arrayBuffer();
  } catch {
    return null;
  }
}

export default async function BlogPostOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [post, unnaBold, mulishRegular, mulishSemiBold] = await Promise.all([
    getPublishedBlogPostBySlug(slug),
    loadGoogleFont("Unna", 700),
    loadGoogleFont("Mulish", 400),
    loadGoogleFont("Mulish", 600),
  ]);

  const fonts: NonNullable<ImageResponseOptions["fonts"]> = [];
  if (unnaBold) {
    fonts.push({ name: "Unna", data: unnaBold, weight: 700, style: "normal" });
  }
  if (mulishRegular) {
    fonts.push({
      name: "Mulish",
      data: mulishRegular,
      weight: 400,
      style: "normal",
    });
  }
  if (mulishSemiBold) {
    fonts.push({
      name: "Mulish",
      data: mulishSemiBold,
      weight: 600,
      style: "normal",
    });
  }

  const title = clampTitle(post?.title ?? "Blog Jurídico");
  const categoryName = post?.categories?.name ?? "Artigo Jurídico";
  const authorName = post?.authors?.full_name ?? SITE_CONFIG.legalName;
  const titleFontSize =
    title.length > 90 ? "42px" : title.length > 60 ? "48px" : "56px";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background:
            "linear-gradient(135deg, #0D1812 0%, #1B2D1E 60%, #0D1812 100%)",
          color: "#EEEDE5",
          fontFamily: "Unna",
          position: "relative",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "10px 22px",
              borderRadius: "9999px",
              backgroundColor: "#E8D49A",
              color: "#0D1812",
              fontSize: "20px",
              fontWeight: 600,
              fontFamily: "Mulish",
              letterSpacing: "0.06em",
              textTransform: "uppercase",
            }}
          >
            {categoryName}
          </div>
          <div
            style={{
              display: "flex",
              fontSize: "20px",
              fontWeight: 600,
              color: "#E8D49A",
              fontFamily: "Mulish",
              letterSpacing: "0.18em",
              textTransform: "uppercase",
            }}
          >
            BLOG JURÍDICO
          </div>
        </div>

        {/* Title */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "20px",
            maxWidth: "1020px",
            maxHeight: "260px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              fontSize: titleFontSize,
              fontWeight: 700,
              fontFamily: "Unna",
              lineHeight: 1.15,
              color: "#EEEDE5",
            }}
          >
            {title}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            borderTop: "1px solid rgba(232, 212, 154, 0.25)",
            paddingTop: "28px",
            fontFamily: "Mulish",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <div style={{ fontSize: "22px", fontWeight: 600, color: "#E8D49A" }}>
              {authorName}
            </div>
            <div
              style={{
                fontSize: "18px",
                fontWeight: 400,
                color: "rgba(238, 237, 229, 0.72)",
              }}
            >
              {SITE_CONFIG.legalName} · {SITE_CONFIG.oab}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "64px",
              height: "64px",
              borderRadius: "16px",
              border: "2px solid rgba(232, 212, 154, 0.45)",
              color: "#E8D49A",
              fontSize: "24px",
              fontWeight: 700,
              fontFamily: "Unna",
            }}
          >
            EHS
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fonts.length > 0 ? { fonts } : {}),
    }
  );
}
