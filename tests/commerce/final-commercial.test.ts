import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { Store } from "../../server/db/store";
import { hubCommand, hubView } from "../../server/catalog/product-hub";
import { storefrontCatalog } from "../../server/catalog/storefront-api";
import { CommerceService } from "../../server/domain/service";
import { DisabledWhatsAppProvider } from "../../server/adapters/blocked";
import { addDays, canonicalCartHash, createWebCheckout, dubaiToday, quoteWebCheckout, readWebCheckoutStatus } from "../../server/domain/web-checkout";
import { frozenCheckout } from "../../server/domain/frozen-checkout";
import { integratedFixture } from "../fixtures/rt01-integrated-server";
import { seedFinalCommercial, draftCakeIds } from "../fixtures/final-commercial";
import { commerceLineSchema, lineKey } from "../../shared/pack-composition";
import { fillings, roscaLines, roscaSizes, roscaSku, toppings, type RoscaModifiers } from "../../shared/rosca";
import { recommendations } from "../../src/brand/discovery";
import { catalogueGroupFor, catalogueGroupFromQuery } from "../../src/brand/visual-v32/category-editorial";
import { operationalProductName } from "../../src/commerce/product-names";

test("Sprint 01 flows use the published fixture, server pricing and immutable order snapshots", async t => {
  const savedEnvironment = process.env.APP_ENV;
  const savedDynamic = process.env.STOREFRONT_DYNAMIC_CATALOG_ENABLED;
  process.env.APP_ENV = "test";
  process.env.STOREFRONT_DYNAMIC_CATALOG_ENABLED = "true";
  const { initial, payment, providerState } = integratedFixture();
  const store = new Store(":memory:", "test", initial);
  const service = new CommerceService(store, new DisabledWhatsAppProvider(), payment);
  service.deliveryAddressMode = "legacy";
  try {
    const baseline = storefrontCatalog(store.read());
    const quote = (lines: unknown[]) => quoteWebCheckout(service, { lines, fulfillmentMethod: "pickup" });
    const checkoutLine = (productId: string, quantity: number, toppingIds: RoscaModifiers["toppings"], filling?: RoscaModifiers["filling"]) =>
      ({ productId, quantity, rosca: { toppings: toppingIds, ...(filling && { filling }) } });
    const legacyRosca = baseline.products.find(product => product.id === "rosca-de-reyes");
    assert.equal(legacyRosca?.categoryId, "seasonal");
    assert.equal(catalogueGroupFor("seasonal", "rosca-de-reyes"), "rosca-de-reyes");
    assert.equal(catalogueGroupFor("seasonal", "another-product"), "special");
    for (const [size, price] of roscaSizes.map((size, index) => [size, [3500, 10000, 16000, 22000][index]] as const)) {
      const sku = roscaSku("classic", size);
      assert.equal(quote([{productId:sku, quantity:1}]).totalFils, price);
      assert.throws(() => quote([checkoutLine(sku, 1, [])]), {status:422});
      assert.throws(() => quote([checkoutLine(sku, 1, ["pistachio"])]), {status:422});
    }
    assert.throws(() => quote([checkoutLine(roscaSku("filled", "500-g"), 1, [], "nata")]), {status:422});
    seedFinalCommercial(store);
    const catalog = storefrontCatalog(store.read());

    await t.test("existing identities, special flavors, legacy groups and private draft boundary", () => {
      const ids = catalog.products.map(p => p.id);
      const skus = catalog.products.flatMap(p => p.options.map(o => o.id));
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(new Set(skus).size, skus.length);
      assert.ok(baseline.products.every(p => ids.includes(p.id) && p.options.every(o => skus.includes(o.id))));
      assert.deepEqual(catalog.products.filter(p => p.categoryId === "cakes-older-options").map(p => p.id).sort(),
        ["carrot-cake", "cheesecake", "tres-leches-premium--tiramisu"]);
      for (const product of baseline.products.filter(p => p.familyId.startsWith("special-flavours")))
        assert.deepEqual(catalog.products.find(p => p.id === product.id), product);
      for (const id of ["mexican", "mexican-bakery", "pan", "conchas", "bakery"])
        assert.equal(catalogueGroupFromQuery(id), "bakery");
      for (const id of ["pan", "conchas", "bakery"]) assert.equal(catalogueGroupFor(id), "bakery");
      const admin = hubView(store.read(), {id:"test", role:"admin"}, {enabled:true, publishEnabled:true, publishBlocked:null});
      assert.ok(admin.available);
      for (const id of draftCakeIds) {
        assert.ok(!ids.includes(id));
        const draft: typeof admin.products[number] | undefined = admin.products.find(p => p.id === id);
        assert.equal(draft?.commercialState, "draft");
        assert.deepEqual(draft?.variants, []);
        assert.deepEqual(draft?.media, []);
      }
      assert.throws(() => hubView(store.read(), {id:"test", role:"operator"}, {enabled:true, publishEnabled:true, publishBlocked:null}));
    });

    await t.test("all 152 size, filling and distinct topping combinations quote in exact fils", () => {
      const expected = {
        classic: [2200, 10000, 16000, 22000],
        filled: [2800, 13000, 19500, 27000],
        blackberry: [null, 16000, 22000, 30000],
      };
      let count = 0;
      for (const kind of roscaLines) for (const [index, size] of roscaSizes.entries()) {
        const base = expected[kind][index];
        const sku = roscaSku(kind, size);
        if (base == null) {
          assert.throws(() => quote([checkoutLine(sku, 1, [])]), /Invalid Rosca/);
          continue;
        }
        for (const filling of kind === "filled" ? fillings : [undefined]) {
          for (let mask = 0; mask < 8; mask++) {
            const preparation = toppings.filter((_, bit) => mask & (1 << bit));
            const surcharge = [0, 1000, 1500, 2000][preparation.length]!;
            const line = checkoutLine(sku, 2, preparation, filling);
            const actual = quote([line]);
            assert.equal(actual.subtotalFils, (base + surcharge) * 2);
            assert.equal(actual.totalFils, actual.subtotalFils);
            count++;
          }
        }
      }
      assert.equal(count, 152);
      for (const [sku, quantity, price] of [["hot-chocolate-500-ml", 1, 3000], ["hot-chocolate-1-litre", 2, 10000]] as const)
        assert.equal(quote([{ productId: sku, quantity }]).totalFils, price);

      const sample = checkoutLine(roscaSku("filled", "1-kg"), 1, [...toppings], "gianduja");
      assert.equal(quote([sample]).totalFils, 21500);
      const canonical = canonicalCartHash(service, { lines: [sample], fulfillmentMethod: "pickup" });
      assert.equal(canonicalCartHash(service, { lines: [{...sample, rosca:{ ...sample.rosca, toppings:[...toppings].reverse() }}], fulfillmentMethod: "pickup" }), canonical);
      assert.notEqual(canonicalCartHash(service, { lines: [{...sample, rosca:{ ...sample.rosca, filling:"nata" }}], fulfillmentMethod: "pickup" }), canonical);
      assert.notEqual(lineKey(sample), lineKey({...sample, rosca:{ ...sample.rosca, filling:"nata" }}));
      for (const line of [
        {...sample, quantity: 0}, {...sample, quantity: 1.5}, {...sample, quantity: -2},
        {...sample, quantity: Number.MAX_SAFE_INTEGER},
        {...sample, priceFils: 1}, {...sample, rosca:{ ...sample.rosca, surchargeFils: 1 }},
        {...sample, rosca:{ toppings:["pistachio","pistachio"], filling:"nata" }},
        {...sample, rosca:{ toppings:["unknown"], filling:"nata" }},
        {...sample, rosca:{ ...sample.rosca, filling: "unknown" }},
        {...sample, rosca:undefined}, checkoutLine(roscaSku("classic", "1-kg"), 1, [], "nata"),
        checkoutLine("hot-chocolate-1-litre", 1, ["pistachio"]),
      ]) assert.throws(() => quote([line]));
      assert.equal(providerState.creates, 0);
    });

    await t.test("the accepted order freezes preparation and price, including B111 and Hot Chocolate", async () => {
      const roscaLine = checkoutLine(roscaSku("blackberry", "500-g"), 2, ["dulce-walnuts", "pistachio"]);
      const lines = [
        roscaLine,
        { productId: "hot-chocolate-500-ml", quantity: 1 },
        { productId: "B111", quantity: 6 },
      ];
      const total = quote(lines).totalFils;
      assert.equal(total, 41000);
      const key = randomUUID();
      await createWebCheckout(service, {
        lines, fulfillmentMethod: "pickup",
        pickup: { pickupDate: addDays(dubaiToday(), 3), preferredTime: "4:00 PM – 9:00 PM" },
        customer: { firstName: "Synthetic", lastName: "Buyer", phone: "0500000000", email: "buyer@example.invalid" },
        billing: { sameAsDelivery:false, name:"Synthetic Buyer", address1:"Synthetic Street", city:"Dubai", country:"AE" },
      }, key, "web", "https://test.example.invalid");
      const status = readWebCheckoutStatus(service, key);
      const { orders, payments } = store.read();
      const order = orders.find(o => o.id === status.orderId)!;
      const accepted = payments.find(p => p.id === order.paymentId)!;
      const frozen = frozenCheckout(order, accepted);
      assert.equal(accepted.amountFils, total);
      assert.equal(frozen.items[0]?.unitPriceFils, 17500);
      assert.equal(order.lines[0]?.roscaSnapshot?.preparation, "Dulce de leche & walnuts · Pistachio & pistachios");
      assert.deepEqual(status.summary?.items[0]?.rosca, roscaLine.rosca);
      const frozenNames = structuredClone(order);
      frozenNames.lines[0]!.roscaSnapshot!.preparation = "Previously accepted preparation wording";
      assert.equal(frozenCheckout(frozenNames, accepted).subtotalFils, total);
      frozenNames.lines[0]!.roscaSnapshot!.unitPriceFils = 1;
      assert.throws(() => frozenCheckout(frozenNames, accepted), {status:409});
      const bolillo = order.catalogSnapshot!.find(p => p.id === "B111")!;
      assert.equal(bolillo.name, "Bolillos");
      assert.deepEqual(operationalProductName(bolillo.id, bolillo.name), {
        original: "Bolillos", name: "Mexican Bolillo", reviewRequired: false,
      });
      assert.equal(operationalProductName("B111", "Unrecognized historical definition").reviewRequired, true);
      assert.equal(providerState.creates, 1);
    });

    await t.test("recommendations resolve only eligible options and deduplicate mixed carts", () => {
      const config = {
        enabled: true, mode: "test", slots: [], dates: {min:"", max:""}, zones: [],
        products: catalog.products.flatMap(p => p.options.map(o => ({...o, description: o.content.en.description ?? o.name}))),
      };
      const now = new Date();
      const lines = [
        {productId:"rosca-de-reyes-500-g", quantity:1},
        {productId:"B111", quantity:6},
        {productId:"tres-leches-classic-68-personas", quantity:1},
      ].map(l => commerceLineSchema.parse(l));
      const results = recommendations(catalog, config, lines, undefined, now);
      const chocolate = results.find(r => r.product.id === "hot-chocolate");
      assert.deepEqual(chocolate?.options.map(o => o.priceFils), [3000, 5000]);
      assert.equal(new Set(results.map(r => r.product.id)).size, results.length);
      assert.ok(results.every(r => r.options.every(o => !lines.some(l => l.productId === o.id))));
      assert.ok(!recommendations(catalog, config, [{productId:"B111",quantity:6}], undefined, now).some(r => r.product.id === "milk"));
    });
    await t.test("a published revision cannot expose an active private seasonal variant", () => {
      const actor = {id:"test", role:"admin" as const};
      const flags = {enabled:true, publishEnabled:true, publishBlocked:null};
      const before = hubView(store.read(), actor, flags);
      assert.ok(before.available);
      const current = before.products.find(p => p.id === "hot-chocolate");
      assert.ok(current && current.familyId && current.categoryId);
      const {id, slug, familyId, categoryId, name, description, commercialState, translations, media} = current;
      hubCommand(store, actor, randomUUID(), {
        type:"saveProduct", expectedVersion:before.version,
        product:{id, slug, familyId, categoryId, name, description, commercialState, translations, media},
        variants: current.variants.map(({skuId, flavor, size, packQuantity, commercialState, translations, media,
          catalogName, operationsName, priceFils, active, availability}) => ({
          skuId, flavor, size, packQuantity, translations, media, catalogName, operationsName, priceFils, active, availability,
          commercialState: skuId === "hot-chocolate-500-ml" ? "draft" : commercialState,
        })),
      }, flags);
      hubCommand(store, actor, randomUUID(), {
        type:"publish", expectedVersion:before.version+1, expectedPublishedRevision:before.published.id,
      }, flags);
      assert.ok(store.read().catalog!.find(p => p.id === "hot-chocolate-500-ml")?.active);
      const publicOptions = storefrontCatalog(store.read()).products.find(p => p.id === "hot-chocolate")?.options;
      assert.deepEqual(publicOptions?.map(p => p.id), ["hot-chocolate-1-litre"]);
      assert.throws(() => quote([{productId:"hot-chocolate-500-ml", quantity:1}]), {status:422});
      assert.equal(quote([{productId:"hot-chocolate-1-litre", quantity:1}]).totalFils, 5000);
    });
  } finally {
    store.close();
    if (savedEnvironment === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = savedEnvironment;
    if (savedDynamic === undefined) delete process.env.STOREFRONT_DYNAMIC_CATALOG_ENABLED;
    else process.env.STOREFRONT_DYNAMIC_CATALOG_ENABLED = savedDynamic;
  }
});
