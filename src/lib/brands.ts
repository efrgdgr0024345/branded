export type BrandKind = "food" | "clothing" | "luxury";

export type Brand = {
  id: string;
  name: string;
  kind: BrandKind;
  /** Australian company income, 2024–25 Tax Office file. */
  income: number;
  /** Company tax payable that year. Zero means the return showed none. */
  tax: number;
  item: string;
  price: number;
  note?: string;
};

/** Figures from the ATO Report of entity tax information, income year 2024–25. */
export const brands: Brand[] = [
  { id: "woolworths", name: "Woolworths", kind: "food", income: 59_470_797_770, tax: 622_390_740, item: "2L milk", price: 3.3 },
  { id: "coles", name: "Coles", kind: "food", income: 50_137_785_750, tax: 414_400_507, item: "sourdough loaf", price: 4.5 },
  { id: "aldi", name: "Aldi", kind: "food", income: 13_972_600_030, tax: 204_945_162, item: "weekly shop", price: 86 },
  { id: "endeavour", name: "Dan Murphy’s", kind: "food", income: 6_898_734_972, tax: 23_278_363, item: "bottle of wine", price: 18 },
  { id: "costco", name: "Costco", kind: "food", income: 5_658_261_951, tax: 38_938_356, item: "bulk paper towels", price: 24 },
  { id: "hungryjacks", name: "Hungry Jack’s", kind: "food", income: 2_071_775_161, tax: 47_229_514, item: "Whopper meal", price: 16.95 },
  { id: "myer", name: "Myer", kind: "clothing", income: 3_174_553_122, tax: 10_743_797, item: "shirt", price: 69 },
  { id: "uniqlo", name: "Uniqlo", kind: "clothing", income: 833_240_440, tax: 41_200_177, item: "crew tee", price: 29.9 },
  { id: "nike", name: "Nike", kind: "clothing", income: 893_961_111, tax: 6_488_019, item: "running shoe", price: 180 },
  { id: "adidas", name: "Adidas", kind: "clothing", income: 455_336_396, tax: 12_479_965, item: "track jacket", price: 130 },
  { id: "lululemon", name: "Lululemon", kind: "clothing", income: 482_457_426, tax: 11_451_178, item: "leggings", price: 128 },
  { id: "zara", name: "Zara", kind: "clothing", income: 403_348_427, tax: 12_141_988, item: "blazer", price: 129 },
  { id: "hm", name: "H&M", kind: "clothing", income: 360_980_245, tax: 2_121_823, item: "cotton shirt", price: 35 },
  { id: "countryroad", name: "Country Road", kind: "clothing", income: 1_037_521_052, tax: 0, item: "knit", price: 149, note: "The Australian company reported no company tax payable that year." },
  { id: "hermes", name: "Hermès", kind: "luxury", income: 579_800_077, tax: 53_790_664, item: "silk scarf", price: 780 },
  { id: "louisvuitton", name: "Louis Vuitton", kind: "luxury", income: 576_641_024, tax: 44_356_810, item: "small leather bag", price: 3200 },
  { id: "chanel", name: "Chanel", kind: "luxury", income: 505_589_535, tax: 15_500_952, item: "lipstick", price: 68 },
  { id: "rolex", name: "Rolex", kind: "luxury", income: 417_341_725, tax: 9_020_624, item: "steel sports watch", price: 14500, note: "Rolex Australia mostly sells to jewellers. The boutique price is often higher than the income the company books." },
  { id: "dior", name: "Dior", kind: "luxury", income: 240_410_358, tax: 14_810_600, item: "saddle bag", price: 5200 },
  { id: "gucci", name: "Gucci", kind: "luxury", income: 292_250_468, tax: 6_422_086, item: "belt", price: 620 },
  { id: "richemont", name: "Cartier", kind: "luxury", income: 589_359_192, tax: 11_685_946, item: "Love bracelet", price: 4800, note: "Cartier sits inside Richemont Australia, with the group’s other houses." },
];

export const brandById = Object.fromEntries(brands.map((b) => [b.id, b])) as Record<string, Brand>;

export function taxShare(brand: Brand) {
  if (brand.income <= 0) return 0;
  return brand.tax / brand.income;
}

export function keptAmount(brand: Brand, price: number) {
  return Math.max(0, price) * taxShare(brand);
}

export function formatAud(amount: number) {
  const abs = Math.abs(amount);
  if (abs < 1) {
    const cents = Math.round(amount * 100);
    return `${cents}¢`;
  }
  return amount.toLocaleString("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: abs >= 100 ? 0 : 2,
    maximumFractionDigits: abs >= 100 ? 0 : 2,
  });
}

export function formatShare(brand: Brand) {
  return `${(taxShare(brand) * 100).toFixed(1)}%`;
}
