"use client";

import { useState } from "react";

// The plan cards on the pricing page. Prices, allowances and the checkout
// plan ids come from the approved pricing contract; the descriptive bodies
// come from the approved copy (content/pricing.json). A monthly/annual toggle
// only switches which set of subscription cards shows — both sets stay in the
// page's HTML, and each paid plan's call to action goes straight to that
// plan's checkout.
type CopyItem = { title: string; body: string };
type Cta = { label: string; href: string; primary?: boolean };

const PLANS: {
  id: string;
  name: string;
  monthly: string;
  annual: string;
  billed: string;
  checkout: string;
  checkoutAnnual: string;
  offer: string;
  offerAnnual: string;
  badge?: string;
}[] = [
  {
    id: "pro",
    name: "Pro",
    monthly: "$18",
    annual: "$15",
    billed: "$180 billed yearly",
    checkout: "/api/pay/checkout?plan=pro",
    checkoutAnnual: "/api/pay/checkout?plan=pro-annual",
    offer: "pro",
    offerAnnual: "pro-annual",
    badge: "Recommended",
  },
  {
    id: "studio",
    name: "Studio",
    monthly: "$45",
    annual: "$37.50",
    billed: "$450 billed yearly",
    checkout: "/api/pay/checkout?plan=studio",
    checkoutAnnual: "/api/pay/checkout?plan=studio-annual",
    offer: "studio",
    offerAnnual: "studio-annual",
  },
];

export default function PricingPlans({ copy, ctas }: { copy: CopyItem[]; ctas: Cta[] }) {
  const [annual, setAnnual] = useState(false);
  const byTitle = new Map(copy.map((c) => [c.title, c.body]));
  const freeCta = ctas.find((c) => c.href === "/")?.label ?? "Use it free";

  return (
    <div className="pricing-wrap">
      <div className="ss-plan-periods" role="radiogroup" aria-label="Billing period">
        <label>
          <input type="radio" name="billing" value="month" checked={!annual} onChange={() => setAnnual(false)} />
          Monthly
        </label>
        <label>
          <input type="radio" name="billing" value="year" checked={annual} onChange={() => setAnnual(true)} />
          Yearly <span>save 17%</span>
        </label>
      </div>

      <div className="plan-grid">
        <article className="plan-card">
          <p className="plan-name">Free</p>
          <p className="plan-price">
            <span className="plan-amount">$0</span>
            <span className="plan-period">per month</span>
          </p>
          <p className="plan-body">{byTitle.get("Free") ?? "A real result on your own device."}</p>
          <ul className="plan-features">
            <li>On-device analysis</li>
            <li>Numbered markers and a next-step line</li>
            <li>No sign-in and no card</li>
          </ul>
          <a className="plan-cta plan-cta-secondary" href="/">
            {freeCta}
          </a>
        </article>

        {PLANS.map((p) => (
          <article className="plan-card plan-card-paid" key={p.id}>
            {p.badge && <p className="plan-badge">{p.badge}</p>}
            <p className="plan-name">{p.name}</p>
            <p className="plan-price">
              <span className="plan-amount" hidden={annual}>{p.monthly}</span>
              <span className="plan-amount" hidden={!annual}>{p.annual}</span>
              <span className="plan-period">per month</span>
            </p>
            <p className="plan-billed" hidden={!annual}>{p.billed}</p>
            <p className="plan-body">{byTitle.get(p.name) ?? ""}</p>
            <p className="plan-cta plan-cta-soon">Coming soon</p>
          </article>
        ))}

        <article className="plan-card plan-card-pack">
          <p className="plan-name">30 credits</p>
          <p className="plan-price">
            <span className="plan-amount">$8</span>
            <span className="plan-period">once, no renewal</span>
          </p>
          <p className="plan-body">{byTitle.get("30 credits") ?? "A one-time pack, when one screen is all you need."}</p>
          <ul className="plan-features">
            <li>30 cloud analyses</li>
            <li>Credits never expire</li>
            <li>No subscription</li>
          </ul>
          <p className="plan-cta plan-cta-soon">Coming soon</p>
        </article>
      </div>
    </div>
  );
}
