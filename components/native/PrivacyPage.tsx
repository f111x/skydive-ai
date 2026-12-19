import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { DocLayout } from "./SharedBlocks";

// A policy page: a reading column, and every section in the order the
// approved copy wrote it.
export default function PrivacyPage({ content }: NativeRouteProps) {
  return (
    <>
      <SiteHeader />
      <main id="content">
        <DocLayout content={content} />
      </main>
      <SiteFooter />
    </>
  );
}
