import { offeredRoscaSku, roscaVariant, type RoscaModifiers } from "./rosca";

// TPL-23: final merchant/Founder-confirmed matrix, 3 December 2026.
// This is ingredient presence, not a supplier-trace or cross-contact assessment.
const order = ["gluten", "milk", "egg", "walnuts", "hazelnuts", "soy", "pistachios"] as const;
export type RoscaAllergen = typeof order[number];
const base: readonly RoscaAllergen[] = ["gluten", "milk", "egg"];
const fillingAllergens: Record<NonNullable<RoscaModifiers["filling"]>, readonly RoscaAllergen[]> = {
  nata: ["milk"], diplomat: ["milk", "egg"], gianduja: ["milk", "hazelnuts", "soy"],
};
const toppingAllergens: Record<RoscaModifiers["toppings"][number], readonly RoscaAllergen[]> = {
  "dulce-walnuts": ["milk", "walnuts"],
  "nutella-hazelnuts": ["milk", "hazelnuts", "soy"],
  pistachio: ["pistachios"],
};

export function selectionAllergens(sku: string, modifiers?: RoscaModifiers): RoscaAllergen[] | null {
  if (sku === "hot-chocolate-500-ml" || sku === "hot-chocolate-1-litre") return ["milk"];
  if (!offeredRoscaSku(sku)) return null;
  const allergens = new Set(base);
  if (roscaVariant(sku)?.line === "filled" && modifiers?.filling)
    fillingAllergens[modifiers.filling]?.forEach(item => allergens.add(item));
  modifiers?.toppings.forEach(topping => toppingAllergens[topping]?.forEach(item => allergens.add(item)));
  return order.filter(item => allergens.has(item));
}

export const allergenNames = {
  en: { gluten: "gluten", milk: "milk", egg: "egg", walnuts: "walnuts", hazelnuts: "hazelnuts", soy: "soy", pistachios: "pistachios" },
  es: { gluten: "gluten", milk: "leche", egg: "huevo", walnuts: "nueces", hazelnuts: "avellanas", soy: "soja", pistachios: "pistachos" },
  ar: { gluten: "الغلوتين", milk: "الحليب", egg: "البيض", walnuts: "الجوز", hazelnuts: "البندق", soy: "الصويا", pistachios: "الفستق" },
} as const;
