import { seasonalOfferPublished } from "../catalog/seasonal-offers";
import { calculateRoscaPrice, validRoscaModifiers } from "../../shared/rosca";
import { calculatePackPrice } from "../../shared/pack-pricing";
import {
  isTricolorColor,
  snapshotTricolor,
  tricolorSpec,
} from "../../shared/tricolor";
import { packPricingPolicy, premiumPricingEnabled } from "./pack-pricing";
import {
  packSpec,
  normalizeComposition,
  componentName,
  distinctLines,
  type PackEligibility,
} from "../../shared/pack-composition";
import { validateFoundation } from "../catalog/contract";
import { requireThat, type State, type Line } from "./model";
export const packBuilderEnabled = (env = process.env) =>
  env.PERSONALIZED_PACKS_ENABLED === "true";
/** Published Foundation only. Absence means no component has been commercially approved. */
export function publishedPackRules(s: State): PackEligibility {
  if (!s.catalogFoundation) return [];
  return (
    validateFoundation(s.catalogFoundation, s.catalog ?? []).packEligibility ??
    []
  ).map((r) => ({
    ...r,
    componentSkuIds: r.componentSkuIds.filter(
      (id) => premiumPricingEnabled() || !id.endsWith("-chocolate-covering"),
    ),
  }));
}
export function validatePackLines(
  s: State,
  lines: Line[],
  enabled = packBuilderEnabled(),
) {
  requireThat(
    distinctLines(lines),
    "Duplicate composition or maximum box quantity exceeded",
    422,
  );
  const rules = enabled ? publishedPackRules(s) : [];
  for (const line of lines) {
    requireThat(validRoscaModifiers(line.productId, line.rosca), "Invalid Rosca configuration", 422);
    requireThat(seasonalOfferPublished(s, line.productId, !!line.rosca), "Product unavailable", 422);
    const tricolor = tricolorSpec(line.productId);
    if (tricolor) {
      requireThat(
        !line.composition &&
          (tricolor.kind === "single"
            ? isTricolorColor(line.color)
            : line.color === undefined),
        "Choose exactly one valid Tricolor color; fixed packs cannot be customized",
        422,
      );
      continue;
    }
    requireThat(
      line.color === undefined,
      "This product does not accept a color",
      422,
    );
    const spec = packSpec(line.productId);
    if (!enabled) {
      requireThat(!line.composition, "Personalized packs are not enabled", 422);
      continue;
    }
    if (!spec) {
      requireThat(
        !line.composition,
        "This product cannot contain pack components",
        422,
      );
      continue;
    }
    requireThat(
      line.composition?.length,
      "Choose all pack flavors before continuing",
      422,
    );
    const allowed =
      rules.find((r) => r.packSkuId === line.productId)?.componentSkuIds ?? [];
    requireThat(
      line.composition.every(
        (c) =>
          Number.isSafeInteger(c.units) &&
          c.units > 0 &&
          allowed.includes(c.componentSkuId) &&
          spec.components.some((x) => x.componentSkuId === c.componentSkuId) &&
          s.catalog?.some((p) => p.id === c.componentSkuId),
      ),
      "Pack flavor unavailable; review your selection",
      422,
    );
    requireThat(
      new Set(line.composition.map((c) => c.componentSkuId)).size ===
        line.composition.length &&
        line.composition.reduce((n, c) => n + c.units, 0) === spec.capacity,
      "Pack composition must equal its capacity",
      422,
    );
  }
}
export function snapshotPackLines(s: State, lines: Line[]): Line[] {
  validatePackLines(s, lines);
  return lines.map((line) =>
    line.rosca
      ? { ...line, roscaSnapshot: calculateRoscaPrice(
          line.productId, line.rosca, s.catalog!.find(p => p.id === line.productId)!.priceFils,
        ) }
      : tricolorSpec(line.productId)
      ? { ...line, packSnapshot: snapshotTricolor(line) }
      : !line.composition
        ? { ...line }
        : {
            ...line,
            composition: normalizeComposition(line.composition),
            ...(line.productId.startsWith("pan-de-muerto-") &&
            packPricingPolicy(s.catalog ?? [])
              ? {
                  priceSnapshot: calculatePackPrice(
                    line,
                    s.catalog!.find((p) => p.id === line.productId)!.priceFils,
                    packPricingPolicy(s.catalog ?? [])!,
                  ),
                }
              : {}),
            packSnapshot: {
              version: 1,
              revision: s.catalogFoundation!.revision.id,
              capacity: packSpec(line.productId)!.capacity,
              components: normalizeComposition(line.composition).map((c) => ({
                ...c,
                name: componentName(c.componentSkuId, "en"),
                names: {
                  en: componentName(c.componentSkuId, "en"),
                  es: componentName(c.componentSkuId, "es"),
                  ar: componentName(c.componentSkuId, "ar"),
                },
              })),
            },
          },
  );
}
