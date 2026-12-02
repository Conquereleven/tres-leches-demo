/** Sprint 01 catalogue rehearsal. Used solely with an isolated test store. */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { hubCommand, hubUpload, hubView, type HubCommand, type HubFlags } from "../../server/catalog/product-hub";
import type { Store } from "../../server/db/store";
import type { Actor } from "../../server/domain/model";
import { roscaLines, roscaSizes, roscaSku, roscaNames } from "../../shared/rosca";
import { draftPanettoneFixture, publishBolilloPhotoFixture } from "./rt012-panettone";

const admin: Actor = { id: "fixture-admin", role: "admin" };
const flags: HubFlags = { enabled: true, publishEnabled: true, publishBlocked: null };
const locales = ["en", "es", "ar"] as const;
type Name = Record<typeof locales[number], string>;
type Save = Extract<HubCommand, { type: "saveProduct" }>;
type Variant = Save["variants"][number];
type Product = Save["product"];
const content = (names: Name, sizes?: Name): Product["translations"] => Object.fromEntries(
  locales.map(locale => [locale, { name: names[locale], description: null, variantLabel: null,
    ...(sizes ? { sizeLabel: sizes[locale] } : {}) }]),
) as Product["translations"];
const named = (en: string, es: string, ar: string): Name => ({ en, es, ar });

const rosca = named("Rosca de Reyes", "Rosca de Reyes", "روسكا دي رييس");
const hotChocolate = named("Hot Chocolate", "Chocolate caliente", "شوكولاتة ساخنة");
const olderCakes = named("Cakes Older Options", "Pasteles clásicos", "خيارات الكعكات الكلاسيكية");
const prices = {
  classic: [2200, 10000, 16000, 22000],
  filled: [2800, 13000, 19500, 27000],
  blackberry: [null, 16000, 22000, 30000],
} as const;
export const draftCakeIds = ["fruit-tart", "mil-hojas", "chocolate-cake"] as const;
type GalleryRehearsal = {
  photos: { photo_id: string; status: string; alt: Product["translations"];
    derivatives: { file: string; sha256: string }[] }[];
  products: { product_id: string; assigned_photo_ids: string[] }[];
};

