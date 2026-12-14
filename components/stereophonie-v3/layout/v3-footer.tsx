"use client";

import Link from "next/link";
import WishlistReadyLink from "@/components/wishlist/wishlist-ready-link";
import { FaFacebookF, FaInstagram, FaTiktok, FaXTwitter } from "react-icons/fa6";

import { V3BrandLogo } from "@/components/stereophonie-v3/shared/v3-brand-logo";
import { useStoreSettings } from "@/components/storefront/store-settings-provider";
import {
  socialProfileUrl,
  storeLocationUrl,
} from "@/lib/store-settings-options";
import { MapPin } from "lucide-react";

export default function V3Footer() {
  const {
    instagramHandle, tiktokHandle, facebookHandle, xHandle,
    locationUrl,
  } = useStoreSettings();

  const instagramHref = socialProfileUrl("instagram", instagramHandle);
  const tiktokHref = socialProfileUrl("tiktok", tiktokHandle);
  const facebookHref = socialProfileUrl("facebook", facebookHandle);
  const xHref = socialProfileUrl("x", xHandle);
  const locationHref = storeLocationUrl(locationUrl);

  return (
    <footer className="st3-footer">
      <div className="st3-footer__inner">
        <div className="st3-footer__support">
          <div>
            <p className="st3-footer__support-eyebrow">Stereophonie</p>

            <h2>Technology made simpler.</h2>

            <p>
              Discover products, manage your account and get help whenever you
              need it.
            </p>
          </div>

          <div className="st3-footer__support-actions">
            <Link
              href="/shop"
              className="st3-footer__primary-action st3-footer__primary-cta"
            >
              Explore store
            </Link>

            <Link href="/track-order" className="st3-footer__secondary-action">
              Track an order
            </Link>
          </div>
        </div>

        <div className="st3-footer__top">
          <div className="st3-footer__identity">
            <Link
              href="/"
              className="st3-footer__brand"
              aria-label="Stereophonie home"
            >
              <V3BrandLogo />
            </Link>

            <p className="st3-footer__tagline">Technology, made simple.</p>

            <div
              className="st3-footer__socials"
              aria-label="Stereophonie social media"
            >
              {instagramHref && (<a
                href={instagramHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Stereophonie on Instagram"
              >
                <FaInstagram />
              </a>)}

              {tiktokHref && (<a
                href={tiktokHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Stereophonie on TikTok"
              >
                <FaTiktok />
              </a>)}

              {facebookHref && (<a
                href={facebookHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Stereophonie on Facebook"
              >
                <FaFacebookF />
              </a>)}

              {xHref && (
                <a
                  href={xHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="X (Twitter)"
                  title="X (Twitter)"
                >
                  <FaXTwitter />
                </a>
              )}
            </div>

            {locationHref && (<a
              href={locationHref}
              target="_blank"
              rel="noopener noreferrer"
              className="st3-footer__store-location"
              aria-label="Open Stereophonie store location"
            >
              <span
                className="st3-footer__store-location-icon"
                aria-hidden="true"
              >
                <MapPin />
              </span>

              <span>Store location</span>

            </a>)}
          </div>

          <div className="st3-footer__columns">
            <div className="st3-footer__column">
              <p className="st3-footer__title">Shop</p>

              <Link href="/shop">All products</Link>

              <Link href="/shop?sort=newest">New arrivals</Link>

              <Link href="/shop?offers=true">Offers</Link>

              <WishlistReadyLink href="/wishlist">Wishlist</WishlistReadyLink>
            </div>

            <div className="st3-footer__column">
              <p className="st3-footer__title">Account</p>

              <Link href="/account">My account</Link>

              <Link href="/track-order">Track order</Link>

              <Link href="/checkout">Shopping bag</Link>
            </div>

            <div className="st3-footer__column">
              <p className="st3-footer__title">Support</p>

              <Link href="/delivery">Delivery</Link>

              <Link href="/returns">Returns</Link>

              <Link href="/about">About Stereophonie</Link>
            </div>

            <div className="st3-footer__column">
              <p className="st3-footer__title">Legal</p>

              <Link href="/privacy">Privacy</Link>

              <Link href="/terms">Terms</Link>
            </div>
          </div>
        </div>

        <div className="st3-footer__bottom">
          <span>
            <span>
              © {new Date().getFullYear()} Stereophonie. All rights reserved.
            </span>
            <span className="st3-footer__credit-separator" aria-hidden="true">
              |
            </span>
            <span className="st3-footer__credit">
              Designed and developed by{" "}
              <span style={{ fontWeight: 600 }}>Script404</span>
            </span>
          </span>
        </div>
      </div>
    </footer>
  );
}
