import type { CheckoutItem } from "./types.js";
import { DEMO_ORDER_AMOUNT_PAISE } from "./types.js";

/** Synthetic catalog for the demo storefront. Amounts sum to the fixed checkout total. */
export const DEMO_CATALOG_ITEMS: CheckoutItem[] = [
  {
    sku: "DEMO-HOODIE",
    name: "Essential Fleece Hoodie",
    quantity: 1,
    unitPricePaise: 129_900,
  },
  {
    sku: "DEMO-SNEAKERS",
    name: "City Runner Sneakers",
    quantity: 1,
    unitPricePaise: 79_900,
  },
  {
    sku: "DEMO-SOCKS",
    name: "Performance Socks (3-pack)",
    quantity: 1,
    unitPricePaise: 40_100,
  },
];

export function demoCatalogTotalPaise(): number {
  return DEMO_CATALOG_ITEMS.reduce(
    (sum, item) => sum + item.unitPricePaise * item.quantity,
    0,
  );
}

// Guard in dev/tests: catalog must match the assignment total
if (demoCatalogTotalPaise() !== DEMO_ORDER_AMOUNT_PAISE) {
  throw new Error("Demo catalog total must equal DEMO_ORDER_AMOUNT_PAISE");
}