export function seedFinalCommercial(store: Store, galleryPlan?: URL) {
  assert.equal(process.env.APP_ENV, "test", "Only a disposable test profile can use this rehearsal");
  draftPanettoneFixture(store).publish();
  publishBolilloPhotoFixture(store);
  const view = (): Extract<ReturnType<typeof hubView>, { available: true }> => {
    const hub = hubView(store.read(), admin, flags);
    assert.ok(hub.available);
    return hub;
  };
  const run = (raw: HubCommand) => hubCommand(store, admin, randomUUID(), raw, flags);
  const save = (product: Product, variants: Variant[]) =>
    run({ type: "saveProduct", expectedVersion: view().version, product, variants });
  const liveProduct = (id: string): { product: Product; variants: Variant[] } => {
    const current = view().products.find(product => product.id === id);
    assert.ok(current, id);
    const { id: identity, slug, familyId, categoryId, name, description, commercialState, translations, media } = current;
    assert.ok(categoryId && familyId);
    return {
      product: { id: identity, slug, familyId, categoryId, name, description, commercialState, translations, media },
      variants: current.variants.map(v => ({
        skuId: v.skuId, flavor: v.flavor, size: v.size, packQuantity: v.packQuantity, commercialState: v.commercialState,
        translations: v.translations, media: v.media, operationsName: v.operationsName, catalogName: v.catalogName,
        priceFils: v.priceFils, active: v.active, availability: v.availability,
      })),
    };
  };
  const addCategory = (id: string, names: Name) => {
    run({type: "addCategory", expectedVersion: view().version,
      category: { id, name: names.en, translations: content(names) }});
  };
  const family = (id: string, categoryId: string, name: string) => {
    run({type: "saveFamily", expectedVersion: view().version,
      family: { id, categoryId, name, pack: false, advanceOrder: false }});
  };
  const publish = () => {
    const hub = view();
    assert.ok(hub.issues.every(i => i.level !== "error"), JSON.stringify(hub.issues.filter(i => i.level === "error")));
    run({type: "publish", expectedVersion: hub.version, expectedPublishedRevision: hub.published.id});
  };

  if (galleryPlan) {
    const plan = JSON.parse(readFileSync(galleryPlan, "utf8")) as GalleryRehearsal;
    const ids = new Map<string, string>();
    for (const photo of plan.photos.filter(item => item.status === "APPROVED_GALLERY")) {
      const [primary, ...responsive] = photo.derivatives.map((derivative): {bytes: Buffer; declaredType: string} => {
        const bytes: Buffer = readFileSync(new URL(derivative.file, galleryPlan));
        assert.equal(createHash("sha256").update(bytes).digest("hex"), derivative.sha256);
        return {bytes, declaredType: "image/webp"};
      });
      assert.ok(primary);
      const output = hubUpload(store, admin, randomUUID(), primary.bytes, primary.declaredType,
        { expectedVersion: view().version, alt: photo.alt }, flags, new Date(), responsive) as { assetId: string };
      ids.set(photo.photo_id, output.assetId);
    }
    for (const link of plan.products) {
      const { product, variants } = liveProduct(link.product_id);
      let order = Math.max(-1, ...product.media.filter(item => item.role === "gallery").map(item => item.order)) + 1;
      for (const photo of link.assigned_photo_ids) {
        const assetId = ids.get(photo);
        assert.ok(assetId);
        if (!product.media.some(item => item.assetId === assetId)) product.media.push({assetId, role: "gallery", order: order++});
      }
      save(product, variants);
    }
  }
  const existingBolillo = liveProduct("111");
  save(existingBolillo.product, existingBolillo.variants.map(v => ({ ...v, operationsName: "Mexican Bolillo" })));

  // A verified Normal cover can safely serve its matching Normal SKU.
  for (const id of ["panettone-normal", "panettone-chocolate", "panettone-pistacchio"]) {
    const { product, variants } = liveProduct(id);
    const cover = product.media.find(link => link.role === "primary");
    assert.ok(cover);
    save(product, variants.map(v => ({
      ...v, media: v.skuId.endsWith("-normal") ? [cover, ...v.media.filter(link => link.role !== "primary")] : v.media,
    })));
  }

  addCategory("cakes-older-options", olderCakes);
  family("cakes-older-options", "cakes-older-options", olderCakes.en);
  for (const id of ["cheesecake", "carrot-cake", "tres-leches-premium--tiramisu"]) {
    const { product, variants } = liveProduct(id);
    save({ ...product, categoryId: "cakes-older-options", familyId: "cakes-older-options" }, variants);
  }
  const previousRosca = liveProduct("rosca-de-reyes");
  addCategory("rosca-de-reyes", rosca);
  family("rosca-commercial", "rosca-de-reyes", rosca.en);
  const newVariant = (skuId: string, names: Name, sizes: Name, priceFils: number, flavor: string | null): Variant => ({
    skuId, flavor, size: sizes.en, packQuantity: null, commercialState: "published", translations: content(names, sizes),
    media: [], operationsName: names.en, catalogName: names.en, priceFils, active: true, availability: "available",
  });
  const roscaVariants = roscaLines.flatMap(kind => roscaSizes.flatMap((size, index) => {
    const price = prices[kind][index];
    if (price == null) return [];
    const names = Object.fromEntries(locales.map(locale => [
      locale, `${rosca[locale]} · ${roscaNames[locale][kind]} · ${roscaNames[locale][size]}`,
    ])) as Name;
    const sizes = Object.fromEntries(locales.map(locale => [locale, roscaNames[locale][size]])) as Name;
    return [newVariant(roscaSku(kind, size), names, sizes, price, roscaNames.en[kind])];
  }));
  save({ ...previousRosca.product, categoryId: "rosca-de-reyes", familyId: "rosca-commercial" }, roscaVariants);
  family("hot-chocolate", "rosca-de-reyes", hotChocolate.en);
  save({
    id: "hot-chocolate", slug: "hot-chocolate", familyId: "hot-chocolate",
    categoryId: "rosca-de-reyes", name: hotChocolate.en,
    description: null, commercialState: "published", media: [], translations: content(hotChocolate),
  }, [
    newVariant("hot-chocolate-500-ml", named("Hot Chocolate · 500 ml", "Chocolate caliente · 500 ml", "شوكولاتة ساخنة · ٥٠٠ مل"),
      named("500 ml", "500 ml", "٥٠٠ مل"), 3000, null),
    newVariant("hot-chocolate-1-litre", named("Hot Chocolate · 1 litre", "Chocolate caliente · 1 litro", "شوكولاتة ساخنة · لتر واحد"),
      named("1 litre", "1 litro", "لتر واحد"), 5000, null),
  ]);
  // Previously verified public PH baseline included this existing SKU.
  const mantecadas = named("Mantecadas", "Mantecadas", "مانتيكاداس");
  family("mantecadas", "bakery", mantecadas.en);
  save({
    id: "mantecadas", slug: "mantecadas", familyId: "mantecadas", categoryId: "bakery",
    name: mantecadas.en, description: null, commercialState: "published", media: [], translations: content(mantecadas),
  }, [{...newVariant("mantecadas-individual", mantecadas, mantecadas, 800, null),
    size: null, translations: content(mantecadas)}]);
  publish();

  const drafts = [named("Fruit Tart", "Tarta de frutas", "تارت الفواكه"),
    named("Mil Hojas", "Mil Hojas", "ميل أوخاس"), named("Chocolate Cake", "Pastel de chocolate", "كعكة الشوكولاتة")];
  draftCakeIds.forEach((id, index) => {
    const names = drafts[index]!;
    save({
      id, slug: null, familyId: "cakes-older-options", categoryId: "cakes-older-options",
      name: names.en, description: null, commercialState: "draft", media: [], translations: content(names),
    }, []);
  });
}
