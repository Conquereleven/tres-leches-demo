import type { HubCommand, hubView } from "../server/catalog/product-hub";
import { roscaNames, roscaSku, roscaSizes } from "./rosca";

type View = Extract<ReturnType<typeof hubView>, { available: true }>;
type Save = Extract<HubCommand, { type: "saveProduct" }>;
type Variant = Save["variants"][number];
type Localized = Record<"en" | "es" | "ar", string>;
const locales = ["en", "es", "ar"] as const;
export const ROSCA_ACTIVATION_REVISION = "catalog-v1-725495a09f94609d63622bd78f44451c5527991f4ee2fc7e5c912efb5ab41bec";
const translations = (names: Localized, sizes?: Localized): Save["product"]["translations"] => Object.fromEntries(
  locales.map(locale => [locale, { name: names[locale], description: null, variantLabel: null, ...(sizes && { sizeLabel: sizes[locale] }) }]),
) as Save["product"]["translations"];
const rosca = { en: "Rosca de Reyes", es: "Rosca de Reyes", ar: "روسكا دي رييس" };
const hot = { en: "Hot Chocolate", es: "Chocolate caliente", ar: "شوكولاتة ساخنة" };
const productInput = (p: View["products"][number]): Save["product"] => {
  if (!p.familyId || !p.categoryId) throw Error("An archived technical product cannot be activated");
  const { id, slug, familyId, categoryId, name, description, commercialState, translations, media } = p;
  return { id, slug, familyId, categoryId, name, description, commercialState, translations, media };
};
const variantInput = (v: View["products"][number]["variants"][number]): Variant => {
  const { skuId, flavor, size, packQuantity, commercialState, translations, media, operationsName, catalogName, priceFils, active, availability } = v;
  return { skuId, flavor, size, packQuantity, commercialState, translations, media, operationsName, catalogName, priceFils, active, availability };
};
const variant = (skuId: string, names: Localized, sizes: Localized, priceFils: number, flavor: string | null): Variant => ({
  skuId, flavor, size: sizes.en, packQuantity: null, commercialState: "published", translations: translations(names, sizes),
  media: [], operationsName: names.en, catalogName: names.en, priceFils, active: true, availability: "available",
});

/** Merchant-approved TPL-23 delta built from the authenticated, current Hub view.
 * Draft only. No fixtures, publication, database access, media replacement or history edits.
 * A different revision, existing draft, identity or price conflict requires review.
 */
export function roscaActivationPlan(view: View, expectedRevision = ROSCA_ACTIVATION_REVISION): HubCommand[] {
  if (!view.permissions.canPublish) throw Error("An existing Product Hub administrator is required");
  if (view.published.id !== expectedRevision || view.draft) throw Error("Review the current revision and existing draft before preparing Rosca offers");
  const original = view.products.find(p => p.id === "rosca-de-reyes");
  if (!original || original.commercialState !== "published") throw Error("The published Rosca identity is required");
  for (const [index, size] of roscaSizes.entries()) {
    const v = original.variants.find(v => v.skuId === roscaSku("classic", size));
    if (!v || v.priceFils !== [2200, 10000, 16000, 22000][index] || !v.active || v.availability !== "available" || v.commercialState !== "published")
      throw Error("Classic prices or availability differ from the approved baseline");
  }
  const commands: HubCommand[] = [];
  const add = (command: HubCommand) => commands.push({ ...command, expectedVersion: view.version + commands.length });
  if (!view.categories.some(c => c.id === "rosca-de-reyes"))
    add({ type: "addCategory", expectedVersion: 0, category: { id: "rosca-de-reyes", name: rosca.en, translations: translations(rosca) } });
  for (const [id, name, advanceOrder] of [["rosca-commercial", rosca.en, true], ["hot-chocolate", hot.en, false]] as const) {
    const existing = view.families.find(f => f.id === id);
    if (existing && (existing.categoryId !== "rosca-de-reyes" || existing.pack)) throw Error("The target family needs review");
    if (!existing) add({ type: "saveFamily", expectedVersion: 0, family: { id, categoryId: "rosca-de-reyes", name, pack: false, advanceOrder } });
  }
  const variants = original.variants.map(variantInput);
  for (const kind of ["filled", "blackberry"] as const) for (const [index, size] of roscaSizes.entries()) {
    const price = { filled: [2800, 13000, 19500, 27000], blackberry: [null, 16000, 22000, 30000] }[kind][index];
    if (price == null) continue;
    const sku = roscaSku(kind, size);
    const names = Object.fromEntries(locales.map(locale => [locale, `${rosca[locale]} · ${roscaNames[locale][kind]} · ${roscaNames[locale][size]}`])) as Localized;
    const sizes = Object.fromEntries(locales.map(locale => [locale, roscaNames[locale][size]])) as Localized;
    const existing = variants.find(v => v.skuId === sku);
    if (existing && existing.priceFils !== price) throw Error("An existing Rosca offer has a different price");
    if (existing) Object.assign(existing, { commercialState: "published", active: true, availability: "available" });
    else variants.push(variant(sku, names, sizes, price, roscaNames.en[kind]));
  }
  add({ type: "saveProduct", expectedVersion: 0, product: { ...productInput(original), categoryId: "rosca-de-reyes", familyId: "rosca-commercial" }, variants });
  const originalHot = view.products.find(p => p.id === "hot-chocolate");
  const hotVariants = originalHot?.variants.map(variantInput) ?? [];
  for (const [sku, sizes, price] of [
    ["hot-chocolate-500-ml", { en: "500 ml", es: "500 ml", ar: "٥٠٠ مل" }, 3000],
    ["hot-chocolate-1-litre", { en: "1 litre", es: "1 litro", ar: "لتر واحد" }, 5000],
  ] as const) {
    const existing = hotVariants.find(v => v.skuId === sku);
    if (existing && existing.priceFils !== price) throw Error("An existing Hot Chocolate offer has a different price");
    if (existing) Object.assign(existing, { commercialState: "published", active: true, availability: "available" });
    else hotVariants.push(variant(sku, Object.fromEntries(locales.map(locale => [locale, `${hot[locale]} · ${sizes[locale]}`])) as Localized, sizes, price, null));
  }
  add({ type: "saveProduct", expectedVersion: 0, product: originalHot ? { ...productInput(originalHot), categoryId: "rosca-de-reyes", familyId: "hot-chocolate", commercialState: "published" } : {
    id: "hot-chocolate", slug: "hot-chocolate", categoryId: "rosca-de-reyes", familyId: "hot-chocolate", name: hot.en,
    description: null, commercialState: "published", translations: translations(hot), media: [],
  }, variants: hotVariants });
  return commands;
}
