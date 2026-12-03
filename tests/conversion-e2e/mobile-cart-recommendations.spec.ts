import { expect, test, type Page } from "@playwright/test";
import { gotoWithCart } from "../helpers/storefront";

// The conversion suite boots the existing isolated, published-catalog fixture.
// Never run this against Production: cart storage is synthetic, no payment calls.
const pan = { productId: "pan-de-muerto-traditional-ajonjoli-mini-40-g", quantity: 6 };
const cake = { productId: "tres-leches-classic-13-personas", quantity: 1 };
const cases = [
  { name: "bakery", lines: [pan] },
  { name: "cakes", lines: [cake] },
  { name: "mixed", lines: [pan, cake] },
];
const widths = [320, 375, 390, 414, 430];

async function assertCartFits(page: Page) {
  const main = page.locator('[data-new-ui="cart"]');
  const suggestions = main.locator(".b-complementary");
  const cards = suggestions.locator(".b-recommendation");
  await expect(suggestions).toBeVisible();
  await expect(cards.first()).toBeVisible();
  // Root clipping already exists for decorative art; assert the actual
  // descendants' geometry so a clipped cart cannot pass on scrollWidth alone.
  const layout = await main.evaluate((element) => {
    const width = document.documentElement.clientWidth;
    const selected = element.querySelectorAll(
      ".v32-new-layout > *, .v32-new-cart-row, .v32-new-cart-row h3, .v32-new-cart-controls, .b-complementary, .b-complementary h2, .b-complementary-grid, .b-recommendation, .b-discovery-photo, .b-discovery-photo img, .b-recommendation-name, .b-recommendation select, .b-recommendation-add, .b-recommendation .b-link, .v32-new-action",
    );
    const outside = Array.from(selected).filter((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && (rect.left < -1 || rect.right > width + 1);
    }).map((node) => node.className);
    const overflowing = Array.from(element.querySelectorAll(
      ".v32-new-layout > *, .v32-new-cart-row, .b-complementary, .b-recommendation, .b-recommendation > div",
    )).filter((node) => node.scrollWidth > node.clientWidth + 1)
      .map((node) => node.className);
    const photos = Array.from(element.querySelectorAll(".b-discovery-photo"))
      .map((node) => {
        const { width, height } = node.getBoundingClientRect();
        return { width, height };
      });
    return { width, scroll: document.documentElement.scrollWidth, outside, overflowing, photos };
  });
  expect(layout.scroll).toBeLessThanOrEqual(layout.width + 1);
  expect(layout.outside).toEqual([]);
  expect(layout.overflowing).toEqual([]);
  expect(layout.photos.length).toBeGreaterThan(0);
  for (const photo of layout.photos) {
    expect(photo.width).toBeGreaterThanOrEqual(60);
    expect(photo.width).toBeLessThanOrEqual(80);
    expect(photo.height).toBeLessThanOrEqual(80);
  }
  const checkout = main.locator('a.v32-new-action[href^="/checkout"]');
  await expect(checkout).toBeVisible();
  await checkout.scrollIntoViewIfNeeded();
  await expect(checkout).toBeInViewport();
  await expect(main.locator(".v32-new-cart-controls input").first()).toBeVisible();
}

test.describe("V3.2 recommendations: mobile viewport and actual descendant bounds", () => {
  test.use({ isMobile: true, hasTouch: true });
  for (const scenario of cases)
    for (const locale of ["en", "es", "ar"] as const) {
      test(`${scenario.name} cart ${locale} fits all phone widths`, async ({ page }, info) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await gotoWithCart(page, `/cart?lang=${locale}`, scenario.lines, '[data-new-ui="cart"]');
        await expect(page.locator(".v32-new-cart-row")).toHaveCount(scenario.lines.length);
        if (locale === "ar") await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
        for (const width of widths) {
          await page.setViewportSize({ width, height: 844 });
          await assertCartFits(page);
        }
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem("3l-cart")!))).toEqual(scenario.lines);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.locator(".b-complementary").scrollIntoViewIfNeeded();
        await page.screenshot({ path: info.outputPath("cart-recommendations-390.png"), fullPage: true });
        await page.locator('a.v32-new-action[href^="/checkout"]').click();
        await expect(page).toHaveURL(/\/checkout(?:\?|$)/);
      });
    }
});
test("desktop mixed cart retains accessible recommendations and checkout", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gotoWithCart(page, "/cart?lang=en", [pan, cake], '[data-new-ui="cart"]');
  await expect(page.locator(".v32-new-cart-row")).toHaveCount(2);
  await assertCartFits(page);
});
