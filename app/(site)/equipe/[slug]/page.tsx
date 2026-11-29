import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  Mail,
  MessageCircle,
  Scale,
} from "lucide-react";
import { Container } from "@/components/ui/container";
import { buttonVariants } from "@/components/ui/button";
import { WhatsAppLink } from "@/components/tracking/whatsapp-link";
import {
  getPublishedPostsByAuthor,
  getUnifiedTeamMemberBySlug,
  getUnifiedTeamMembers,
} from "@/lib/data/team";
import { SITE_CONFIG } from "@/lib/site-config";
import { cn } from "@/lib/utils";

export const revalidate = 300;

interface PageProps {
  params: Promise<{ slug: string }>;
}

function resolveAbsoluteUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_CONFIG.url}${normalizedPath}`;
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
  const members = await getUnifiedTeamMembers();
  return members.map((member) => ({ slug: member.slug }));
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const member = await getUnifiedTeamMemberBySlug(slug);

  if (!member) {
    return {
      title: "Profissional não encontrado",
    };
  }

  const specialtiesText =
    member.specialties.length > 0
      ? ` — Especialista em ${member.specialties.join(", ")}`
      : "";
  const title = `${member.name} | ${member.role}`;
  const description =
    member.bio ||
    `${member.name}, ${member.role} na ${SITE_CONFIG.legalName}${specialtiesText}. ${member.oab}`.trim();
  const profileUrl = `${SITE_CONFIG.url}/equipe/${member.slug}`;
  const ogImage = resolveAbsoluteUrl(member.photo);

  return {
    title,
    description,
    alternates: {
      canonical: profileUrl,
    },
    openGraph: {
      type: "profile",
      locale: "pt_BR",
      url: profileUrl,
      siteName: SITE_CONFIG.legalName,
      title: `${member.name} | ${SITE_CONFIG.name}`,
      description,
      images: [
        {
          url: ogImage,
          alt: `${member.name} — ${SITE_CONFIG.legalName}`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: `${member.name} | ${SITE_CONFIG.name}`,
      description,
      images: [ogImage],
    },
  };
}

export default async function TeamMemberProfilePage({ params }: PageProps) {
  const { slug } = await params;
  const member = await getUnifiedTeamMemberBySlug(slug);

  if (!member) {
    notFound();
  }

  const posts = await getPublishedPostsByAuthor(member.id, member.slug);
  const firstName = member.name.split(" ")[0];
  const profileUrl = `${SITE_CONFIG.url}/equipe/${member.slug}`;
  const absoluteImageUrl = resolveAbsoluteUrl(member.photo);
  const whatsappMessage = `Olá, gostaria de falar com ${member.name} sobre atendimento jurídico.`;
  const whatsappHref = `${member.whatsapp}?text=${encodeURIComponent(
    whatsappMessage
  )}`;

  const personSchema = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: member.name,
    jobTitle: "Advogado(a)",
    url: profileUrl,
    image: absoluteImageUrl,
    ...(member.email && { email: member.email }),
    ...(member.bio && { description: member.bio }),
    worksFor: {
      "@type": "LegalService",
      name: SITE_CONFIG.legalName,
      url: SITE_CONFIG.url,
    },
    ...(member.specialties.length > 0 && {
      knowsAbout: member.specialties,
    }),
  };

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Início",
        item: SITE_CONFIG.url,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Equipe",
        item: `${SITE_CONFIG.url}/equipe`,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: member.name,
        item: profileUrl,
      },
    ],
  };

  return (
    <div className="min-h-screen bg-cream">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(personSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />

      {/* Chancery Editorial Hero */}
      <section className="pt-32 pb-24 lg:pt-40 lg:pb-32 bg-ink relative overflow-hidden">
        <div
          className="absolute top-12 right-12 w-96 h-96 bg-gold/8 rounded-full blur-[130px] pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute bottom-0 left-[22%] w-px h-40 bg-gradient-to-b from-gold/25 to-transparent pointer-events-none"
          aria-hidden="true"
        />

        <Container className="relative">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-xs text-cream/55 mb-10"
          >
            <Link
              href="/"
              className="hover:text-gold transition-colors no-underline"
            >
              Início
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-cream/30" />
            <Link
              href="/equipe"
              className="hover:text-gold transition-colors no-underline"
            >
              Equipe
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-cream/30" />
            <span className="text-cream/85">{member.name}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            {/* Editorial Portrait */}
            <div className="lg:col-span-5 xl:col-span-4">
              <div className="relative max-w-sm mx-auto lg:max-w-none">
                <div className="relative aspect-[3/4] w-full rounded-2xl overflow-hidden bg-forest-900 border border-gold/25 shadow-2xl shadow-ink/60">
                  <div
                    className={cn(
                      "h-1 bg-gradient-to-r absolute top-0 left-0 right-0 z-10",
                      member.gradient
                    )}
                    aria-hidden="true"
                  />
                  <Image
                    src={member.photo}
                    alt={`${member.name} — ${member.role} da ${SITE_CONFIG.legalName}`}
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 380px"
                    className="object-cover object-top"
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-ink/70 via-ink/20 to-transparent pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            {/* Profile Details */}
            <div className="lg:col-span-7 xl:col-span-8 flex flex-col">
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <span className="inline-block font-body text-xs font-semibold uppercase tracking-[0.22em] text-gold">
                  {member.role}
                </span>
                {member.oab && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono text-xs tracking-wider bg-gold/12 text-gold border border-gold/25">
                    <Scale className="h-3.5 w-3.5 shrink-0" />
                    {member.oab}
                  </span>
                )}
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.25rem] font-bold text-cream leading-[1.1] tracking-[-0.02em] mb-6">
                {member.name}
              </h1>

              {/* Specialties */}
              {member.specialties.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-7">
                  {member.specialties.map((specialty) => (
                    <span
                      key={specialty}
                      className="inline-flex items-center px-3.5 py-1.5 text-xs font-medium rounded-full bg-forest-900/90 text-gold border border-gold/25"
                    >
                      {specialty}
                    </span>
                  ))}
                </div>
              )}

              {/* Bio */}
              {member.bio && (
                <p className="font-body text-base sm:text-lg text-cream/80 leading-relaxed max-w-2xl mb-8 pl-4 sm:pl-5 border-l-2 border-gold/45">
                  {member.bio}
                </p>
              )}

              {/* Credentials */}
              {member.credentials.length > 0 && (
                <div className="mb-9">
                  <h2 className="font-body text-xs font-semibold uppercase tracking-[0.18em] text-cream/55 mb-3.5">
                    Atuação e Credenciais
                  </h2>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
                    {member.credentials.map((credential) => (
                      <li
                        key={credential}
                        className="flex items-start gap-2.5 text-sm text-cream/80 bg-forest-900/60 border border-forest-600/35 rounded-xl px-4 py-3"
                      >
                        <CheckCircle2
                          className="h-4 w-4 text-gold shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{credential}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Direct CTAs */}
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <WhatsAppLink
                  href={whatsappHref}
                  page={`/equipe/${member.slug}`}
                  placement="partner-profile-hero"
                  label={`WhatsApp ${member.name}`}
                  className={cn(
                    buttonVariants({ variant: "secondary", size: "md" }),
                    "no-underline"
                  )}
                >
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>Falar com {firstName} no WhatsApp</span>
                </WhatsAppLink>

                {member.email && (
                  <a
                    href={`mailto:${member.email}`}
                    className={cn(
                      buttonVariants({ variant: "outline", size: "md" }),
                      "border-gold/35 text-cream hover:bg-gold/15 hover:text-cream hover:border-gold/55 no-underline"
                    )}
                  >
                    <Mail className="h-4 w-4 shrink-0" />
                    <span>Enviar e-mail</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </Container>

        <div
          className="absolute inset-x-0 -bottom-px h-20 sm:h-28 pointer-events-none z-20 fade-to-cream"
          aria-hidden="true"
        />
      </section>

      {/* Published Articles by Partner */}
      {posts.length > 0 && (
        <section className="py-16 lg:py-24 bg-cream">
          <Container>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold-dark mb-2">
                  <BookOpen className="h-3.5 w-3.5" />
                  Publicações Jurídicas
                </span>
                <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-ink">
                  Artigos publicados por {member.name}
                </h2>
              </div>

              <Link
                href="/blog"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-700 hover:text-ink no-underline transition-colors"
              >
                Ver todo o blog
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7">
              {posts.map((post) => {
                const displayDate = post.published_at || post.created_at;
                const badgeColor = post.category?.color_hex ?? "#E8D49A";

                return (
                  <Link
                    key={post.id}
                    href={`/blog/${post.slug}`}
                    className="group flex flex-col rounded-2xl bg-white border border-forest-600/15 overflow-hidden shadow-sm hover:-translate-y-1 hover:shadow-xl hover:shadow-ink/8 transition-all duration-300 no-underline"
                  >
                    <div className="relative aspect-video bg-primary overflow-hidden">
                      {post.cover_image_url ? (
                        <Image
                          src={post.cover_image_url}
                          alt={post.title}
                          fill
                          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover object-center transition-transform duration-500 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-ink to-forest-900">
                          <span className="font-display text-xl font-bold text-gold/45 tracking-widest">
                            EHS
                          </span>
                        </div>
                      )}

                      {post.category?.name && (
                        <div className="absolute top-3 left-3 z-10">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider ${getBadgeTextColorClass(
                              badgeColor
                            )}`}
                            style={{ backgroundColor: badgeColor }}
                          >
                            {post.category.name}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col flex-1 p-5 sm:p-6">
                      <h3 className="font-display font-bold text-ink text-lg leading-snug mb-2.5 group-hover:text-forest-600 transition-colors line-clamp-2">
                        {post.title}
                      </h3>

                      {post.excerpt && (
                        <p className="text-forest-600/75 text-sm leading-relaxed line-clamp-3 mb-5 flex-1">
                          {post.excerpt}
                        </p>
                      )}

                      <div className="flex items-center justify-between pt-3.5 border-t border-forest-600/10 text-xs text-forest-600/70 mt-auto">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-gold-dark/80" />
                          {formatShortDate(displayDate)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-gold-dark/80" />
                          {post.reading_time_min ?? 5} min
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </Container>
        </section>
      )}

      {/* Back to team + Subtle consultation CTA */}
      <section
        className={cn(
          "bg-cream",
          posts.length > 0 ? "pb-20 pt-4" : "py-16 lg:py-20"
        )}
      >
        <Container>
          <div className="rounded-2xl bg-forest-900 border border-gold/20 p-8 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-8 shadow-xl shadow-ink/10">
            <div className="max-w-2xl">
              <span className="inline-block font-body text-xs font-semibold uppercase tracking-[0.2em] text-gold mb-2.5">
                Atendimento Jurídico
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-cream leading-tight mb-3">
                Precisa de orientação jurídica especializada?
              </h2>
              <p className="text-cream/75 text-base leading-relaxed">
                Agende uma conversa com {member.name} ou conheça os demais
                profissionais da {SITE_CONFIG.legalName}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 shrink-0">
              <Link
                href="/contato"
                className={cn(
                  buttonVariants({ variant: "secondary", size: "md" }),
                  "group no-underline"
                )}
              >
                <span>Agendar consulta</span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link
                href="/equipe"
                className={cn(
                  buttonVariants({ variant: "outline", size: "md" }),
                  "border-cream/25 text-cream hover:bg-cream/10 hover:text-cream hover:border-gold/45 no-underline"
                )}
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Voltar à equipe</span>
              </Link>
            </div>
          </div>
        </Container>
      </section>
    </div>
  );
}
