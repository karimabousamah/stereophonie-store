/*
 * ADMIN V94.5 — Versioned release announcements.
 *
 * Change the ID and release notes for the next announced update.
 * Redeploying the same ID will not reset acknowledgments.
 */

export const adminRelease = {
  id: "admin-v2-2026-12-v94-5",
  version: "Admin V2",
  date: "14 December 2026",
  title: "Your admin experience, upgraded.",
  description:
    "We have introduced a series of improvements to make managing Stereophonie Store easier, more efficient and more reliable.",

  features: [
    {
      icon: "dashboard",
      title: "A redesigned administration experience",
      description:
        "A refined interface across the dashboard, products, categories, brands, orders, customers, coupons, best-selling products, stock alerts, notifications and settings.",
    },
    {
      icon: "search",
      title: "Powerful product search",
      description:
        "Find live and draft products using incomplete names, individual keywords, different word orders, model numbers, SKUs and barcodes. Common spelling mistakes are also supported.",
    },
    {
      icon: "duplicate",
      title: "Duplicate products instantly",
      description:
        "Create a new product from an existing one while retaining descriptions, categories, brands, specifications and configuration options. Prices, stock, barcodes, SKUs and photos start fresh.",
    },
    {
      icon: "images",
      title: "Improved product photographs",
      description:
        "Updated photo ordering, product creation and configuration-specific image management for a more consistent catalogue experience.",
    },
    {
      icon: "inventory",
      title: "More consistent inventory management",
      description:
        "The product editor now uses a fixed low-stock threshold of one unit when creating or saving configurations.",
    },
    {
      icon: "orders",
      title: "Improved order management",
      description:
        "Refined order creation, order details, status controls, product previews and downloadable order receipts.",
    },
    {
      icon: "notifications",
      title: "Live order alerts and notifications",
      description:
        "An updated notification centre, new-order popups, configurable alert sounds and improved notification interactions.",
    },
    {
      icon: "customers",
      title: "Customer and sales management",
      description:
        "Updated customer records, administrator access controls, coupons, best-selling products and stock-alert management.",
    },
    {
      icon: "dashboard",
      title: "Consistent product organization",
      description:
        "Category, subcategory and brand name changes are reflected across the catalogue while preserving existing product assignments.",
    },
    {
      icon: "settings",
      title: "More control over your store",
      description:
        "A redesigned settings workspace with store identity, contact information, social profiles, delivery preferences and personal notification controls.",
    },
  ],
} as const;
