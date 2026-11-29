import type { MetadataRoute } from "next";
import { SITE_CONFIG } from "@/lib/site-config";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Erlo, Haas & Steffens | Advocacia",
    short_name: "EHS Advocacia",
    description: `Escritório de advocacia especializado em Direito Civil, Penal, Agronegócio e Ambiental em ${SITE_CONFIG.address.city} - ${SITE_CONFIG.address.state}. ${SITE_CONFIG.oab}.`,
    start_url: "/",
    display: "standalone",
    background_color: "#F9F8F5",
    theme_color: "#0D1812",
    lang: "pt-BR",
    icons: [
      {
        src: "/images/logo-ehs-monogram.png",
        sizes: "any",
        type: "image/png",
      },
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
