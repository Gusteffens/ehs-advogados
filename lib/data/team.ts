import "server-only";

import { cache } from "react";
import {
  SITE_CONFIG,
  TEAM_IMAGES,
  type TeamMemberConfig,
} from "@/lib/site-config";
import { createPublicClient } from "@/lib/supabase/public";

export interface UnifiedTeamMember extends TeamMemberConfig {
  id: string;
  whatsapp: string;
  photo: string;
  deskPhoto: string;
}

interface RawAuthorRow {
  id: string;
  full_name: string;
  slug: string;
  oab: string | null;
  bio: string | null;
  specialties: string[] | null;
  avatar_url: string | null;
}

const INSTITUTIONAL_SLUGS = new Set(["escritorio-ehs"]);

function normalizeName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^(dr\.?|dra\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildFallbackMembers(): UnifiedTeamMember[] {
  return SITE_CONFIG.team.map((member) => ({
    ...member,
    id: member.slug,
    whatsapp: SITE_CONFIG.contact.whatsapp,
    photo: member.image,
    deskPhoto: member.deskImage,
  }));
}

export const getUnifiedTeamMembers = cache(
  async (): Promise<UnifiedTeamMember[]> => {
    const supabase = createPublicClient();
    if (!supabase) {
      return buildFallbackMembers();
    }

    let authorRows: RawAuthorRow[] = [];
    try {
      const { data, error } = await supabase
        .from("authors")
        .select("id, full_name, slug, oab, bio, specialties, avatar_url");

      if (error || !data) {
        return buildFallbackMembers();
      }

      authorRows = data as RawAuthorRow[];
    } catch {
      return buildFallbackMembers();
    }

    const matchedAuthorIds = new Set<string>();

    const mergedSiteTeam: UnifiedTeamMember[] = SITE_CONFIG.team.map(
      (member) => {
        const normalizedMemberName = normalizeName(member.name);

        const match =
          authorRows.find(
            (row) => row.slug.trim().toLowerCase() === member.slug.toLowerCase()
          ) ??
          authorRows.find(
            (row) => normalizeName(row.full_name) === normalizedMemberName
          );

        if (match) {
          matchedAuthorIds.add(match.id);
        }

        const customAvatar = match?.avatar_url?.trim() || "";
        const resolvedPhoto =
          customAvatar || TEAM_IMAGES[member.slug] || member.image;
        const resolvedDeskPhoto = customAvatar || member.deskImage;

        const dbSpecialties = (match?.specialties ?? [])
          .map((item) => item.trim())
          .filter(Boolean);

        return {
          ...member,
          id: match?.id ?? member.slug,
          name: match?.full_name?.trim() || member.name,
          oab: match?.oab?.trim() || member.oab,
          bio: match?.bio?.trim() || member.bio,
          specialties:
            dbSpecialties.length > 0 ? dbSpecialties : member.specialties,
          image: resolvedPhoto,
          deskImage: resolvedDeskPhoto,
          photo: resolvedPhoto,
          deskPhoto: resolvedDeskPhoto,
          whatsapp: SITE_CONFIG.contact.whatsapp,
        };
      }
    );

    const extraMembers: UnifiedTeamMember[] = authorRows
      .filter((row) => {
        if (matchedAuthorIds.has(row.id)) return false;
        if (INSTITUTIONAL_SLUGS.has(row.slug.trim().toLowerCase())) return false;
        const hasName = Boolean(row.full_name?.trim());
        const hasProfileInfo = Boolean(row.oab?.trim() || row.bio?.trim());
        return hasName && hasProfileInfo;
      })
      .map((row) => {
        const customAvatar = row.avatar_url?.trim() || "";
        const resolvedPhoto =
          customAvatar ||
          TEAM_IMAGES[row.slug] ||
          "/images/logo-ehs-monogram.png";

        const dbSpecialties = (row.specialties ?? [])
          .map((item) => item.trim())
          .filter(Boolean);

        return {
          id: row.id,
          slug: row.slug,
          name: row.full_name.trim(),
          role: "Advogado(a)",
          oab: row.oab?.trim() || "",
          email: SITE_CONFIG.contact.email,
          whatsapp: SITE_CONFIG.contact.whatsapp,
          image: resolvedPhoto,
          deskImage: resolvedPhoto,
          photo: resolvedPhoto,
          deskPhoto: resolvedPhoto,
          specialties: dbSpecialties,
          bio: row.bio?.trim() || "",
          credentials: [],
          gradient: "from-forest-700 to-forest-900",
        };
      });

    return [...mergedSiteTeam, ...extraMembers];
  }
);
