import { roscaModifierSchema, validRoscaModifiers, type RoscaModifiers } from "./rosca";
import { z } from "zod";
import { validCakeMessage } from "./cake-personalization";
import { MAX_PERSONALIZED_PACK_BOXES } from "./commerce-policy";
import {
  tricolorSpec,
  tricolorPreparation,
  validTricolorSnapshot,
  type TricolorColor,
} from "./tricolor";

/** Approved preparation identities, not stock or an additional price list. */
const traditional = [
  ["azucar", "Sugar", "Azúcar", "سكر"],
  ["ajonjoli", "Sesame", "Ajonjolí", "سمسم"],
  [
    "azucar-chocolate",
    "Sugar with chocolate covering",
    "Azúcar con cobertura de chocolate",
    "سكر مع تغطية الشوكولاتة",
  ],
] as const;
const filled = [
  [
    "crema-diplomatica-vainilla",
    "Diplomat cream (vanilla)",
    "Crema diplomática (vainilla)",
    "كريمة دبلوماسية (فانيليا)",
  ],
  ["chocolate", "Chocolate", "Chocolate", "شوكولاتة"],
  [
    "mascarpone-y-cajeta",
    "Mascarpone and cajeta",
    "Mascarpone y cajeta",
    "ماسكاربوني وكاجيتا",
  ],
  [
    "mascarpone-y-fresas",
    "Mascarpone and strawberries",
    "Mascarpone y fresas",
    "ماسكاربوني وفراولة",
  ],
  ["pistachio", "Pistachio", "Pistache", "فستق"],
] as const;
export const PACK_SPECS = ["traditional", "filled"].flatMap((family) =>
  [6, 12].flatMap((capacity) =>
    ["mini", "individuales"].map((size) => ({
      packSkuId: `pan-de-muerto-${family}-pack-${capacity}-${size}`,
      capacity,
      family,
      size,
      components: (family === "traditional" ? traditional : filled).map(
        ([id, en, es, ar]) => {
          const retailSize = size === "mini" ? "mini" : "individual";
          const componentSkuId =
            family === "filled"
              ? `pan-de-muerto-filled-${id}-${retailSize}`
              : `pan-de-muerto-traditional-${id === "azucar-chocolate" ? "azucar" : id}-${retailSize}-${size === "mini" ? "40" : "70"}-g${id === "azucar-chocolate" ? "-chocolate-covering" : ""}`;
          return { componentSkuId, names: { en, es, ar } };
        },
      ),
    })),
  ),
);
export const packSpec = (sku: string) =>
  PACK_SPECS.find((p) => p.packSkuId === sku);
export const componentName = (sku: string, language = "en") => {
  const c = PACK_SPECS.flatMap((p) => p.components).find(
    (c) => c.componentSkuId === sku,
  );
  return c?.names[language as "en" | "es" | "ar"] ?? c?.names.en ?? sku;
};
const componentSchema = z
  .object({
    componentSkuId: z.string().min(1).max(150),
    units: z.number().int().min(0).max(12),
  })
  .strict();
export const compositionSchema = z
  .array(componentSchema)
  .min(1)
  .max(5)
  .refine(
    (cs) => new Set(cs.map((c) => c.componentSkuId)).size === cs.length,
    "Duplicate pack component",
  );
export type Composition = z.infer<typeof compositionSchema>;
export const normalizeComposition = (c: Composition) =>
  c
    .filter((x) => x.units > 0)
    .map((x) => ({ componentSkuId: x.componentSkuId, units: x.units }))
    .sort((a, b) => a.componentSkuId.localeCompare(b.componentSkuId, "en"));
export type CommerceLine = {
  productId: string;
  quantity: number;
  composition?: Composition;
  color?: TricolorColor;
  cakeMessage?: string;
  rosca?: RoscaModifiers;
};
/** A canonical, browser-independent identity. Box quantity is deliberately excluded. */
export function lineKey(
  l: Pick<CommerceLine, "productId" | "composition" | "color" | "cakeMessage" | "rosca">,
) {
  return (
    l.productId +
    (l.color ? `~color:${l.color}` : "") +
    (l.composition
      ? `~${normalizeComposition(l.composition)
          .map((c) => `${c.componentSkuId}:${c.units}`)
          .join(",")}`
      : "") +
    (l.rosca ? `~rosca:${l.rosca.filling ?? ""}:${l.rosca.toppings.join(",")}` : "") +
    (l.cakeMessage ? `~cake:${encodeURIComponent(l.cakeMessage)}` : "")
  );
}
export const itemQuantitySchema = z.number().int().min(1);
export function skuQuantityLimit(sku: string) {
  return packSpec(sku) ? MAX_PERSONALIZED_PACK_BOXES : undefined;
}
export const commerceLineSchema = z
  .object({
    productId: z.string().min(1).max(100),
    quantity: itemQuantitySchema,
    composition: compositionSchema.optional(),
    color: z.enum(["red", "white", "green"]).optional(),
    rosca: roscaModifierSchema.optional(),
    cakeMessage: z.string().trim().min(1).max(30).optional(),
  })
  .strict()
  .superRefine((line, ctx) => {
    if (!validRoscaModifiers(line.productId, line.rosca))
      ctx.addIssue({ code: "custom", path: ["rosca"], message: "Invalid Rosca configuration" });
    const maximum = skuQuantityLimit(line.productId);
    if (maximum !== undefined && line.quantity > maximum)
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "Pack quantity exceeds its box limit" });
    if (line.cakeMessage !== undefined && !validCakeMessage(line.productId, line.cakeMessage)) {
      ctx.addIssue({ code: "custom", path: ["cakeMessage"],
        message: "Cake inscription is only allowed for supported cake SKUs, up to 15/20/30 characters by size" });
    }
    if (
      line.color !== undefined &&
      tricolorSpec(line.productId)?.kind !== "single"
    )
      ctx.addIssue({
        code: "custom",
        message: "This product does not accept a color selection",
      });
    if (line.composition) {
      const spec = packSpec(line.productId);
      if (
        !spec ||
        line.composition.some(
          (c) =>
            !spec.components.some((x) => x.componentSkuId === c.componentSkuId),
        )
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Unknown, retired, cross-family or wrong-size pack component",
        });
    }
  })
  .transform((line) => ({
    ...line,
    ...(line.composition
      ? { composition: normalizeComposition(line.composition) }
      : {}),
  }));
