import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { brotliCompressSync, constants } from "node:zlib";
// The Git-connected Railway build supplies its source commit at build time.
// A persistent BUILD_SOURCE_SHA service override can outlive that commit.
let revision = process.env.RAILWAY_GIT_COMMIT_SHA || process.env.BUILD_SOURCE_SHA;
if (!revision) {
  try {
    revision = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    revision = "unknown";
  }
}
if (revision !== "unknown" && !/^[a-f0-9]{40}$/.test(revision))
  throw new Error("Invalid build source revision");
await build({
  define: { "process.env.BUILD_SOURCE_SHA": JSON.stringify(revision) },
  entryPoints: ["server/main.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  target: "node22",
  outfile: "dist/node/server.mjs",
});
mkdirSync("dist/node", { recursive: true });
// Precompress only immutable Vite JS/CSS. Sidecars stay outside the public
// client root, and are rebuilt whenever the content-hashed filenames change.
const compressedDir = "dist/node/compressed";
rmSync(compressedDir, { recursive: true, force: true });
mkdirSync(compressedDir, { recursive: true });
for (const name of readdirSync("dist/client/assets").filter(name => /-[A-Za-z0-9_-]{8}\.(js|css)$/.test(name))) {
  const original = readFileSync(`dist/client/assets/${name}`);
  const compressed = brotliCompressSync(original, { params: { [constants.BROTLI_PARAM_QUALITY]: 10 } });
  if (compressed.length < original.length) writeFileSync(`${compressedDir}/${name}.br`, compressed);
}
copyFileSync("server/db/schema.sql", "dist/node/schema.sql");
// OFL fonts and wordmark for order documents, resolved next to the bundle.
cpSync("server/orders/print-assets", "dist/node/print-assets", {
  recursive: true,
});

await build({
  entryPoints: [
    "scripts/catalog-import.ts",
    "scripts/register-paymennt-webhook.ts",
    "scripts/send-test-email.ts",
    "scripts/update-pan-prices.ts",
    "scripts/activate-conchas.ts",
    "scripts/catalog-foundation.ts",
  ],
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  target: "node22",
  outdir: "dist/node",
});
