"use client";

import { useState } from "react";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { PageSection } from "@/lib/content";
import type { NativeRouteProps } from "./registry";
import { PageHero, PageShell, RenderSections } from "./SharedBlocks";

// Contact: the genuine way to reach the site is the form on this page, which
// the site's own Worker stores (POST /api/_site/contact) and which writes its
// result into the status line beside it.
export default function ContactPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections as PageSection[];
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setStatus("");
    try {
      const res = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: data.get("name"), email: data.get("email"), message: data.get("message") }),
      });
      if (res.ok) {
        setStatus(t.contactSent);
        form.reset();
      } else {
        setStatus(t.contactFail);
      }
    } catch {
      setStatus(t.contactFail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageHero content={content} />
        <PageShell>
          <div className="contact-layout">
            <RenderSections sections={sections.filter((s) => s.id !== "send-it")} />
      {/* The frozen "send-it" section renders here as the form. */}
      <section id="send-it" className="ss-section" aria-labelledby="contact-form-title">
              <div className="ss-body">
                <h2 className="ss-h2" id="contact-form-title">Send it now</h2>
              </div>
              <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
                <label className="field">
                  <span className="field-label">{t.contactNameLabel}</span>
                  <input
                    type="text"
                    name="name"
                    required
                    autoComplete="name"
                    placeholder={t.contactNamePlaceholder}
                  />
                </label>
                <label className="field">
                  <span className="field-label">{t.contactEmailLabel}</span>
                  <input
                    type="email"
                    name="email"
                    required
                    autoComplete="email"
                    placeholder={t.contactEmailPlaceholder}
                  />
                </label>
                <label className="field">
                  <span className="field-label">{t.contactMessageLabel}</span>
                  <textarea name="message" required rows={6} placeholder={t.contactMessagePlaceholder} />
                </label>
                <button className="btn btn-primary" type="submit" aria-busy={busy} disabled={busy}>
                  {busy ? t.contactSending : t.contactSend}
                </button>
                <p className="contact-status" data-shipsite-status role="status" aria-live="polite">
                  {status}
                </p>
              </form>
            </section>
          </div>
        </PageShell>
      </main>
      <SiteFooter />
    </>
  );
}
