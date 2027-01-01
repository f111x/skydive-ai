import { Fragment } from "react";
import type { ReactNode } from "react";
import type { PageContent, PageSection, PageTable } from "@/lib/content";

// One reading system for every page below the first screen: the site's copy is
// approved and each page renders it from its own content file, so these blocks
// only decide how a paragraph, a list, a table or a question reads. They are
// styled through the platform kit's .ss-* classes so the header, the footer and
// the sections all sit on the same grid and rhythm.

const RICH = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g;
const LINK = /^\[([^\]]+)\]\(([^)]+)\)$/;

// The approved copy carries inline markdown links and bold only. Anything else
// stays plain text: content is never rendered as HTML.
export function rich(text: string): ReactNode {
  if (!text) return null;
  const parts = text.split(RICH);
  if (parts.length === 1) return text;
  return parts.map((part, index) => {
    if (!part) return null;
    const link = LINK.exec(part);
    if (link) return <a key={index} href={link[2]}>{link[1]}</a>;
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={index}>{part.slice(2, -2)}</strong>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function PageShell({ children }: { children: ReactNode }) {
  return <div className="ss-container ss-page">{children}</div>;
}

// A page title above the tool: one compact line, nothing else on the line.
export function PageHero({ content }: { content: PageContent }) {
  return (
    <header className="ss-section ss-hero">
      <h1 className="ss-h1">{content.h1}</h1>
      {content.heroText ? <p className="ss-lead">{rich(content.heroText)}</p> : null}
    </header>
  );
}

export function SectionBody({ children }: { children: ReactNode }) {
  return <div className="ss-body">{children}</div>;
}

// A group of titled points. The copy writes each item as a title plus its body.
// A single point keeps the whole row; a longer list sits two across and, when
// the count is odd, its last point spans the row so no point sits alone.
export function ItemsList({ items, columns }: { items: { title: string; body: string }[]; columns?: 1 | 2 | 3 | 4 }) {
  const cols = columns ?? (items.length === 1 ? 1 : 2);
  const odd = cols === 2 && items.length % 2 === 1;
  return (
    <ul className="ss-points" data-columns={cols} data-odd={odd ? "" : undefined} aria-label={undefined}>
      {items.map((item) => (
        <li key={item.title} className="ss-point">
          <h3 className="ss-point-title">{item.title}</h3>
          <p>{rich(item.body)}</p>
        </li>
      ))}
    </ul>
  );
}

export function StepList({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="ss-steps">
      {steps.map((step, index) => (
        <li key={step.title} className="ss-step">
          <span className="ss-step-index" aria-hidden="true">{index + 1}</span>
          <div>
            <h3 className="ss-point-title">{step.title}</h3>
            <p>{rich(step.body)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function DataTable({ table }: { table: PageTable }) {
  return (
    <figure className="ss-scroll ss-table-wrap">
      <table className="data-table">
        <thead className="table-head">
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody className="table-body">
          {table.rows.map((row, index) => (
            <tr key={row.recordKey ?? index} className={row.status ? `row-${row.status}` : undefined}>
              {row.cells.map((cell, cellIndex) => (
                <td key={cellIndex} className={cellIndex === 0 ? "row-label" : undefined}>{rich(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.caption ? <figcaption className="table-caption">{table.caption}</figcaption> : null}
    </figure>
  );
}

// A policy table's own checked date sits once, beside the table, never repeated.
export function TableDate({ table }: { table: PageTable }) {
  if (!table.lastCheckedAt) return null;
  const label = `Checked ${new Date(table.lastCheckedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`;
  return (
    <p className="table-date">
      <time dateTime={table.lastCheckedAt}>{label}</time>
    </p>
  );
}

export function FaqList({ items }: { items: { question: string; answer: string }[] }) {
  return (
    <div className="ss-faq-list">
      {items.map((item) => (
        <details key={item.question} className="ss-faq-item">
          <summary>
            <h3 className="ss-point-title">{item.question}</h3>
          </summary>
          <div className="ss-faq-answer">
            <p>{rich(item.answer)}</p>
          </div>
        </details>
      ))}
    </div>
  );
}

export type SectionRender = (section: PageSection, index: number) => ReactNode;

// One section of approved copy, rendered in the order its content file wrote
// it: heading, the body, then whatever proof the section carries.
export function Section({ section, index }: { section: PageSection; index: number }) {
  return (
    <section id={section.id} className="ss-section" aria-labelledby={`${section.id}-title`}>
      <div className="ss-body">
        <h2 className="ss-h2" id={`${section.id}-title`}>{section.title}</h2>
        <p>{rich(section.body)}</p>
      </div>
      {section.items && section.items.length > 0 ? <ItemsList items={section.items} /> : null}
      {section.table ? (
        <div className="ss-body">
          <DataTable table={section.table} />
          <TableDate table={section.table} />
        </div>
      ) : null}
      {section.steps && section.steps.length > 0 ? <StepList steps={section.steps} /> : null}
    </section>
  );
}

export function RenderSections({ sections, render }: { sections: PageSection[]; render?: SectionRender }) {
  return (
    <>
      {sections.map((section, index) => {
        if (render) return render(section, index);
        return <Section key={section.id ?? index} section={section} index={index} />;
      })}
    </>
  );
}

// The page ends back at the tool with the tool's own verb, as a link to it.
export function BackToTool({ label, href = "#tool" }: { label: string; href?: string }) {
  return (
    <section className="ss-section ss-closing" aria-label="Try it again">
      <p className="ss-closing-line">
        <a className="ss-primary" href={href}>{label}</a>
      </p>
    </section>
  );
}

// A policy page: title, its sections in the copy's order, the questions, then a
// link back to the tool. The layout is deliberately one reading column.
export function DocLayout({ content }: { content: PageContent }) {
  const sections = content.sections ?? [];
  return (
    <>
      <PageHero content={content} />
      <RenderSections sections={sections} />
      {content.faq && content.faq.length > 0 ? (
        <section className="ss-section ss-faq-section" aria-labelledby="faq-title">
          <div className="ss-body">
            <h2 className="ss-h2" id="faq-title">{faqHeading(sections)}</h2>
          </div>
          <FaqList items={content.faq} />
        </section>
      ) : null}
      <BackToTool label="Mark a screenshot yourself" href="/#tool" />
    </>
  );
}

function faqHeading(sections: PageSection[]): string {
  const faqSection = sections.find((section) => section.id === "faq" || /question|faq/i.test(section.id));
  return faqSection?.title ?? "Questions";
}