export function distinctLines(ls: CommerceLine[], channelMaximum = Number.MAX_SAFE_INTEGER) {
  if (new Set(ls.map(lineKey)).size !== ls.length) return false;
  if (!Number.isSafeInteger(ls.reduce((sum, line) => sum + line.quantity, 0))) return false;
  const quantities = new Map<string, number>();
  for (const { productId, quantity } of ls)
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  return [...quantities].every(([sku, quantity]) =>
    quantity <= Math.min(skuQuantityLimit(sku) ?? Number.MAX_SAFE_INTEGER, channelMaximum)
  );
}
export const packEligibilitySchema = z
  .array(
    z
      .object({
        packSkuId: z.string().min(1).max(100),
        componentSkuIds: z.array(z.string().min(1).max(150)).max(5),
      })
      .strict(),
  )
  .max(8)
  .superRefine((rules, ctx) => {
    if (new Set(rules.map((r) => r.packSkuId)).size !== rules.length)
      ctx.addIssue({ code: "custom", message: "Duplicate pack eligibility" });
    for (const r of rules) {
      const spec = packSpec(r.packSkuId);
      if (
        !spec ||
        new Set(r.componentSkuIds).size !== r.componentSkuIds.length ||
        r.componentSkuIds.some(
          (id) => !spec.components.some((c) => c.componentSkuId === id),
        )
      )
        ctx.addIssue({
          code: "custom",
          message:
            "Unknown, retired, cross-family or wrong-size pack component",
        });
    }
  });
export type PackEligibility = z.infer<typeof packEligibilitySchema>;
export type PackSnapshot = {
  version: 1;
  revision: string;
  capacity: number;
  components: {
    componentSkuId: string;
    units: number;
    name: string;
    names?: Record<"en" | "es" | "ar", string>;
  }[];
};
export function validPackSnapshot(
  line: CommerceLine & { packSnapshot?: PackSnapshot },
) {
  if (tricolorSpec(line.productId)) return validTricolorSnapshot(line);
  const spec = packSpec(line.productId),
    snapshot = line.packSnapshot;
  if (!line.composition) return !snapshot;
  return (
    !!spec &&
    !!snapshot &&
    Array.isArray(line.composition) &&
    line.composition.every(
      (c) =>
        c &&
        typeof c.componentSkuId === "string" &&
        Number.isSafeInteger(c.units) &&
        c.units > 0,
    ) &&
    Array.isArray(snapshot.components) &&
    snapshot.version === 1 &&
    /^catalog-v1-[a-f0-9]{64}$/.test(snapshot.revision) &&
    snapshot.capacity === spec.capacity &&
    snapshot.components.length === line.composition.length &&
    snapshot.components.every(
      (c) =>
        c &&
        typeof c.name === "string" &&
        c.name.trim() &&
        Number.isSafeInteger(c.units) &&
        c.units > 0 &&
        spec.components.some((s) => s.componentSkuId === c.componentSkuId),
    ) &&
    new Set(snapshot.components.map((c) => c.componentSkuId)).size ===
      snapshot.components.length &&
    snapshot.components.reduce((n, c) => n + c.units, 0) === spec.capacity &&
    JSON.stringify(normalizeComposition(snapshot.components)) ===
      JSON.stringify(normalizeComposition(line.composition))
  );
}
/** Frozen English preparation text; never resolves a historical name from today's catalog. */
export const preparationText = (
  line: CommerceLine & { packSnapshot?: PackSnapshot },
) =>
  tricolorSpec(line.productId)
    ? tricolorPreparation(line)
    : !line.composition
      ? ""
      : !validPackSnapshot(line)
        ? "Pack composition review required"
        : `Per box (${line.packSnapshot!.capacity} pieces): ${line.packSnapshot!.components.map((c) => `${c.name} × ${c.units}`).join(", ")}`;
