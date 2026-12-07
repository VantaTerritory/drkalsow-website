// Atribución de sesión para los leads (dic-2026), portada de relier-website.
//
// El navegador guarda la PRIMERA entrada de la sesión (la que trae UTM / click
// IDs): si la paciente navega antes de escribir, esos parámetros ya no están
// en la URL del form. El servidor la vuelve a limpiar y calcula la fuente
// detectada con `classifySource` (lib/contact/source.ts).
//
// Consentimiento: este sitio no tiene banner ni CMP (GTM, GA4 y Meta Pixel
// cargan sin condición, igual que en Squarespace), así que no hay una
// categoría de marketing que respetar. Si algún día se agrega, la captura y el
// envío tienen que pasar por ella (ver relier-website, lib/consent).
//
// Dominio de salud: nada de esto se manda a dataLayer, gtag, Meta Pixel,
// Clarity ni a ningún tercero. Solo viaja al endpoint propio del form.
//
// Minimización: landingPage conserva solo utm_* / click IDs (el resto de la
// query puede traer datos personales) y referrer queda en el origin.

export type LeadAttribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmTerm?: string;
  utmContent?: string;
  gclid?: string;
  gbraid?: string;
  wbraid?: string;
  fbclid?: string;
  msclkid?: string;
  /** Path + solo los parámetros de campaña de la primera página de la sesión. */
  landingPage?: string;
  /** Origin del referrer externo. */
  referrer?: string;
  /** Página del sitio desde la que se envía el form (sin query). */
  page?: string;
};

/** Únicos parámetros de URL que la atribución conserva. */
export const ATTRIBUTION_PARAMS: readonly [string, keyof LeadAttribution][] = [
  ["utm_source", "utmSource"],
  ["utm_medium", "utmMedium"],
  ["utm_campaign", "utmCampaign"],
  ["utm_term", "utmTerm"],
  ["utm_content", "utmContent"],
  ["gclid", "gclid"],
  ["gbraid", "gbraid"],
  ["wbraid", "wbraid"],
  ["fbclid", "fbclid"],
  ["msclkid", "msclkid"],
];

const ATTRIBUTION_KEYS = [
  ...ATTRIBUTION_PARAMS.map(([, key]) => key),
  "landingPage",
  "referrer",
  "page",
] as const;

const ALLOWED_QUERY = new Set(ATTRIBUTION_PARAMS.map(([param]) => param));

/** Path + solo los utm_* / click IDs conocidos. "" si no se puede leer. */
export function minimizePath(value: string): string {
  try {
    const url = new URL(value, "https://drkalsow.invalid");
    const kept = new URLSearchParams();
    for (const [k, v] of url.searchParams) {
      if (ALLOWED_QUERY.has(k)) kept.append(k, v);
    }
    const query = kept.toString();
    return url.pathname + (query ? `?${query}` : "");
  } catch {
    return "";
  }
}

/** Referrer reducido a origin: el path y la query pueden traer datos personales. */
export function minimizeReferrer(value: string): string {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

/**
 * drkalsow.com y cualquier subdominio (p. ej. la LP en plasticsurgery.) son
 * navegación propia, no una fuente: no cuentan como referrer.
 */
export function isInternalOrigin(origin: string): boolean {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return host === "drkalsow.com" || host.endsWith(".drkalsow.com");
  } catch {
    return false;
  }
}

/** Una línea: sin saltos ni caracteres de control (el valor va a un mail). */
function oneLine(value: string) {
  return value.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/ {2,}/g, " ").trim();
}

/**
 * Limpieza del lado del servidor: solo strings, una línea, 300 caracteres como
 * máximo, y landingPage / referrer / page minimizados de nuevo (nunca se
 * confía en lo que mandó el navegador).
 */
export function sanitizeAttribution(input: unknown): LeadAttribution | undefined {
  if (!input || typeof input !== "object") return undefined;
  const raw = input as Record<string, unknown>;
  const attr: LeadAttribution = {};
  for (const key of ATTRIBUTION_KEYS) {
    const v = raw[key];
    if (typeof v !== "string" || !v.trim()) continue;
    let clean = oneLine(v).slice(0, 300);
    if (key === "page") clean = minimizePath(clean).split("?")[0];
    else if (key === "landingPage") clean = minimizePath(clean);
    else if (key === "referrer") {
      clean = minimizeReferrer(clean);
      if (isInternalOrigin(clean)) clean = "";
    }
    if (clean) attr[key] = clean;
  }
  return Object.keys(attr).length ? attr : undefined;
}

/* ---------- Navegador ---------- */

const KEY = "drkalsow:attribution";

function read(): LeadAttribution | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as LeadAttribution) : null;
  } catch {
    return null;
  }
}

/**
 * Guarda la entrada de la sesión si todavía no hay una. Idempotente. Solo la
 * reemplaza una visita que vuelve a entrar con UTM / click ID (otro anuncio en
 * la misma sesión): última campaña gana, nunca una página interna.
 */
export function captureAttribution() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  const tagged = ATTRIBUTION_PARAMS.some(([param]) => url.searchParams.get(param));
  if (read() && !tagged) return;
  // landingPage siempre se guarda: es la marca de que la captura corrió y
  // separa "direct" de "unknown" en classifySource.
  const data: LeadAttribution = {
    landingPage: minimizePath(url.pathname + url.search),
  };
  for (const [param, key] of ATTRIBUTION_PARAMS) {
    const v = url.searchParams.get(param);
    if (v) data[key] = v;
  }
  const referrer = document.referrer ? minimizeReferrer(document.referrer) : "";
  if (referrer && referrer !== window.location.origin && !isInternalOrigin(referrer)) {
    data.referrer = referrer;
  }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Modo privado / storage bloqueado: se manda sin atribución guardada.
  }
}

/**
 * Atribución para adjuntar al envío. Siempre lleva `page` (dato operativo, sin
 * query). Si el storage está bloqueado, `captureAttribution` no pudo guardar y
 * el servidor lo verá como "unknown".
 */
export function currentAttribution(): LeadAttribution {
  const page = window.location.pathname;
  captureAttribution();
  return { ...(read() ?? {}), page };
}
