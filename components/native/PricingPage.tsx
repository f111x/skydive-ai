import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { PageSection } from "@/lib/content";
import type { NativeRouteProps } from "./registry";
import { BackToTool, FaqList, PageHero, PageShell, RenderSections, Section, rich } from "./SharedBlocks";
import PricingPlans from "./PricingPlans";

// The pricing page: the four tiers as scannable cards with a monthly/annual
// toggle (both sets in the HTML, the toggle only switches which shows), then
// the comparison table and the FAQ in the order the approved copy wrote them.
export default function PricingPage({ content }: NativeRouteProps) {
  const sections = content.sections as PageSection[];
  const faq = content.faq ?? [];
  const plansSection = sections.find((s) => s.id === "plans");
  const plans = (plansSection?.items ?? []) as { title: string; body: string }[];
  const ctas = content.ctas ?? [];

  return (
    <>
      <SiteHeader />
      <main id="content">
        <PageHero content={content} />
        <PageShell>
          <RenderSections
            sections={sections}
            render={(section, index) => {
              if (section.id === "plans") {
                return (
                  <section id="plans" className="ss-section" aria-labelledby="plans-title">
                    <div className="ss-body">
                      <h2 className="ss-h2" id="plans-title">{section.title}</h2>
                      {section.body ? <p>{rich(section.body)}</p> : null}
                    </div>
                    <PricingPlans copy={plans} ctas={ctas} />
                  </section>
                );
              }
              if (section.id === "faq") {
                return (
                  <section id="faq" className="ss-section ss-faq-section" aria-labelledby="faq-title">
                    <div className="ss-body">
                      <h2 className="ss-h2" id="faq-title">{section.title}</h2>
                      {section.body ? <p>{rich(section.body)}</p> : null}
                    </div>
                    <FaqList items={faq} />
                  </section>
                );
              }
              return <Section section={section} index={index} />;
            }}
          />
          <BackToTool label="Mark a screenshot yourself" href="/#tool" />
        </PageShell>
      </main>
      <SiteFooter />
    </>
  );
}
