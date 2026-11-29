"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";

interface UnsavedChangesGuardProps {
  isDirty: boolean;
}

export function UnsavedChangesGuard({ isDirty }: UnsavedChangesGuardProps) {
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [isNavigating, startTransition] = useTransition();
  const isDirtyRef = useRef(isDirty);

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (!isDirtyRef.current) return;

      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      if (anchor.hasAttribute("download")) return;

      const targetAttr = anchor.getAttribute("target");
      if (targetAttr && targetAttr !== "_self") return;

      const rawHref = anchor.getAttribute("href");
      if (
        !rawHref ||
        rawHref.startsWith("#") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:") ||
        rawHref.startsWith("javascript:")
      ) {
        return;
      }

      let destination: URL;
      try {
        destination = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }

      if (destination.origin !== window.location.origin) return;

      const current = new URL(window.location.href);
      if (
        destination.pathname === current.pathname &&
        destination.search === current.search
      ) {
        return;
      }

      const nextHref = `${destination.pathname}${destination.search}${destination.hash}`;
      event.preventDefault();
      event.stopPropagation();

      // Prefetch target route immediately while the user reads the prompt
      router.prefetch(nextHref);
      setPendingHref(nextHref);
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [router]);

  const isDialogOpen = (isDirty && pendingHref !== null) || isNavigating;

  return (
    <ConfirmDialog
      open={isDialogOpen}
      variant="default"
      title="Sair sem salvar alterações?"
      description="Você tem alterações não salvas neste artigo. Se sair agora, elas ficarão apenas no rascunho local do navegador."
      confirmLabel="Sair mesmo assim"
      pendingLabel="Saindo..."
      cancelLabel="Continuar editando"
      isPending={isNavigating}
      onConfirm={() => {
        const nextHref = pendingHref;
        if (!nextHref) return;
        isDirtyRef.current = false;
        startTransition(() => {
          router.push(nextHref);
        });
      }}
      onCancel={() => {
        if (!isNavigating) {
          setPendingHref(null);
        }
      }}
    />
  );
}
