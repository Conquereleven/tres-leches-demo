export const catalogueGroups = [
  { id: "all", en: "All Products", es: "Todos", ar: "الكل" },
  { id: "cakes", en: "Cakes", es: "Pasteles", ar: "الكعكات" },
  { id: "bakery", en: "Bakery", es: "Panadería", ar: "المخبوزات" },
  { id: "panettone", en: "Panettone", es: "Panettone", ar: "بانيتوني" },
  { id: "special", en: "Special Flavors", es: "Sabores especiales", ar: "نكهات خاصة" },
  { id: "cakes-older-options", en: "Cakes Older Options", es: "Pasteles clásicos", ar: "خيارات الكعكات الكلاسيكية" },
  { id: "rosca-de-reyes", en: "Rosca de Reyes", es: "Rosca de Reyes", ar: "روسكا دي رييس" },
] as const;

export type CatalogueGroup = typeof catalogueGroups[number]["id"];

const olderCakeIds = new Set(["cheesecake", "carrot-cake", "tres-leches-premium--tiramisu"]);
export function catalogueGroupFor(category: string, productId?: string): CatalogueGroup {
  if (category === "cakes-older-options" || (productId && olderCakeIds.has(productId))) return "cakes-older-options";
  if (category === "seasonal" || category === "rosca-de-reyes") return "rosca-de-reyes";
  if (category === "cakes" || category === "jars") return "cakes";
  if (category === "bakery" || category === "pan" || category === "conchas") return "bakery";
  if (category === "panettone") return "panettone";
  return "special";
}

export function catalogueGroupFromQuery(value: string): CatalogueGroup {
  if (["mexican", "mexican-bakery", "pan", "conchas"].includes(value)) return "bakery";
  return catalogueGroups.find(group => group.id === value)?.id ?? "all";
}

const bakery = "/brand/approved/3l-media-002/bakery-0-m002-002";
const pan = "/brand/rt013/rt013-pan-editorial-82";
const classic = "/brand/approved/tres-leches-classic";
const mango = "/brand/approved/tres-leches-mango-mango";

type EditorialPhoto = { src: string; srcSet: string; sizes: string };
const pairingSizes = "(max-width: 600px) 47vw, (max-width: 1150px) 50vw, 550px";
const pairing = (src: string, small: number, large: number, extension: string): EditorialPhoto => ({
  src: `${src}-${large}.${extension}`,
  srcSet: `${src}-${small}.${extension} ${small}w, ${src}-${large}.${extension} ${large}w`,
  sizes: pairingSizes,
});

export const editorialPhotos: Record<Exclude<CatalogueGroup, "all">, readonly EditorialPhoto[]> = {
  bakery: [pairing(bakery, 640, 960, "avif"), pairing(pan, 480, 960, "webp")],
  cakes: [pairing(classic, 320, 960, "webp"), pairing(mango, 320, 960, "webp")],
  panettone: [],
  special: [],
  "cakes-older-options": [],
  "rosca-de-reyes": [{
    src: "/brand/editorial/rosca-de-reyes.jpg",
    srcSet: "/brand/editorial/rosca-de-reyes-480.jpg 480w, /brand/editorial/rosca-de-reyes.jpg 800w",
    sizes: "(max-width: 1150px) 94vw, 1100px",
  }],
};
