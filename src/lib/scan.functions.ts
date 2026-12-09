import { createServerFn } from "@tanstack/react-start";
import { brands } from "@/lib/brands";

export type ScanHit = {
  brandId: string | null;
  item: string;
  priceAud: number | null;
  priceSeen: boolean;
  /** 0–1 across the frame, left to right. Center of the price tag, or the logo if no tag. */
  x: number;
  /** 0–1 down the frame. */
  y: number;
};

const MAX_IMAGE = 1_600_000;
let lastScanAt = 0;

function unit(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function parseHit(text: string): ScanHit | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(text.slice(start, end + 1)) as Partial<ScanHit>;
    const brandId = typeof raw.brandId === "string" ? raw.brandId.trim().toLowerCase() : null;
    const known = brandId && brands.some((b) => b.id === brandId) ? brandId : null;
    const price =
      typeof raw.priceAud === "number" && Number.isFinite(raw.priceAud) && raw.priceAud > 0 && raw.priceAud < 1_000_000
        ? raw.priceAud
        : null;
    const item = typeof raw.item === "string" && raw.item.trim() ? raw.item.trim().slice(0, 80) : "this sale";
    return {
      brandId: known,
      item,
      priceAud: price,
      priceSeen: Boolean(raw.priceSeen) && price != null,
      x: unit(raw.x, 0.5),
      y: unit(raw.y, 0.45),
    };
  } catch {
    return null;
  }
}

export const scanFrame = createServerFn({ method: "POST" })
  .validator((input: { image?: string }) => {
    const image = input?.image ?? "";
    if (!image.startsWith("data:image/jpeg;base64,") && !image.startsWith("data:image/png;base64,")) {
      throw new Error("Use a photo from the camera.");
    }
    if (image.length > MAX_IMAGE) throw new Error("That frame is too large. Move closer and try again.");
    return { image };
  })
  .handler(async ({ data }): Promise<{ ok: true; hit: ScanHit } | { ok: false; error: string }> => {
    const now = Date.now();
    if (now - lastScanAt < 2500) {
      return { ok: false, error: "Give it a second between reads." };
    }
    lastScanAt = now;

    const apiKey = process.env.XAI_API_KEY;
    if (!apiKey) return { ok: false, error: "Logo reading is not available right now." };

    const catalogue = brands.map((b) => `${b.id} = ${b.name} (${b.kind})`).join("\n");

    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.5",
        temperature: 0,
        max_tokens: 220,
        messages: [
          {
            role: "user",
            content: [
              { type: "image_url", image_url: { url: data.image, detail: "low" } },
              {
                type: "text",
                text: [
                  "Find the single most prominent commercial brand logo: on clothing, a price tag, packaging, or a shopfront.",
                  "Reply with JSON only, no markdown:",
                  '{"brandId": string|null, "item": string, "priceAud": number|null, "priceSeen": boolean, "x": number, "y": number}',
                  "brandId MUST be one of these ids, or null if none of them is visible:",
                  catalogue,
                  'item is a short name for the thing (milk, running shoe). Use "this sale" if unclear.',
                  "priceAud is an Australian dollar amount ONLY if it is printed in the photo. Otherwise null.",
                  "priceSeen is true only when you read a price. Never guess a brand or a price.",
                  "x and y are the center of the price tag if one is visible, otherwise the center of the logo.",
                  "x is a fraction of image width (0 left, 1 right). y is a fraction of image height (0 top, 1 bottom).",
                ].join("\n"),
              },
            ],
          },
        ],
      }),
    });

    if (!res.ok) return { ok: false, error: "Could not read that frame." };

    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body.choices?.[0]?.message?.content ?? "";
    const hit = parseHit(text);
    if (!hit) return { ok: false, error: "Could not read that frame." };
    return { ok: true, hit };
  });
