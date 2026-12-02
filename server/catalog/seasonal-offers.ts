import type { State } from "../domain/model";
import { isRoscaSku, offeredRoscaSku, roscaVariant } from "../../shared/rosca";

const isHotChocolateSku = (sku: string) => /^hot-chocolate-/i.test(sku);
const hotChocolateSizes = new Set(["hot-chocolate-500-ml", "hot-chocolate-1-litre"]);

export function seasonalOfferPublished(state: State, sku: string, configured = false) {
  const rosca = isRoscaSku(sku);
  if (!rosca && !isHotChocolateSku(sku)) return true;
  if (rosca ? !offeredRoscaSku(sku) : !hotChocolateSizes.has(sku)) return false;

  const legacyClassic = rosca && !configured && roscaVariant(sku)?.line === "classic";
  if (legacyClassic && !state.catalogFoundation) return true;

  const productId = rosca ? "rosca-de-reyes" : "hot-chocolate";
  const foundation = state.catalogFoundation;
  return !!foundation &&
    foundation.products.some(product =>
      product.id === productId && product.commercialState === "published" &&
      (legacyClassic || product.categoryId === "rosca-de-reyes")) &&
    foundation.variants.some(variant =>
      variant.skuId === sku && variant.productId === productId && variant.commercialState === "published");
}
