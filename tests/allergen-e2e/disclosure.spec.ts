import { expect, test } from "@playwright/test";
import { allergenNames } from "../../shared/rosca-allergens";

for (const locale of ["en", "es", "ar"] as const) for (const width of [320, 1440]) {
  test(`dynamic disclosure and purchase paths ${locale} ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    // Block every operational or payment write; only safe quotes are permitted.
    await page.route("**/api/**", route => {
      const r = route.request();
      return r.method() === "GET" || new URL(r.url()).pathname === "/api/checkout/quote" ? route.continue() : route.abort();
    });
    await page.goto(`/bakery?category=rosca-de-reyes&lang=${locale}`);
    const builder = page.locator("[data-rosca-configurator]");
    const declaration = builder.locator("[data-allergen-sku]");
    await expect(declaration).toContainText(allergenNames[locale].egg);
    await expect(declaration).not.toContainText(allergenNames[locale].soy);
    if (locale === "ar") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await builder.locator('fieldset').nth(0).getByRole("radio").nth(1).check();
    await expect(builder.getByRole("button", { name: /Add to cart|Añadir al carrito|أضف إلى السلة/ })).toBeDisabled();
    const filling = builder.locator('fieldset').nth(2).getByRole("radio");
    await filling.nth(2).check();
    await expect(declaration).toContainText(allergenNames[locale].soy);
    await expect(declaration).toContainText(allergenNames[locale].hazelnuts);
    await filling.nth(0).check();
    await expect(declaration).not.toContainText(allergenNames[locale].soy);
    await expect(declaration).not.toContainText(allergenNames[locale].hazelnuts);
    for (const box of await builder.getByRole("checkbox").all()) await box.check();
    for (const allergen of Object.values(allergenNames[locale])) await expect(declaration).toContainText(allergen);
    await filling.nth(1).check();
    await expect(declaration).toContainText(allergenNames[locale].egg);
    await builder.getByRole("button", { name: /Add to cart|Añadir al carrito|أضف إلى السلة/ }).click();
    const hot = page.locator(".rosca-chocolate");
    await expect(hot.locator("[data-allergen-sku]")).toContainText(allergenNames[locale].milk);
    await expect(hot.locator("[data-allergen-sku]")).not.toContainText(allergenNames[locale].egg);
    await hot.getByRole("radio").nth(1).check();
    await hot.getByRole("button", { name: /Add to cart|Añadir al carrito|أضف إلى السلة/ }).click();
    await page.screenshot({ path: info.outputPath("builder.png"), fullPage: true });
    await page.goto(`/cart?lang=${locale}`);
    await expect(page.locator('.v32-new-cart-row [data-allergen-sku]')).toHaveCount(2);
    await expect(page.locator('[data-allergen-sku^="rosca-"]').first()).toContainText(allergenNames[locale].soy);
    const widths = await page.locator("[data-allergen-sku]").evaluateAll(nodes => nodes.map(n => ({ width: n.clientWidth, scroll: n.scrollWidth })));
    for (const box of widths) expect(box.scroll).toBeLessThanOrEqual(box.width + 1);
    await page.locator('a.v32-new-action[href^="/checkout"]').click();
    const checkout = page.locator('.b-co-summary > [data-checkout-allergen-item] [data-allergen-sku]');
    await expect(checkout).toHaveCount(2);
    await expect(checkout.first()).toBeVisible();
    await expect(checkout.first()).toContainText(allergenNames[locale].walnuts);
    await expect(checkout.first()).toContainText(allergenNames[locale].pistachios);
    await page.screenshot({ path: info.outputPath("checkout.png"), fullPage: true });
    // Generic product popup is another direct Hot Chocolate purchase path.
    await page.goto(`/menu/hot-chocolate?lang=${locale}`);
    await page.locator('[data-product-id="hot-chocolate"]').click();
    await expect(page.locator('[role="dialog"] [data-allergen-sku]')).toContainText(allergenNames[locale].milk);
  });
}

for (const locale of ["en", "es", "ar"] as const) test(`collapsed checkout identifies two distinct Roscas ${locale}`, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  const lines = [
    { productId: "rosca-de-reyes-filled-500-g", quantity: 1, rosca: { filling: "nata", toppings: [] } },
    { productId: "rosca-de-reyes-filled-500-g", quantity: 1, rosca: { filling: "gianduja", toppings: ["dulce-walnuts"] } },
  ];
  await page.addInitScript(seed => localStorage.setItem("3l-cart", JSON.stringify(seed)), lines);
  await page.goto(`/checkout?lang=${locale}`);
  const items = page.locator("[data-checkout-allergen-item]");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0)).toBeVisible();
  await expect(items.nth(1)).toBeVisible();
  await expect(items.nth(0)).toContainText(locale === "ar" ? "ناتا" : "Nata");
  await expect(items.nth(1)).toContainText(locale === "ar" ? "جياندويا" : locale === "es" ? "gianduja" : "Gianduja");
  await expect(items.nth(0)).not.toContainText(allergenNames[locale].walnuts);
  await expect(items.nth(1)).toContainText(allergenNames[locale].walnuts);
  await expect(items.nth(1)).toContainText(allergenNames[locale].soy);
});
