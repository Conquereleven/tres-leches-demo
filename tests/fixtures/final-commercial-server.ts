import { randomUUID, scryptSync } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../../server/http";
import { integratedFixture, integratedWebhookFixture } from "./rt01-integrated-server";
import { seedFinalCommercial } from "./final-commercial";

export const previewOrigin = "http://127.0.0.1:5291";

export async function finalCommercialServer(galleryPlan: URL | null = new URL("../../../evidence/ph-gallery/association-manifest.json", import.meta.url)) {
  const directory = mkdtempSync(join(tmpdir(), "3l-final-sprint01-"));
  for (const key of Object.keys(process.env)) {
    if (!["PATH", "HOME", "TMPDIR"].includes(key)) delete process.env[key];
  }
  const salt = "sprint-01-disposable-fixture";
  Object.assign(process.env, {
    APP_ENV: "test", NODE_ENV: "production", PROVIDER_MODE: "offline",
    META_OUTBOUND_ENABLED: "false", STOREFRONT_DYNAMIC_CATALOG_ENABLED: "true",
    PRODUCT_HUB_ENABLED: "true", PRODUCT_HUB_PUBLISH_ENABLED: "true",
    PORT: "5291", HOST: "127.0.0.1", APP_ORIGIN: previewOrigin,
    DB_PATH: join(directory, "synthetic.sqlite"),
    PAYMENNT_WEBHOOK_SECRET_FILE: integratedWebhookFixture(directory),
    WEBHOOK_SECRET: randomUUID(),
    OPERATOR_USERS_JSON: JSON.stringify([{id: "fixture-admin", role: "admin", salt,
      hash: scryptSync("fictional-password", salt, 64).toString("hex")}]),
  });
  const { initial, payment, providerState } = integratedFixture();
  const runtime = await startServer({ initial, payment });
  seedFinalCommercial(runtime.store, galleryPlan ?? undefined);
  return { ...runtime, providerState };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await finalCommercialServer();
  console.log(`Synthetic Sprint 01 preview · ${previewOrigin}/menu`);
}
