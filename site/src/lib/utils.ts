
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCake(amount: number) {
  return `${amount.toLocaleString("en-US")} Cake`;
}

/** Claim bench. Respects the Vite base so GitHub Pages and the local app both resolve. */
export const bakeryPath = `${import.meta.env.BASE_URL}app/`;

/**
 * Static hosting (GitHub Pages) builds with PAGES_BASE, e.g. "/llmcake/".
 * There is no /v1 API there, so the landing page reads the static catalog
 * shipped under app/static-assets/ and the browser-local public ledger.
 */
export const siteBase = import.meta.env.BASE_URL || "/";
export const isStaticSite = siteBase !== "/";

/** Prefix a root-absolute public file ("/favicon.svg") with the site base. */
export function siteAsset(path: string) {
  const base = siteBase.endsWith("/") ? siteBase : `${siteBase}/`;
  return base + path.replace(/^\/+/, "");
}

/** URL of a file under the bakery's static-assets folder. */
export function bakeryStaticAsset(path: string) {
  const base = siteBase.endsWith("/") ? siteBase : `${siteBase}/`;
  return `${base}app/static-assets/${path.replace(/^\.?\/?/, "").replace(/^static-assets\//, "")}`;
}

/** Rewrite catalog URLs ("./static-assets/..." or "/v1/...") for static hosting. */
export function staticCatalogUrl(url: string | undefined) {
  if (!url) return "";
  if (!isStaticSite) return url;
  if (url.startsWith("./static-assets/")) return bakeryStaticAsset(url.slice("./static-assets/".length));
  if (url.startsWith("static-assets/")) return bakeryStaticAsset(url.slice("static-assets/".length));
  if (url.startsWith("/v1/stages/")) return bakeryStaticAsset("stages/" + url.slice("/v1/stages/".length));
  if (url.startsWith("/v1/gear/")) return bakeryStaticAsset("gear/" + url.slice("/v1/gear/".length));
  return url;
}

/** Avatar library lives on a hash route so static hosts need no extra file. */
export const avatarLibraryPath = isStaticSite ? `${siteBase}#/avatars` : "/avatars";
export const homePath = isStaticSite ? siteBase : "/";


/** Public root deployments also use D1; retain the original provider mode for the hero card. */
export const isStaticLive = isStaticSite || Boolean(import.meta.env.VITE_SHARED_PAGES) || import.meta.env.VITE_STATIC_MODE === "1";
