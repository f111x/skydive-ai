import { SiteFooter, SiteHeader } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { DocLayout } from "./SharedBlocks";

export default function CookiesPage({ content }: NativeRouteProps) {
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
