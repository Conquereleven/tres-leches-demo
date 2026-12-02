import { z } from "zod";

export const roscaLines = ["classic", "filled", "blackberry"] as const;
export const roscaSizes = ["mono-portion", "500-g", "1-kg", "1-5-kg"] as const;
export const fillings = ["nata", "diplomat", "gianduja"] as const;
export const toppings = ["dulce-walnuts", "nutella-hazelnuts", "pistachio"] as const;
export type RoscaLine = typeof roscaLines[number];
export type RoscaSize = typeof roscaSizes[number];

export const roscaModifierSchema = z.object({
  filling: z.enum(fillings).optional(),
  toppings: z.array(z.enum(toppings)).max(toppings.length)
    .refine(items => new Set(items).size === items.length, "Choose distinct toppings"),
}).strict().transform(value => ({
  ...(value.filling ? { filling: value.filling } : {}),
  toppings: toppings.filter(topping => value.toppings.includes(topping)),
}));
export type RoscaModifiers = z.infer<typeof roscaModifierSchema>;

export function roscaSku(line: RoscaLine, size: RoscaSize) {
  return `rosca-de-reyes-${line === "classic" ? "" : line + "-"}${size}`;
}
export function roscaVariant(sku: string) {
  for (const line of roscaLines) for (const size of roscaSizes)
    if (sku === roscaSku(line, size)) return { line, size };
}
export const isRoscaSku = (sku: string) => /^rosca-de-reyes-/i.test(sku);
export function offeredRoscaSku(sku: string) {
  const variant = roscaVariant(sku);
  return !!variant && (variant.line !== "blackberry" || variant.size !== "mono-portion");
}
export function validRoscaModifiers(sku: string, modifiers: unknown) {
  if (!isRoscaSku(sku)) return modifiers === undefined;
  const variant = roscaVariant(sku);
  if (!variant || !offeredRoscaSku(sku)) return false;
  if (modifiers === undefined) return variant.line === "classic";
  const result = roscaModifierSchema.safeParse(modifiers);
  return result.success && (variant.line === "filled") === !!result.data.filling;
}

export const roscaToppingFils = [0, 1000, 1500, 2000] as const;
export const roscaNames = {
  en: {
    classic: "Classic", filled: "Filled", blackberry: "Blackberry & Cream Cheese",
    "mono-portion": "Individual", "500-g": "0.5 kg · 2–4 people",
    "1-kg": "1 kg · 4–6 people", "1-5-kg": "1.5 kg · 12–14 people",
    nata: "Nata", diplomat: "Diplomat Cream", gianduja: "Gianduja Chocolate",
    "dulce-walnuts": "Dulce de leche & walnuts",
    "nutella-hazelnuts": "Nutella & toasted hazelnuts", pistachio: "Pistachio & pistachios",
  },
  es: {
    classic: "Clásica", filled: "Rellena", blackberry: "Zarzamora y queso crema",
    "mono-portion": "Individual", "500-g": "0.5 kg · 2–4 personas",
    "1-kg": "1 kg · 4–6 personas", "1-5-kg": "1.5 kg · 12–14 personas",
    nata: "Nata", diplomat: "Crema diplomática", gianduja: "Chocolate gianduja",
    "dulce-walnuts": "Dulce de leche y nueces",
    "nutella-hazelnuts": "Nutella y avellanas tostadas", pistachio: "Pistacho y pistachos",
  },
  ar: {
    classic: "كلاسيكية", filled: "محشوّة", blackberry: "توت أسود وجبن كريمي",
    "mono-portion": "حصة فردية", "500-g": "٠٫٥ كغ · ٢–٤ أشخاص",
    "1-kg": "١ كغ · ٤–٦ أشخاص", "1-5-kg": "١٫٥ كغ · ١٢–١٤ شخصاً",
    nata: "ناتا", diplomat: "كريمة دبلوما", gianduja: "شوكولاتة جياندويا",
    "dulce-walnuts": "دولسي دي ليتشي وجوز",
    "nutella-hazelnuts": "نوتيلا وبندق محمّص", pistachio: "كريمة فستق وفستق",
  },
} as const;

export function roscaSelectionText(value: RoscaModifiers, language: keyof typeof roscaNames = "en") {
  const names = roscaNames[language];
  return [value.filling && names[value.filling], ...value.toppings.map(topping => names[topping])]
    .filter(Boolean).join(" · ");
}

export function calculateRoscaPrice(sku: string, modifiers: RoscaModifiers, baseFils: number) {
  if (!validRoscaModifiers(sku, modifiers) || !Number.isSafeInteger(baseFils) || baseFils < 1)
    throw new Error("Invalid Rosca configuration or base price");
  const surchargeFils = roscaToppingFils[modifiers.toppings.length]!;
  const unitPriceFils = baseFils + surchargeFils;
  if (!Number.isSafeInteger(unitPriceFils)) throw new Error("Invalid Rosca price");
  return {
    version: 1 as const, policy: "rosca-toppings-v1" as const, baseFils, surchargeFils,
    unitPriceFils, preparation: roscaSelectionText(modifiers),
  };
}
export type RoscaPriceSnapshot = ReturnType<typeof calculateRoscaPrice>;
