"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { siteConfig, type SiteConfig } from "@/lib/site-config";
import { uiStringsFor } from "@/lib/ui-strings";

// Site chrome: the header strip (config.nav + the brand logo) and the footer
// (config.footerGroups, so the legal routes are reachable from every page).
// Free-first launch: there is no sign-in and no checkout control here.

function NavRow({
  items,
  current,
  onNavigate,
}: {
  items: { label: string; href: string }[];
  current?: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="nav-links" aria-label="Main">
      {items.map((item) => (
        <a
          key={item.href}
          href={item.href}
          className="nav-link"
          aria-current={current === item.href ? "page" : undefined}
          onClick={onNavigate}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
}

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" width="26" height="26" focusable="false">
        <circle cx="16" cy="16" r="14" className="brand-ring" />
        <circle cx="16" cy="16" r="9.5" className="brand-ring brand-ring-2" />
        <circle cx="16" cy="16" r="2.6" className="brand-dot" />
      </svg>
    </span>
  );
}

export function SiteHeader({
  config = siteConfig,
  currentPath,
}: {
  config?: SiteConfig;
  currentPath?: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const ui = uiStringsFor(config.language);
  const nav: { label: string; href: string }[] = (config.nav ?? []).map((n) => ({
    label: n.label,
    href: n.href,
  }));
  for (const g of config.navGroups ?? []) {
    for (const it of g.items) if (!nav.some((x) => x.href === it.href)) nav.push(it);
  }
  const more: { label: string; href: string }[] = (config.navMore ?? [])
    .filter((m) => !nav.some((x) => x.href === m.href))
    .map((m) => ({ label: m.label, href: m.href }));
  // The header does not ask each page to say where it is.
  const current =
    (currentPath ?? pathname ?? "").replace(/\/$/, "") || "/";
  const flat = [...nav, ...more];

  return (
    <header className="site-header" data-shipsite-header>
      {/* The first thing a keyboard visitor can reach, before the brand link. */}
      <a href="#main" className="skip-link">
        {ui.skipToContent}
      </a>
      <div className="header-inner">
        <a href="/" className="brand" aria-label={config.brandName}>
          {config.brandLogo ? (
            <img
              className="brand-logo"
              src={config.brandLogo}
              alt=""
              width="26"
              height="26"
            />
          ) : (
            <BrandMark />
          )}
          <span className="brand-name">{config.brandName}</span>
        </a>

        <div className="header-right">
          <div className={open ? "nav-desktop nav-open" : "nav-desktop"}>
            <NavRow items={nav} current={current} onNavigate={() => setOpen(false)} />
            {more.length > 0 && (
              <details className="nav-more">
                <summary className="nav-more-sum">{ui.moreLabel}</summary>
                <NavRow items={more} current={current} onNavigate={() => setOpen(false)} />
              </details>
            )}
          </div>

          <button
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-label={open ? ui.closeMenu : ui.menuLabel}
            onClick={() => setOpen(!open)}
          >
            <span className="nav-toggle-bars" aria-hidden="true" />
          </button>
        </div>
      </div>
      {open && (
        <div className="nav-mobile" onClick={() => setOpen(false)}>
          <NavRow items={flat} current={current} onNavigate={() => setOpen(false)} />
        </div>
      )}
    </header>
  );
}

export function SiteFooter({
  config = siteConfig,
}: {
  config?: SiteConfig;
  currentPath?: string;
}) {
  const ui = uiStringsFor(config.language);
  const groups = config.footerGroups ?? [];
  return (
    <footer className="site-footer" data-shipsite-footer>
      <div className="footer-inner">
        <div className="footer-brand">
          {config.brandLogo ? (
            <img
              className="brand-logo"
              src={config.brandLogo}
              alt=""
              width="26"
              height="26"
            />
          ) : (
            <BrandMark />
          )}
          <span className="brand-name">{config.brandName}</span>
          <p className="footer-tag">{config.title}</p>
        </div>
        {groups.map((group) => (
          <nav className="footer-group" key={group.title} aria-label={group.title}>
            <p className="footer-group-label">{group.title}</p>
            <ul className="footer-list">
              {group.links.map((link) => (
                <li key={link.href}>
                  <a className="footer-link" href={link.href}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      {config.footerNote && <p className="footer-note">{config.footerNote}</p>}
      <p className="footer-built">{ui.footerBuiltWith}</p>
    </footer>
  );
}