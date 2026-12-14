import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeDollarSign,
  Banknote,
  Box,
  CalendarClock,
  Check,
  MapPin,
  PackageCheck,
  Truck,
  WalletCards,
} from "lucide-react";

import V3Footer from "@/components/stereophonie-v3/layout/v3-footer";
import { V3Header } from "@/components/stereophonie-v3/layout/v3-header";
import { getPublicStoreSettings } from "@/lib/store-settings";

export const metadata: Metadata = {
  title: "Delivery",
  description:
    "Learn about Stereophonie delivery coverage, timing, fees, and payment options across Lebanon.",
};

function createDeliveryFacts(
  settings: Awaited<ReturnType<typeof getPublicStoreSettings>>,
) {
  return [
    {
      icon: MapPin,
      label: "Coverage",
      value: settings.deliveryCountries.join(", "),
      description: `Delivery is currently configured for ${settings.deliveryCountries.join(", ")}.`,
    },
    {
      icon: BadgeDollarSign,
      label: `Orders below $${settings.freeDeliveryThreshold}`,
      value: `$${settings.deliveryFee} delivery`,
      description: "A flat delivery fee is added at checkout.",
    },
    {
      icon: PackageCheck,
      label: `Orders from $${settings.freeDeliveryThreshold}`,
      value: "Free delivery",
      description: "Qualifying orders are delivered without a shipping fee.",
    },
    {
      icon: CalendarClock,
      label: "Estimated timing",
      value: settings.deliveryEstimate,
      description:
        "Timing may vary by location, weekend, and courier availability.",
    },
  ];
}

const deliverySteps = [
  {
    title: "Place your order",
    description: "Confirm your products, address, and active Lebanese number.",
    icon: Box,
  },
  {
    title: "We prepare it",
    description: "Our team confirms availability and prepares the package.",
    icon: Check,
  },
  {
    title: "The courier delivers",
    description: "Your order travels to the address provided at checkout.",
    icon: Truck,
  },
];

export default async function DeliveryPage() {
  const settings = await getPublicStoreSettings();

  const deliveryFacts = createDeliveryFacts(settings);

  return (
    <div className="st-retail-shell">
      <V3Header />

      <main className="st-retail-page st-retail-compact-v1 st-support-page st-delivery-page">


        <section className="st-retail-section st-delivery-page__facts">
          <div className="st-retail-section__heading">
            <div>
              <p className="st-retail-eyebrow">At a glance</p>
              <h1>Delivery information</h1>
            </div>
          </div>

          <div className="st-delivery-page__fact-grid">
            {deliveryFacts.map((fact) => {
              const Icon = fact.icon;
              return (
                <article key={fact.label}>
                  <Icon />
                  <p>{fact.label}</p>
                  <h3>{fact.value}</h3>
                  <span>{fact.description}</span>
                </article>
              );
            })}
          </div>
        </section>

        <section className="st-delivery-page__process">
          <div className="st-delivery-page__process-copy">
            <p className="st-retail-eyebrow">From cart to your door</p>
            <h2>How delivery works.</h2>
            <p>
              We keep the journey simple and give you a dedicated tracking page
              whenever you want the latest update.
            </p>
            <Link href="/track-order" className="st-retail-text-link">
              Open order tracking
              <ArrowRight />
            </Link>
          </div>

          <div className="st-delivery-page__steps">
            {deliverySteps.map((step, index) => {
              const Icon = step.icon;
              return (
                <article key={step.title}>
                  <span className="st-support-page__number">
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  <span
                    className="st-delivery-page__step-icon"
                    aria-hidden="true"
                  >
                    <Icon />
                  </span>

                  <div className="st-delivery-page__step-copy">
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="st-retail-section st-delivery-page__payment">
          <div className="st-retail-section__heading">
            <div>
              <p className="st-retail-eyebrow">Payment methods</p>
              <h2>Payment options</h2>
              <p>Available methods are always confirmed before you order.</p>
            </div>
          </div>

          <div className="st-delivery-page__payment-grid">
            <article className="is-active">
              <span
                className="st-delivery-page__payment-icon"
                aria-hidden="true"
              >
                <Banknote />
              </span>

              <div className="st-delivery-page__payment-copy">
                <span className="st-delivery-page__payment-status">
                  Available now
                </span>

                <h3>Cash on delivery</h3>

                <p>
                  Pay the courier when your order arrives.
                </p>
              </div>
            </article>

            <article
              className="is-coming-soon"
              aria-disabled="true"
            >
              <span
                className="st-delivery-page__payment-icon"
                aria-hidden="true"
              >
                <WalletCards />
              </span>

              <div className="st-delivery-page__payment-copy">
                <span className="st-delivery-page__payment-status">
                  Coming soon
                </span>

                <h3>Whish Money</h3>

                <p>
                  Digital payment will be added when fully enabled.
                </p>
              </div>
            </article>
          </div>
        </section>


      </main>

      <V3Footer />
    </div>
  );
}
