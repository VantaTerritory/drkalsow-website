"use client";

import { useEffect } from "react";
import { captureAttribution } from "@/lib/contact/attribution";

/**
 * Guarda la entrada de la sesión (UTM, click IDs, referrer externo) apenas
 * carga cualquier página, así un lead que entra por un anuncio a una landing
 * y escribe después desde /call-our-office conserva su atribución. No
 * renderiza nada. Lee `window.location` en vez de `useSearchParams` para no
 * sacar del render estático a las páginas del layout. Nada de esto va a
 * dataLayer, gtag, Meta Pixel ni Clarity: solo lo lee el form.
 */
export function AttributionCapture() {
  useEffect(() => {
    captureAttribution();
  }, []);
  return null;
}
