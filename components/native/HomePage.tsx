import { HeroTool } from "@/components/Layout";
import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { PageSection } from "@/lib/content";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { BackToTool, FaqList, PageShell, RenderSections } from "./SharedBlocks";
import SkydiveGuidanceTool from "./SkydiveGuidanceTool";

// The home page: the tool is the first screen (one compact headline line
// reading as the tool's title, then the working tool, nothing else above it),
// and the page's questions follow it in the order the approved copy wrote them.
export default function HomePage({ content, config }: NativeRouteProps) {
  const sections = content.sections as PageSection[];
  const faq = content.faq ?? [];
  // The closing action points back at this page's own tool, never at a plan.
  const backToTool = content.ctas?.[0]?.href?.startsWith("#") ? content.ctas[0].href : "#tool";
  const closingLabel =
    content.ctas?.[0]?.label && content.ctas[0].href?.startsWith("#") ? content.ctas[0].label : "Mark another screenshot";

  return (
    <>
      <SiteHeader />
      <main id="content">
        <HeroTool title={content.h1} id="tool" intro={content.heroText}>
          <SkydiveGuidanceTool t={uiStringsFor(config.language)} />
        </HeroTool>

        <PageShell>
          <RenderSections sections={sections} />

          {faq.length > 0 ? (
            <section className="ss-section ss-faq-section" aria-labelledby="faq-title">
              <div className="ss-body">
                <h2 className="ss-h2" id="faq-title">Questions</h2>
              </div>
              <FaqList items={faq} />
            </section>
          ) : null}

          <BackToTool label={closingLabel} href={backToTool} />
        </PageShell>
      </main>
      <SiteFooter />
    </>
  );
}