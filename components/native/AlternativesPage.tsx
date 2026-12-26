import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { PageSection } from "@/lib/content";
import type { NativeRouteProps } from "./registry";
import { DataTable, FaqList, ItemsList, PageHero, PageShell, TableDate, rich } from "./SharedBlocks";

// A comparison page: the side-by-side table is the answer the visitor came for,
// so it opens the body right under the title; then the copy's own questions
// (when the free read is enough, when the cloud read earns its price, why not
// the desktop app, which one to pick), the FAQ, and one closing action back to
// the tool by the tool's own verb. No section is a template of another page.
export default function AlternativesPage({ content }: NativeRouteProps) {
  const sections = content.sections as PageSection[];
  const faq = content.faq ?? [];
  const cta = content.ctas?.[0];

  return (
    <>
      <SiteHeader />
      <main id="main">
        <PageHero content={content} />
        <PageShell>
          {sections.map((section) => {
            if (section.id === "faq") {
              return (
                <section id="faq" className="ss-section ss-faq-section" aria-labelledby="faq-title" key={section.id}>
                  <div className="ss-body">
                    <h2 className="ss-h2" id="faq-title">{section.title}</h2>
                    {section.body ? <p>{rich(section.body)}</p> : null}
                  </div>
                  <FaqList items={faq} />
                </section>
              );
            }
            if (section.id === "start") {
              return (
                <section id="start" className="ss-section ss-closing" aria-labelledby="start-title" key={section.id}>
                  <div className="ss-body">
                    <h2 className="ss-h2" id="start-title">{section.title}</h2>
                    {section.body ? <p>{rich(section.body)}</p> : null}
                  </div>
                  {cta ? (
                    <p className="ss-closing-line">
                      <a className="ss-primary" href="/#tool">{cta.label}</a>
                    </p>
                  ) : null}
                </section>
              );
            }
            return (
              <section id={section.id} className="ss-section" aria-labelledby={`${section.id}-title`} key={section.id}>
                <div className="ss-body">
                  <h2 className="ss-h2" id={`${section.id}-title`}>{section.title}</h2>
                  {section.body ? <p>{rich(section.body)}</p> : null}
                </div>
                {section.table ? (
                  <div className="ss-body">
                    <DataTable table={section.table} />
                    <TableDate table={section.table} />
                  </div>
                ) : null}
                {section.items && section.items.length > 0 ? (
                  <ItemsList items={section.items} columns={colsFor(section.id, section.items.length)} />
                ) : null}
              </section>
            );
          })}
        </PageShell>
      </main>
      <SiteFooter />
    </>
  );
}

// The point grids vary by section so the page reads in rhythm, not in one
// repeated row of cards: the two "what it is" sections sit three across, the
// two "which one" sections two across, and a lone point keeps its own width.
function colsFor(id: string, count: number): 2 | 3 | 4 {
  if (id === "when-free" || id === "desktop-app") return 3;
  return count === 1 ? 4 : 2;
}
