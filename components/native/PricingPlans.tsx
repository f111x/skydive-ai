"use client";

import { PlanCard, Plans } from "@/components/Layout";

// The plan cards on the pricing page. Names, prices, terms and allowances come
// from the approved pricing contract (content/pricing.json); the descriptive
// bodies come from the same approved copy. A monthly/annual toggle only
// switches which set of subscription cards shows — both sets stay in the
// page's HTML. The site is a free-first launch and payment is not live yet, so
// no checkout control is shown: the paid cards say the cloud read runs on this
// site's server when it ships, and the one path to a real result is the free
// tool on the home page.
type CopyItem = { title: string; body: string };
type Cta = { label: string; href: string; primary?: boolean };

const FREE_FEATURES = [
  "Numbered markers on your screenshot",
  "The next step written out, and a copyable script",
  "As many device reads as you like",
  "No install and no account",
];

const CLOUD_FEATURES = [
  "A stronger cloud read of the same screenshot",
  "30 cloud screen analyses a month",
  "A marked-up image export",
  "The copyable script",
];

const STUDIO_FEATURES = [
  "A stronger cloud read of the same screenshot",
  "120 cloud screen analyses a month",
  "Cloud reads ahead of the general queue",
  "A marked-up image export",
];

const PAID_NOTE = "The cloud read runs on this site's server when it ships.";

export default function PricingPlans({ copy }: { copy: CopyItem[]; ctas: Cta[] }) {
  const byTitle = new Map(copy.map((c) => [c.title, c.body]));

  return (
    <Plans
      periods={{ month: "Monthly", year: "Yearly" }}
      defaultPeriod="month"
    >
      <PlanCard
        name="Free"
        price="$0"
        period="per month"
        features={FREE_FEATURES}
        action={<a className="btn btn-secondary" href="/">Use the free tool</a>}
      >
        <p className="plan-note">{byTitle.get("Free") ?? "A real result on your own device."}</p>
      </PlanCard>

      <PlanCard
        name="Pro"
        price={<>$0.99 <s className="plan-strike">$2.99</s></>}
        period="first month"
        terms="then $2.99 a month"
        features={CLOUD_FEATURES}
        featured
        billing="month"
      >
        <p className="plan-note">{byTitle.get("Pro · Recommended") ?? ""}</p>
        <p className="plan-soon">{PAID_NOTE}</p>
      </PlanCard>

      <PlanCard
        name="Pro"
        price="$2.50"
        period="a month"
        terms="billed $29.99 yearly · save 16%"
        features={CLOUD_FEATURES}
        featured
        billing="year"
      >
        <p className="plan-note">{byTitle.get("Pro yearly") ?? ""}</p>
        <p className="plan-soon">{PAID_NOTE}</p>
      </PlanCard>

      <PlanCard
        name="Studio"
        price="$7.99"
        period="per month"
        features={STUDIO_FEATURES}
        billing="month"
      >
        <p className="plan-note">{byTitle.get("Studio") ?? ""}</p>
        <p className="plan-soon">{PAID_NOTE}</p>
      </PlanCard>

      <PlanCard
        name="Studio"
        price="$6.67"
        period="a month"
        terms="billed $79.99 yearly · save 17%"
        features={STUDIO_FEATURES}
        billing="year"
      >
        <p className="plan-note">{byTitle.get("Studio yearly · Best value") ?? ""}</p>
        <p className="plan-soon">{PAID_NOTE}</p>
      </PlanCard>
    </Plans>
  );
}
