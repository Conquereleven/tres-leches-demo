import { test, expect } from "@playwright/test";

test("mobile catalog starts fresh public reads early, consumes each once, and preserves purchase", async ({ page, request, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const reads = new Map<string, number>();
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (["/api/storefront/catalog", "/api/checkout/config"].includes(path))
      reads.set(path, (reads.get(path) ?? 0) + 1);
  });
  await page.goto("/bakery?category=cakes&lang=en");
  const card = page.locator(".ref32-product").first();
  await expect(card).toBeVisible();
  expect(reads.get("/api/storefront/catalog")).toBe(1);
  expect(reads.get("/api/checkout/config")).toBe(1);
  await card.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const sku = await dialog.getAttribute("data-selected-sku");
  expect(sku).toBeTruthy();
  const config = await (await request.get("/api/checkout/config")).json();
  const price = config.products.find((p: { id: string }) => p.id === sku).priceFils;
  await expect(dialog.locator(".ref32-price strong")).toContainText(String(price / 100));
  await dialog.locator(".ref32-buy").click();
  await page.goto("/cart");
  await expect(page.locator(".v32-new-cart-row")).toHaveCount(1);
  await page.getByRole("link", { name: /checkout/i }).click();
  await expect(page.locator(".vr009-checkout .b-co-header")).toBeVisible();
  const quote = (productId: string) => request.post("/api/checkout/quote", {
    headers: { Origin: new URL(baseURL!).origin },
    data: { lines: [{ productId, quantity: 1 }], fulfillmentMethod: "pickup" },
  });
  const good = await quote(sku!);
  expect(good.ok()).toBeTruthy();
  expect(await good.json()).toMatchObject({ subtotalFils: price, eligible: true });
  // The quote API represents an unknown SKU as an ineligible quote, not a payment.
  const invalid = await quote("synthetic-unpublished-sku");
  expect(invalid.ok()).toBeTruthy();
  expect(await invalid.json()).toMatchObject({ eligible: false, subtotalFils: 0, totalFils: 0 });
});

test("a failed preloaded catalog never exposes bundled products or stale prices", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/storefront/catalog", route => route.fulfill({
    status: 503, json: { error: "synthetic outage" },
  }));
  await page.goto("/bakery?category=cakes&lang=en");
  await expect(page.locator(".v32-message")).toContainText("Online ordering is unavailable.");
  await expect(page.locator(".ref32-product")).toHaveCount(0);
});
