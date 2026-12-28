const SKU_EMOJI: Record<string, string> = {
  "DEMO-HOODIE": "👕",
  "DEMO-SNEAKERS": "👟",
  "DEMO-SOCKS": "🧦",
};

export function productEmoji(sku: string): string {
  return SKU_EMOJI[sku] ?? "📦";
}