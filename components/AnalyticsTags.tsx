"use client";

import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

// The owner's analytics tags (lib/site-config.json, key `analyticsTags`),
// loaded on a production build only: the preview and the platform's own
// traffic report nothing to the owner's accounts, so the owner's numbers are
// the site's production visitors alone.
//
// Each configured vendor's bootstrap is written as ordinary code in the effect
// below, then its <script> is appended to <head> — the order the vendors'
// own setup snippets document. The bootstrap is never script text: the site's
// CSP hashes executable inline <script> bytes, and a bootstrap stored as a
// string would run in neither the order nor the context the vendor expects.
//
// The component renders nothing: measurement must never change the page.

const IS_PRODUCTION_BUILD = process.env.NEXT_PUBLIC_BUILD_ENV === "production";

/** A script with this exact src already in <head>: a tag a previous mount or
 *  the edge itself placed there. Adding it again would double-count a visit. */
function hasScript(src: string): boolean {
  for (const node of Array.from(document.head.querySelectorAll("script"))) {
    if (node.getAttribute("src") === src) return true;
  }
  return false;
}

/** Append one external script to <head> after its bootstrap has run. */
function appendScript(src: string, attributes: Record<string, string> = {}): void {
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attributes)) {
    script.setAttribute(name, value);
  }
  document.head.appendChild(script);
}

function loadTags(tags: NonNullable<typeof siteConfig.analyticsTags> | null | undefined): void {
  if (!IS_PRODUCTION_BUILD || !tags) return;
  const w = window as any;

  // Google Analytics 4 (gtag). The bootstrap queues the first events in
  // dataLayer so they are sent as soon as gtag.js executes.
  if (tags.ga4) {
    const src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`;
    if (!hasScript(src)) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () {
        w.dataLayer.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      appendScript(src);
    }
  }

  // Microsoft Clarity.
  if (tags.clarity) {
    const src = `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`;
    if (!hasScript(src)) {
      w.clarity = w.clarity || function () {
        (w.clarity.q = w.clarity.q || []).push(arguments);
      };
      appendScript(src);
    }
  }

  // Google Tag Manager.
  if (tags.gtm) {
    const src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`;
    if (!hasScript(src)) {
      w.dataLayer = w.dataLayer || [];
      w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(src);
    }
  }

  // Cloudflare Web Analytics beacon.
  if (tags.cloudflare) {
    const src = "https://static.cloudflareinsights.com/beacon.min.js";
    if (!hasScript(src)) {
      appendScript(src, { "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }) });
    }
  }

  // Plausible: both the script's own src and its data-domain come from the
  // config, never written here.
  const plausible = tags.plausible;
  if (plausible?.src && plausible?.domain && !hasScript(plausible.src)) {
    appendScript(plausible.src, { "data-domain": plausible.domain });
  }
}

export function AnalyticsTags(): null {
  useEffect(() => {
    loadTags(siteConfig.analyticsTags);
  }, []);
  return null;
}