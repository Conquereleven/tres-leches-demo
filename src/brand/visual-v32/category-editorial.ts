export const catalogueGroups = [
  { id: "all", en: "All Products", es: "Todos", ar: "الكل" },
  { id: "cakes", en: "Cakes", es: "Pasteles", ar: "الكعكات" },
  { id: "bakery", en: "Bakery", es: "Panadería", ar: "المخبوزات" },
  { id: "panettone", en: "Panettone", es: "Panettone", ar: "بانيتوني" },
  { id: "special", en: "Special Flavors", es: "Sabores especiales", ar: "نكهات خاصة" },
  { id: "cakes-older-options", en: "Cake Other Options", es: "Pasteles clásicos", ar: "خيارات الكعكات الكلاسيكية" },
  { id: "rosca-de-reyes", en: "Rosca de Reyes", es: "Rosca de Reyes", ar: "روسكا دي رييس" },
] as const;

export type CatalogueGroup = typeof catalogueGroups[number]["id"];

const olderCakeIds = new Set(["cheesecake", "carrot-cake", "tres-leches-premium--tiramisu"]);
export function catalogueGroupFor(category: string, productId?: string): CatalogueGroup {
  if (category === "cakes-older-options" || (productId && olderCakeIds.has(productId))) return "cakes-older-options";
  if (category === "rosca-de-reyes" || productId === "rosca-de-reyes") return "rosca-de-reyes";
  if (category === "cakes" || category === "jars") return "cakes";
  if (category === "bakery" || category === "pan" || category === "conchas") return "bakery";
  if (category === "panettone") return "panettone";
  return "special";
}

export function catalogueGroupFromQuery(value: string): CatalogueGroup {
  if (["mexican", "mexican-bakery", "pan", "conchas"].includes(value)) return "bakery";
  return catalogueGroups.find(group => group.id === value)?.id ?? "all";
}

export function editorialPhoto(group: Exclude<CatalogueGroup, "all">) {
  if(group==="bakery")return {
    src:"/brand/editorial/sprint-01/bakery-card-1200.jpg",
    srcSet:"/brand/editorial/sprint-01/bakery-card-640.jpg 640w, /brand/editorial/sprint-01/bakery-card-1200.jpg 1200w",
    sizes:"(max-width: 1160px) 96vw, 1100px",
  };
  const base = `/brand/editorial/sprint-01-1/${group}`;
  return {
    src: `${base}-1280.jpg`,
    srcSet: `${base}-640.jpg 640w, ${base}-1280.jpg 1280w`,
    sizes: "(max-width: 600px) 94vw, (max-width: 1160px) 96vw, 1100px",
  };
}
