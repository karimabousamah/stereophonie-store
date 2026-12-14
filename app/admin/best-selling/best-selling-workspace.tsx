"use client";

import { useMemo, useState } from "react";
import AdminImagePreviewModal from "@/components/admin/admin-image-preview-modal";
import Link from "next/link";
import { ArrowUpRight, ImageOff, PackageSearch, Search, X } from "lucide-react";

export type BestSellingDirectoryItem = {
  key: string;
  rank: number;
  productName: string;
  unitsSold: number;
  orderCount: number;
  revenue: number;
  productStatus: string | null;
  availability: string | null;
  catalogLinked: boolean;
  adminHref: string | null;
  storefrontHref: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
};

export type SalesPeriodKey = "all" | "7" | "30" | "60" | "90";

export type BestSellingPeriodSummary = {
  items: BestSellingDirectoryItem[];
  totalUnits: number;
  totalRevenue: number;
};

type Props = {
  periods: Record<SalesPeriodKey, BestSellingPeriodSummary>;
  errorMessage: string | null;
};

const filters: { value: SalesPeriodKey; label: string }[] = [
  { value: "all", label: "All" },
  { value: "7", label: "7D" },
  { value: "30", label: "30D" },
  { value: "60", label: "60D" },
  { value: "90", label: "90D" },
];

const money = (value: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 2,
  }).format(value);

const normalize = (value: string) => value.toLocaleLowerCase().replace(/\s+/g, " ").trim();

