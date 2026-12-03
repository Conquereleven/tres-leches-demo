import assert from "node:assert/strict";
import { test } from "node:test";
import { selectionAllergens, allergenNames } from "../../shared/rosca-allergens";
import { roscaLines, roscaSizes, roscaSku, fillings, toppings } from "../../shared/rosca";

test("merchant matrix covers all 152 Rosca configurations without losing base allergens", () => {
  let count = 0;
  for (const kind of roscaLines) for (const size of roscaSizes) {
    if (kind === "blackberry" && size === "mono-portion") continue;
    for (const filling of kind === "filled" ? fillings : [undefined]) for (let mask = 0; mask < 8; mask++) {
      const chosen = toppings.filter((_, bit) => mask & 1 << bit);
      const actual = selectionAllergens(roscaSku(kind, size), { ...(filling && { filling }), toppings: chosen })!;
      const expected = new Set(["gluten", "milk", "egg"]);
      if (filling === "gianduja" || chosen.includes("nutella-hazelnuts")) { expected.add("hazelnuts"); expected.add("soy"); }
      if (chosen.includes("dulce-walnuts")) expected.add("walnuts");
      if (chosen.includes("pistachio")) expected.add("pistachios");
      assert.deepEqual(new Set(actual), expected);
      assert.equal(actual.length, expected.size);
      for (const locale of ["en", "es", "ar"] as const) assert.ok(actual.every(item => allergenNames[locale][item]));
      count++;
    }
  }
  assert.equal(count, 152);
});
test("legacy Classic, incomplete filling, Hot Chocolate and unrelated SKUs have scoped declarations", () => {
  assert.deepEqual(selectionAllergens("rosca-de-reyes-mono-portion"), ["gluten", "milk", "egg"]);
  assert.deepEqual(selectionAllergens("rosca-de-reyes-filled-500-g"), ["gluten", "milk", "egg"]);
  for (const sku of ["hot-chocolate-500-ml", "hot-chocolate-1-litre"]) assert.deepEqual(selectionAllergens(sku), ["milk"]);
  for (const sku of ["hot-chocolate-unknown", "rosca-de-reyes-blackberry-mono-portion", "rosca-de-reyes-unknown", "B111"]) assert.equal(selectionAllergens(sku), null);
});
