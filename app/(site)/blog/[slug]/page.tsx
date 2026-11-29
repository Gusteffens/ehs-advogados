import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound, permanentRedirect } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  ChevronRight,
  Clock,
  Eye,
  RefreshCw,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import {
  getPublishedBlogPostBySlug,
  getPublishedBlogSlugs,
  getRelatedBlogPosts,
} from "@/lib/data/blog";
import { getUnifiedTeamMemberBySlug } from "@/lib/data/team";
import { PostViewTracker } from "@/components/blog/post-view-tracker";
import { ReadingProgress } from "@/components/blog/reading-progress";
import { TableOfContents } from "@/components/blog/table-of-contents";
import { ShareButtons } from "@/components/blog/share-buttons";
import { BlogContextualCta, BlogSidebarCta } from "@/components/blog/contextual-cta";
import { ArticleImageLightbox } from "@/components/blog/article-image-lightbox";
import { processBlogHtmlWithToc } from "@/lib/sanitize-blog-html";
import { createPublicClient } from "@/lib/supabase/public";
import { SITE_CONFIG, TEAM_IMAGES } from "@/lib/site-config";
import type { BlogAuthorSummary, BlogCategorySummary } from "@/types/blog";

export const revalidate = 300;

interface PageProps {
  params: Promise<{ slug: string }>;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function formatLongDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getBadgeTextColorClass(
  hex: string | null | undefined
): "text-ink" | "text-cream" {
  if (!hex) return "text-ink";
  const cleaned = hex.trim().replace(/^#/, "");
  const normalized =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return "text-ink";
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16) / 255;
  const g = Number.parseInt(normalized.slice(2, 4), 16) / 255;
  const b = Number.parseInt(normalized.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  const luminance =
    0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.35 ? "text-ink" : "text-cream";
}

export async function generateStaticParams() {
  const slugs = await getPublishedBlogSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedBlogPostBySlug(slug);

  if (!post) {
    return { title: "Artigo não encontrado" };
  }

  const title = post.title;
  const description =
    post.excerpt ?? `Artigo do Blog Jurídico da ${SITE_CONFIG.legalName}.`;
  const postUrl = `${SITE_CONFIG.url}/blog/${post.slug}`;
  const author = post.authors as BlogAuthorSummary | null;
  const category = post.categories as BlogCategorySummary | null;

  return {
    title,
    description,
    alternates: {
      canonical: postUrl,
    },
    openGraph: {
      title,
      description,
      type: "article",
      locale: "pt_BR",
      siteName: SITE_CONFIG.legalName,
      url: postUrl,
      ...(post.published_at && { publishedTime: post.published_at }),
      ...((post.updated_at || post.published_at) && {
        modifiedTime: post.updated_at ?? post.published_at ?? undefined,
      }),
      authors: [author?.full_name ?? SITE_CONFIG.legalName],
      ...(category?.name && { section: category.name }),
      ...(post.cover_image_url && {
        images: [
          {
            url: post.cover_image_url,
            width: 1200,
            height: 630,
            alt: title,
          },
        ],
      }),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(post.cover_image_url && { images: [post.cover_image_url] }),
    },
  };
}

export default async function ArticlePage({ params }: PageProps) {
  const { slug } = await params;
  const post = await getPublishedBlogPostBySlug(slug);

  if (!post) {
    let redirectTarget: string | null = null;
    try {
      const supabase = createPublicClient();
      if (supabase) {
        const { data } = await supabase
          .from("blog_redirects")
          .select("new_slug")
          .eq("old_slug", slug)
          .maybeSingle();

        if (data?.new_slug && data.new_slug !== slug) {
          redirectTarget = data.new_slug;
        }
      }
    } catch {
      // Gracefully ignore when blog_redirects table does not exist yet
    }

    if (redirectTarget) {
      permanentRedirect(`/blog/${redirectTarget}`);
    }

    notFound();
  }

  const author = post.authors as BlogAuthorSummary | null;
  const authorName = author?.full_name ?? "Equipe EHS";
  const authorSlug = author?.slug ?? null;

  const [{ html: sanitizedHtml, headings }, relatedPosts, authorTeamMember] =
    await Promise.all([
      Promise.resolve(processBlogHtmlWithToc(post.content ?? "")),
      getRelatedBlogPosts(post.category_id ?? null, post.id, 3),
      authorSlug && authorSlug !== "escritorio-ehs"
        ? getUnifiedTeamMemberBySlug(authorSlug)
        : Promise.resolve(null),
    ]);

  const publishedDate = post.published_at
    ? formatLongDate(post.published_at)
    : null;

  const showUpdatedAt =
    Boolean(post.updated_at && post.published_at) &&
    new Date(post.updated_at!).getTime() -
      new Date(post.published_at!).getTime() >
      TWENTY_FOUR_HOURS_MS;
  const updatedDate = showUpdatedAt ? formatLongDate(post.updated_at!) : null;

  const authorProfileHref = authorTeamMember
    ? `/equipe/${authorTeamMember.slug}`
    : null;
  const authorPhoto = authorSlug
    ? (authorTeamMember?.photo ?? TEAM_IMAGES[authorSlug] ?? null)
    : null;
  const authorPhotoFallback = "/images/logo-ehs-monogram.png";

  const category = post.categories as BlogCategorySummary | null;
  const categoryColor = category?.color_hex ?? "#E8D49A";
  const categoryName = category?.name ?? null;
  const categorySlug = category?.slug ?? null;

  const postUrl = `${SITE_CONFIG.url}/blog/${post.slug}`;

  const articleSchema = {
    "@context": "https://schema.org",
    "@type": "Article",
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": postUrl,
    },
    inLanguage: "pt-BR",
    headline: post.title,
    description:
      post.excerpt ?? `Artigo do Blog Jurídico da ${SITE_CONFIG.legalName}.`,
    author: {
      "@type": "Person",
      name: author?.full_name ?? SITE_CONFIG.legalName,
      ...(authorProfileHref && {
        url: `${SITE_CONFIG.url}${authorProfileHref}`,
      }),
    },
    publisher: {
      "@type": "Organization",
      name: SITE_CONFIG.legalName,
      url: SITE_CONFIG.url,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_CONFIG.url}/images/logo-ehs-monogram.png`,
      },
    },
    datePublished: post.published_at,
    dateModified: post.updated_at ?? post.published_at,
    image: post.cover_image_url || `${postUrl}/opengraph-image`,
    url: postUrl,
  };

  const breadcrumbItems = [
    { name: "Início", item: SITE_CONFIG.url },
    { name: "Blog", item: `${SITE_CONFIG.url}/blog` },
    ...(categoryName && categorySlug
      ? [
          {
            name: categoryName,
            item: `${SITE_CONFIG.url}/blog?categoria=${encodeURIComponent(categorySlug)}`,
          },
        ]
      : []),
    { name: post.title, item: postUrl },
  ];

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.name,
      item: entry.item,
    })),
  };

  const hasToc = headings.length >= 2;

  return (
    <div className="min-h-screen bg-cream">
      <ReadingProgress />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <PostViewTracker postId={post.id} />
      <ArticleImageLightbox />

      <section
        className={`pt-32 lg:pt-40 bg-ink relative overflow-hidden ${
          post.cover_image_url ? "pb-24 lg:pb-32" : "pb-16 lg:pb-24"
        }`}
      >
        <div className="absolute top-0 right-0 w-96 h-96 bg-gold/6 rounded-full blur-[130px] pointer-events-none" />
        <div className="absolute bottom-0 left-[32%] w-px h-36 bg-gradient-to-b from-gold/20 to-transparent pointer-events-none" />

        <Container className="relative">
          <div className="max-w-4xl mx-auto">
            {/* Breadcrumbs */}
            <nav
              aria-label="Breadcrumb"
              className="flex flex-wrap items-center gap-1.5 text-xs text-cream/55 mb-6"
            >
              <Link
                href="/"
                className="hover:text-gold transition-colors no-underline"
              >
                Início
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-cream/30" />
              <Link
                href="/blog"
                className="hover:text-gold transition-colors no-underline"
              >
                Blog
              </Link>
              {categoryName && categorySlug && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-cream/30" />
                  <Link
                    href={`/blog?categoria=${encodeURIComponent(categorySlug)}`}
                    className="hover:text-gold transition-colors no-underline"
                  >
                    {categoryName}
                  </Link>
                </>
              )}
              <ChevronRight className="h-3.5 w-3.5 text-cream/30" />
              <span className="text-cream/85 line-clamp-1 max-w-[260px] sm:max-w-md">
                {post.title}
              </span>
            </nav>

            <div className="flex flex-wrap items-center justify-between gap-4 mb-7">
              <Link
                href="/blog"
                className="inline-flex items-center gap-2 text-sm text-cream/60 hover:text-gold transition-colors no-underline group"
              >
                <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-0.5" />
                Voltar ao Blog
              </Link>

              {categoryName && (
                <span
                  className={`inline-flex items-center px-3.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.12em] shadow-xs ${getBadgeTextColorClass(
                    categoryColor
                  )}`}
                  style={{ backgroundColor: categoryColor }}
                >
                  {categoryName}
                </span>
              )}
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[3.15rem] font-bold text-cream leading-[1.12] tracking-[-0.02em] mb-6">
              {post.title}
            </h1>

            {post.excerpt && (
              <p className="font-body text-base sm:text-lg lg:text-[1.175rem] text-cream/78 leading-relaxed max-w-3xl mb-8 pl-4 sm:pl-5 border-l-2 border-gold/45">
                {post.excerpt}
              </p>
            )}

            <div className="pt-6 border-t border-cream/12 flex flex-wrap items-center gap-x-4 gap-y-3">
              <div className="flex items-center gap-3">
                <div className="relative h-11 w-11 rounded-full overflow-hidden shrink-0 ring-2 ring-gold/25">
                  <Image
                    src={authorPhoto ?? authorPhotoFallback}
                    alt={authorName}
                    fill
                    sizes="44px"
                    className="object-cover object-center"
                  />
                </div>
                <div className="leading-tight">
                  {authorProfileHref ? (
                    <Link
                      href={authorProfileHref}
                      className="block text-cream text-sm font-semibold hover:text-gold transition-colors no-underline"
                    >
                      {authorName}
                    </Link>
                  ) : (
                    <span className="block text-cream text-sm font-semibold">
                      {authorName}
                    </span>
                  )}
                  {author?.oab && (
                    <span className="block text-xs text-gold/85 mt-0.5">
                      {author.oab}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-cream/65">
                {publishedDate && (
                  <>
                    <span className="hidden sm:inline text-cream/25">·</span>
                    <span className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-gold/70" />
                      {publishedDate}
                    </span>
                  </>
                )}

                {updatedDate && (
                  <>
                    <span className="text-cream/25">·</span>
                    <span className="flex items-center gap-1.5 text-gold/90">
                      <RefreshCw className="h-3.5 w-3.5" />
                      Atualizado em {updatedDate}
                    </span>
                  </>
                )}

                <span className="text-cream/25">·</span>
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-gold/70" />
                  {post.reading_time_min ?? 5} min de leitura
                </span>

                {typeof post.views === "number" && post.views > 0 && (
                  <>
                    <span className="text-cream/25">·</span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-cream/8 border border-cream/12 px-2.5 py-0.5 text-xs text-cream/80">
                      <Eye className="h-3.5 w-3.5 text-gold/80" />
                      {post.views}{" "}
                      {post.views === 1 ? "visualização" : "visualizações"}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </Container>
      </section>

      {post.cover_image_url && (
        <section className="bg-cream -mt-12 lg:-mt-16 pb-4 relative z-10">
          <Container>
            <div className="max-w-4xl mx-auto rounded-2xl bg-cream-light p-1.5 sm:p-2 shadow-xl shadow-ink/12 border border-forest-600/12">
              <div className="relative aspect-video rounded-xl overflow-hidden bg-primary">
                <Image
                  src={post.cover_image_url}
                  alt={post.title}
                  fill
                  priority
                  className="object-cover object-center"
                  sizes="(max-width: 768px) 100vw, 896px"
                />
              </div>
            </div>
          </Container>
        </section>
      )}

      <section className="py-12 lg:py-16 bg-cream">
        <Container>
          {hasToc ? (
            <div className="max-w-[1120px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_272px] gap-10 xl:gap-14 items-start article-layout--with-toc">
              <div className="min-w-0">
                <TableOfContents headings={headings} variant="mobile" />
                <article
                  data-article-content
                  className="prose-editorial blog-prose prose-editorial--article max-w-[68ch]"
                  dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
                />
                <div className="mt-12 pt-7 border-t border-forest-600/15 max-w-[68ch]">
                  <ShareButtons
                    postId={post.id}
                    title={post.title}
                    url={postUrl}
                  />
                </div>
              </div>

              <div className="hidden lg:block sticky top-28 space-y-5">
                <TableOfContents headings={headings} variant="desktop" />
                <BlogSidebarCta
                  postId={post.id}
                  postTitle={post.title}
                  postSlug={post.slug}
                  categorySlug={categorySlug}
                  categoryName={categoryName}
                />
              </div>
            </div>
          ) : (
            <div className="max-w-[68ch] mx-auto article-layout--centered">
              <article
                data-article-content
                className="prose-editorial blog-prose prose-editorial--article"
                dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
              />
              <div className="mt-12 pt-7 border-t border-forest-600/15">
                <ShareButtons
                  postId={post.id}
                  title={post.title}
                  url={postUrl}
                />
              </div>
            </div>
          )}
        </Container>
      </section>

      {/* Author box */}
      <section className="pb-16 bg-cream">
        <Container>
          <div className="max-w-[68ch] mx-auto rounded-2xl bg-primary p-6 sm:p-8 border border-gold/15 shadow-lg shadow-ink/10">
            <div className="flex flex-col sm:flex-row items-start gap-5">
              <div className="relative h-20 w-20 rounded-2xl overflow-hidden shrink-0 shadow-lg ring-2 ring-gold/10">
                <Image
                  src={authorPhoto ?? authorPhotoFallback}
                  alt={authorName}
                  fill
                  sizes="80px"
                  className="object-cover object-center"
                />
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold uppercase tracking-widest text-gold/80 mb-1">
                  Escrito por
                </p>
                <h3 className="font-display text-xl font-bold text-cream mb-1">
                  {authorProfileHref ? (
                    <Link
                      href={authorProfileHref}
                      className="hover:text-gold transition-colors no-underline"
                    >
                      {authorName}
                    </Link>
                  ) : (
                    authorName
                  )}
                </h3>
                {author?.oab && (
                  <p className="text-sm text-gold mb-3">{author.oab}</p>
                )}
                {author?.specialties && author.specialties.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-3">
                    {author.specialties.map((specialty) => (
                      <span
                        key={specialty}
                        className="px-2.5 py-0.5 text-xs font-medium rounded-lg bg-gold/10 text-gold border border-gold/20"
                      >
                        {specialty}
                      </span>
                    ))}
                  </div>
                )}
                {author?.bio && (
                  <p className="text-cream/75 text-sm leading-relaxed">
                    {author.bio}
                  </p>
                )}
                {authorProfileHref && (
                  <div className="mt-4">
                    <Link
                      href={authorProfileHref}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-gold hover:text-cream transition-colors no-underline group"
                    >
                      <span>Ver perfil</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </Container>
      </section>

      {/* Contextual CTA */}
      <BlogContextualCta
        postId={post.id}
        postTitle={post.title}
        postSlug={post.slug}
        categorySlug={categorySlug}
        categoryName={categoryName}
      />

      {/* Related posts */}
      {relatedPosts.length > 0 && (
        <section className="pt-16 pb-20 bg-cream">
          <Container>
            <div className="max-w-5xl mx-auto">
              <div className="flex items-center justify-between mb-8">
                <div>
                  <span className="block text-xs font-semibold uppercase tracking-[0.2em] text-gold-dark mb-1">
                    Continue lendo
                  </span>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink">
                    Artigos Relacionados
                  </h2>
                </div>
                <Link
                  href="/blog"
                  className="hidden sm:inline-flex items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-ink no-underline transition-colors"
                >
                  Ver todos
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {relatedPosts.map((related) => (
                  <Link
                    key={related.id}
                    href={`/blog/${related.slug}`}
                    className="group flex flex-col rounded-2xl bg-white border border-forest-600/15 overflow-hidden shadow-sm hover:-translate-y-1 hover:shadow-xl hover:shadow-ink/8 transition-all duration-300 no-underline"
                  >
                    <div className="relative aspect-video bg-primary overflow-hidden">
                      {related.cover_image_url ? (
                        <Image
                          src={related.cover_image_url}
                          alt={related.title}
                          fill
                          sizes="(max-width: 768px) 100vw, 33vw"
                          className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <span className="font-display text-lg font-bold text-gold/40">
                            EHS
                          </span>
                        </div>
                      )}
                      {related.categories?.name && (
                        <div className="absolute top-3 left-3 z-10">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${getBadgeTextColorClass(
                              related.categories.color_hex ?? "#E8D49A"
                            )}`}
                            style={{
                              backgroundColor:
                                related.categories.color_hex ?? "#E8D49A",
                            }}
                          >
                            {related.categories.name}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col flex-1 p-5">
                      <h3 className="font-display font-bold text-ink text-base leading-snug mb-2 group-hover:text-forest-600 transition-colors line-clamp-2">
                        {related.title}
                      </h3>
                      {related.excerpt && (
                        <p className="text-forest-600/75 text-xs leading-relaxed line-clamp-2 mb-4 flex-1">
                          {related.excerpt}
                        </p>
                      )}
                      <div className="flex items-center justify-between pt-3 border-t border-forest-600/10 text-[11px] text-forest-600/70 mt-auto">
                        <span>
                          {formatShortDate(
                            related.published_at || related.created_at
                          )}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {related.reading_time_min ?? 5} min
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </Container>
        </section>
      )}
    </div>
  );
}