export default function BestSellingWorkspace({ periods, errorMessage }: Props) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SalesPeriodKey>("all");
  const { items, totalUnits, totalRevenue } = periods[filter];
  const [activePhoto, setActivePhoto] = useState<BestSellingDirectoryItem | null>(null);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);

  const visibleItems = useMemo(() => {
    const words = normalize(search).split(" ").filter(Boolean);
    return items.filter((item) => {
      if (!words.length) return true;
      const searchable = normalize([item.productName, item.productStatus ?? "", item.availability ?? "", item.catalogLinked ? "catalogue" : "historical"].join(" "));
      return words.every((word) => searchable.includes(word));
    });
  }, [items, search]);



  const topProduct = items[0];
  const summary = [
    { label: "Best sellers", value: String(items.length), hint: "Qualified products" },
    { label: "Units sold", value: totalUnits.toLocaleString("en-US"), hint: "From qualified products" },
    { label: "Product revenue", value: money(totalRevenue), hint: "Non-cancelled orders" },
    { label: "Top product", value: topProduct?.productName ?? "No qualified products", hint: "By units sold" },
  ];

  function clearFilters() { setSearch(""); setFilter("all"); }

  return (
    <div id="st-admin-best-selling-v2" className="st-best-selling-v2">
      <div className="st-best-selling-v2__inner">
        {errorMessage ? (
          <div className="st-best-selling-v2__error" role="alert">
            <strong>Best-selling information could not be loaded.</strong><span>{errorMessage}</span>
          </div>
        ) : null}

        <section className="st-best-selling-v2__stats" aria-label="Best-selling performance summary">
          {summary.map(({ label, value, hint }, index) => (
            <div className="st-best-selling-v2__stat" key={label}>
              <span className="st-best-selling-v2__stat-label">{label}</span>
              <strong className={index === 3 ? "st-best-selling-v2__stat-value is-product" : "st-best-selling-v2__stat-value"} title={index === 3 ? value : undefined}>
                {errorMessage ? "—" : value}
              </strong>
              <small>{hint}</small>
            </div>
          ))}
        </section>

        <section className="st-best-selling-v2__directory" aria-label="Best-selling product directory">
          <div className="st-best-selling-v2__tools">
            <div className="st-best-selling-v2__search">
              <Search aria-hidden="true" />
              <input
                type="search" aria-label="Search best-selling products"
                placeholder="Search best-selling products" value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
                  <X aria-hidden="true" />
                </button>
              )}
            </div>
            <div className="st-best-selling-v2__filters" role="group" aria-label="Sales performance period">
              {filters.map((option) => (
                <button type="button" key={option.value}
                  className={filter === option.value ? "is-active" : undefined}
                  onClick={() => setFilter(option.value)}
                  aria-pressed={filter === option.value}>
                  <span>{option.label}</span><small>{periods[option.value].items.length}</small>
                </button>
              ))}
            </div>
          </div>

          <div className="st-best-selling-v2__directory-head">
            <div><strong>Product rankings</strong><span>Ranked by units sold</span></div>
            <span className="st-best-selling-v2__result-count" aria-live="polite">
              <strong>{visibleItems.length}</strong><span>{visibleItems.length === 1 ? "product" : "products"}</span>
            </span>
          </div>

          <div className="st-best-selling-v2__columns" aria-hidden="true">
            <span>Rank</span><span>Product</span><span>Units sold</span><span>Orders</span><span>Revenue</span><span>Actions</span>
          </div>

          {errorMessage ? (
            <div className="st-best-selling-v2__empty" role="status">
              <PackageSearch aria-hidden="true" /><h3>Sales information unavailable</h3>
              <p>Try refreshing this page.</p>
            </div>
          ) : !visibleItems.length ? (
            <div className="st-best-selling-v2__empty" role="status">
              <PackageSearch aria-hidden="true" />
              <h3>{items.length ? "No matching products" : filter === "all" ? "No best sellers yet" : "No best sellers in this period"}</h3>
              <p>{items.length ? "Try a different product name or clear your search." : filter === "all" ? "Products appear here after at least two units have been purchased." : "Products qualify after at least two units are sold during the selected period."}</p>
              {(search || filter !== "all") && <button type="button" onClick={clearFilters}>Clear filters</button>}
            </div>
          ) : (
            <div className="st-best-selling-v2__rows">
              {visibleItems.map((item) => (
                <article className="st-best-selling-v2__row" key={item.key}>
                  <div className="st-best-selling-v2__rank" data-label="Rank">#{item.rank}</div>
                  <div className="st-best-selling-v2__product">
                    {item.imageUrl && !brokenImages.includes(item.key) ? (
                      <button type="button" className="st-best-selling-v2__photo" aria-label={`View ${item.productName} photo`} onClick={() => setActivePhoto(item)}>
                        <img src={item.imageUrl} alt={item.imageAlt || item.productName} onError={() => setBrokenImages((previous) => previous.includes(item.key) ? previous : [...previous, item.key])} />
                      </button>
                    ) : (
                      <div className="st-best-selling-v2__photo is-missing" title="Product photograph unavailable"><ImageOff aria-hidden="true" /></div>
                    )}
                    {item.adminHref ? (
                      <Link className="st-best-selling-v2__product-link" href={item.adminHref} aria-label={`Open ${item.productName} in Admin Products`} title={item.productName}>
                        <strong>{item.productName}</strong>
                      </Link>
                    ) : (
                      <strong title={item.productName}>{item.productName}</strong>
                    )}
                  </div>
                  <div className="st-best-selling-v2__measure" data-label="Units sold">{item.unitsSold.toLocaleString("en-US")}</div>
                  <div className="st-best-selling-v2__measure" data-label="Orders">{item.orderCount.toLocaleString("en-US")}</div>
                  <div className="st-best-selling-v2__measure is-revenue" data-label="Revenue">{money(item.revenue)}</div>
                  <div className="st-best-selling-v2__actions">
                    {item.adminHref ? (
                      <Link className="st-best-selling-v2__open st-admin-products-directory__preview-link" href={item.adminHref} title={`View ${item.productName} in Admin Products`} aria-label={`View ${item.productName} in Admin Products`}><span>View</span><ArrowUpRight aria-hidden="true" /></Link>
                    ) : <span className="st-best-selling-v2__unavailable">Unavailable</span>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      {activePhoto?.imageUrl ? (
        <AdminImagePreviewModal
          imageUrl={activePhoto.imageUrl}
          imageAlt={activePhoto.imageAlt || activePhoto.productName}
          title={activePhoto.productName}
          onClose={() => setActivePhoto(null)}
        />
      ) : null}
    </div>
  );
}
