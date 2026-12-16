import { serveAnalytics } from "./analytics/api";
import { serveOrderDocuments } from "./orders/documents";
import { isProductPagePath, renderProductPage } from "./catalog/product-page";
import { storefrontLabels } from "../src/seo/pages";
import { isLocale, type Locale } from "../src/brand/locales/engine";
import { withoutBundledProductMedia } from "./catalog/product-media-html";
import { packPricingPolicy } from "./domain/pack-pricing";
import { packBuilderEnabled, publishedPackRules } from "./domain/packs";
import {
  deliveryStreet,
  deliveryBuilding,
} from "./domain/delivery-address-input";
import { catalogReadEnabled, serveCatalogRead } from "./catalog/read-api";
import { serveHubMedia, serveProductHub } from "./catalog/product-hub-api";
import { approvedOperationsNames } from "./catalog/product-hub";
import {
  publishedRevision,
  storefrontSkuPublished,
  serveStorefrontCatalog,
  storefrontCatalogMode,
} from "./catalog/storefront-api";
import { parseExternalAckSince } from "./domain/external-ack";
import { byteRange } from "./static-range";
import { acceptsEncoding, sendPublicJson } from "./public-response";
import { mcpRead } from "./domain/mcp";
import {
  availableSku,
  earliestFulfillmentDate,
} from "../shared/commerce-policy";
import {
  attachVerifiedAddresses,
  authoritativeAddress,
} from "./domain/website-address";
import { applyApprovedDeliveryRules } from "./domain/delivery-rules";
import {
  retryEmbeddedPayment,
  submitEmbeddedPayment,
  reconcileEmbeddedPayment,
} from "./domain/embedded-checkout";
import {
  addDays,
  configuredSlots,
  dubaiToday,
  MAX_BOOKING_DAYS,
  createWebCheckout,
  quoteWebCheckout,
  readWebCheckoutStatus,
  recoverWebCheckout,
} from "./domain/web-checkout";
import { agentConfig } from "./agents/config";
import { AgentOrchestrator } from "./agents/orchestrator";
import { OpenAIAgentProvider } from "./agents/provider";
import { CommerceAgentGateway } from "./domain/agent-gateway";
import { modes } from "./agents/model";
import {
  PaymenntNotificationVerifier,
  describeRejection,
  notificationSchema,
  paymentTopics,
} from "./adapters/paymennt-notification";
import { loadWebhookSecret } from "./adapters/paymennt-secrets";
import { assertCleanRuntime } from "./db/runtime-safety";
import { trace, safeLog } from "./observability";
import {
  integrationConfig,
  runtimeConfig,
  usersSchema,
  activationConfig,
} from "./config";
import { BackupManager } from "./db/backups";
import { Readiness } from "./readiness";
import { ProviderFailure } from "./adapters/failure";
import {
  DisabledWhatsAppProvider,
  UnconfiguredPaymentProvider,
} from "./adapters/blocked";
import { PaymenntProvider } from "./adapters/paymennt";
import { operationsResendFromEnv, resendFromEnv } from "./adapters/resend";
import {
  customerPaidEmailSince,
  dispatchCustomerNotifications,
  recoverInterruptedCustomerNotifications,
} from "./domain/customer-notifications";
import { customerEmailV2Since } from "./domain/customer-email-v2";
import { MetaWhatsAppProvider } from "./adapters/meta";
import { MapboxGeoProvider } from "./adapters/mapbox";
import { GeocodingAdapter } from "./adapters/geo";
import http from "node:http";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve, extname } from "node:path";
import { z, ZodError } from "zod";
import { Store, seed } from "./db/store";
import { quoteOrder, publicDeliveryAreas } from "./domain/zones";
import { commandSchema, inboundSchema } from "./domain/commands";
import { CommerceService } from "./domain/service";
import {
  DomainError,
  type Actor,
  numbers,
  locationSchema,
} from "./domain/model";
import { HmacVerifier } from "./adapters/providers";
import {
  createWhatsAppOperationsNotifier,
  dispatchOperationsNotifications,
  PAID_ALERT_BODY,
} from "./domain/notifications";
import { operationsWhatsAppConfig } from "./domain/operations-whatsapp-config";
import {
  REVALIDATED_CACHE_CONTROL,
  htmlAliasTarget,
  revalidatedAsset,
  robotsDirective,
  trailingSlashTarget,
  weakEtag,
} from "../shared/seo";
/** Public customer policy/contact routes; keep in sync with src/brand/business.ts. */
export const customerPages = [
  "/terms",
  "/privacy",
  "/refund-policy",
  "/delivery-policy",
  "/contact",
] as const;
/** Public pages prerendered to <page>.html with their own head and content. */
export const prerenderedPages = [
  ...customerPages,
  "/menu",
  "/bakery",
  "/journal",
  "/how-to-order",
] as const;
/** Vite content-hashed bundles: the name changes whenever the bytes do. */
export const immutableAsset = (path: string) =>
  /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(?:js|css)$/.test(path);
/**
 * Tells the storefront, before any script runs, that its catalog is the published
 * revision and the one shipped with the build must not be shown.
 */
function markDynamicCatalog(file: string) {
  const body = readFileSync(file);
  if (!file.endsWith(".html") || storefrontCatalogMode(process.env) !== "on")
    return body;
  return Buffer.from(
    withoutBundledProductMedia(body.toString("utf8")).replace(
      /<html\b/,
      '<html data-catalog="dynamic"',
    ),
  );
}
const customerCsp =
  "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; script-src 'self' https://pay.paymennt.com; frame-src https://pay.test.paymennt.com; frame-ancestors 'none'";
export async function startServer(
  overrides: {
    initial?: ReturnType<typeof seed>;
    agentProvider?: import("./agents/model").AgentModelProvider;
    whatsapp?: import("./adapters/providers").WhatsAppProvider;
    payment?: import("./adapters/providers").PaymentProvider;
    email?: import("./domain/customer-notifications").CustomerEmailProvider;
    geo?: import("./domain/zones").GeoService;
    operationalNumbers?: typeof numbers;
  } = {},
) {
  const isolatedTest = process.env.APP_ENV === "test";
  if (!isolatedTest && Object.keys(overrides).length)
    throw new Error("Runtime overrides require isolated test environment");
  z.enum(["registry", "disabled"]).parse(
    process.env.WEBSITE_ADDRESS_PROVIDER ?? "registry",
  );
  const deliveryAddressMode = z
    .enum(["legacy", "google"])
    .parse(process.env.DELIVERY_ADDRESS_MODE ?? "legacy");
  const runtime = runtimeConfig(process.env);
  const staging = runtime.staging;
  if (staging) process.umask(0o077);
  const integration = staging ? null : integrationConfig(process.env);
  const activation = activationConfig(process.env);
  const production = process.env.NODE_ENV === "production";
  const secret =
    process.env.WEBHOOK_SECRET ||
    (production ? "" : randomBytes(32).toString("hex"));
  const verifier = new HmacVerifier(secret);
  const dbPath =
    process.env.DB_PATH || `data/${runtime.environment}/commerce.sqlite`;
  if (
    staging &&
    (resolve(dbPath).includes("/dist/") || resolve(dbPath).endsWith("/dist"))
  )
    throw new Error("Staging database must be outside static dist");
  const stagingAliases =
    activation.meta?.numbers ??
    numbers.map((n) => ({ ...n, phone: "NOT CONFIGURED" }));
  const store = new Store(
    dbPath,
    isolatedTest
      ? "test"
      : runtime.environment === "production"
        ? "release-production"
        : staging
          ? "release-staging"
          : "release",
    overrides.initial ?? seed(),
  );
  if (!isolatedTest) assertCleanRuntime(store.read());
  const backups = staging
    ? new BackupManager(
        store,
        dbPath,
        staging.BACKUP_DIR,
        staging.BACKUP_RETENTION_COUNT,
        staging.BACKUP_INTERVAL_MINUTES,
      )
    : undefined;
  if (backups) await backups.run();
  // TEST-only activation. Production keeps its database unchanged until approved.
  if (
    staging &&
    (runtime.environment === "staging" || process.env.PROVIDER_MODE === "live")
  )
    await applyApprovedDeliveryRules(store, staging.BACKUP_DIR);
  const meta =
    overrides.whatsapp instanceof MetaWhatsAppProvider
      ? overrides.whatsapp
      : activation.meta
        ? new MetaWhatsAppProvider(activation.meta)
        : null;
  const webhookSecret = loadWebhookSecret(
    process.env.PAYMENNT_WEBHOOK_SECRET_FILE,
  );
  if (
    activation.paymennt?.environment === "live" &&
    (!webhookSecret ||
      webhookSecret.address !== "https://www.3ldubai.ae/api/webhooks/payment")
  )
    throw new Error("LIVE webhook configuration invalid");
  const paymentVerifier = new PaymenntNotificationVerifier(
    webhookSecret?.hmacKey,
  );
  const paymennt = activation.paymennt
    ? new PaymenntProvider(activation.paymennt, fetch, paymentVerifier)
    : undefined;
  const geoProvider = activation.geoToken
    ? new MapboxGeoProvider(activation.geoToken)
    : undefined;
  const service = new CommerceService(
    store,
    overrides.whatsapp ??
      (meta && process.env.META_OUTBOUND_ENABLED === "true"
        ? meta
        : new DisabledWhatsAppProvider()),
    overrides.payment ?? paymennt ?? new UnconfiguredPaymentProvider(),
    overrides.geo ??
      (geoProvider
        ? new GeocodingAdapter(geoProvider)
        : { resolve: () => null }),
    10000,
    overrides.operationalNumbers ?? stagingAliases,
  );
  service.deliveryAddressMode = deliveryAddressMode;
  // Explicit, deployment-scoped cutoff: no external payment is acknowledged
  // when this setting is absent. Never infer a cutoff from process start time.
  service.externalCheckoutAcknowledgementSince = parseExternalAckSince(
    process.env.PAYMENNT_EXTERNAL_ACK_SINCE,
  );
  // Private configuration; the number never lives in source.
  service.operationsManagerPhone = process.env.WHATSAPP_MANAGER_PHONE;
  // Isolated tests may inject a fake; they never construct the real provider.
  const emailProvider =
    overrides.email ?? (isolatedTest ? null : resendFromEnv(process.env));
  service.customerPaidEmailSince = customerPaidEmailSince(process.env);
  service.customerEmailV2Since = customerEmailV2Since(process.env);
  recoverInterruptedCustomerNotifications(store);
  const operationsEmail = isolatedTest
    ? null
    : operationsResendFromEnv(process.env);
  service.operationsEmailRecipients = operationsEmail?.recipients ?? [];
  service.operationsEmailCompactRecipients =
    operationsEmail?.compactRecipients ?? [];
  recoverInterruptedCustomerNotifications(
    store,
    "operationsEmailNotifications",
  );
  if (!overrides.geo)
    service.geo = attachVerifiedAddresses(
      service.geo,
      process.env.WEBSITE_ADDRESS_PROVIDER === "disabled"
        ? undefined
        : process.env.DELIVERY_VERIFIED_ADDRESSES_FILE,
      process.env.DELIVERY_COVERAGE_FILE,
      true,
    );
  const users = usersSchema.parse(
    JSON.parse(process.env.OPERATOR_USERS_JSON ?? "[]"),
  );
  service.agentIds = users.map((u) => u.id);
  if ((production || integration || staging) && !users.length)
    throw new Error("Operations require OPERATOR_USERS_JSON");
  const aiConfig = agentConfig(process.env);
  if (overrides.agentProvider) {
    aiConfig.configured = true;
    aiConfig.enabled = true;
    aiConfig.model = overrides.agentProvider.model;
    aiConfig.provider = overrides.agentProvider.name;
  }
  const aiGateway = new CommerceAgentGateway(service, aiConfig);
  const ai = new AgentOrchestrator(
    aiGateway,
    aiConfig,
    overrides.agentProvider ??
      (aiConfig.configured
        ? new OpenAIAgentProvider(process.env.AI_API_KEY!, aiConfig.model)
        : undefined),
  );
  const readiness = new Readiness(
    runtime,
    integration,
    store,
    !!users.length && !!(production || integration || staging),
    backups,
    paymennt,
    geoProvider,
    {
      activation,
      webhookConfigured: !!webhookSecret,
      outboundEnabled: process.env.META_OUTBOUND_ENABLED === "true",
      ai: () => ({ config: aiConfig, summary: aiGateway.summary() }),
    },
  );
  const sessions = new Map<string, { actor: Actor; expires: number }>();
  const limiter = new Map<string, { count: number; until: number }>();
  const origin = process.env.APP_ORIGIN ?? "http://127.0.0.1:5173";
  service.operationsOrigin = origin;
  // "https://www.example.ae" → "example.ae"; null when the origin has no www.
  const canonicalHost = new URL(origin).host;
  const canonicalApex = canonicalHost.startsWith("www.")
    ? canonicalHost.slice(4)
    : null;
  // Paid-order alerts for the team. Built now, delivered only when outbound is
  // independently enabled, Meta can send, and a reviewed approved template is configured.
  const operationsConfig = operationsWhatsAppConfig(
    process.env,
    meta?.numbers ?? [],
    !!(meta?.outboundReady && meta.inboundReady),
  );
  const operationsOutboundEnabled =
    operationsConfig.enabled && operationsConfig.configured;
  const operationsActivationSince = operationsConfig.activationSince;
  const operationsSender = operationsConfig.sender;
  const operationsTemplate = operationsConfig.template;
  const operationsNotifier =
    operationsOutboundEnabled && meta && operationsSender && operationsTemplate
      ? createWhatsAppOperationsNotifier(
          meta,
          { id: operationsSender.id, phone: operationsSender.phone },
          operationsTemplate,
          () =>
            meta.validateOperationsConfiguration(
              operationsSender.id,
              operationsTemplate,
              PAID_ALERT_BODY,
              operationsTemplate.category,
            ),
        )
      : null;
  function actor(req: http.IncomingMessage): Actor {
    if (!production && !integration && !staging)
      return { id: "liza", role: "admin" };
    const cookie = req.headers.cookie
      ?.split(";")
      .map((x) => x.trim())
      .find((x) => x.startsWith("tl_session="))
      ?.slice(11);
    const session = cookie ? sessions.get(cookie) : null;
    if (!session || session.expires < Date.now())
      throw new DomainError(401, "Inicia sesión para continuar");
    return session.actor;
  }
  async function rawBody(req: http.IncomingMessage, limit = 65536) {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += bytes.length;
      if (size > limit)
        throw new DomainError(413, "Solicitud demasiado grande");
      chunks.push(bytes);
    }
    return Buffer.concat(chunks);
  }
  function parse(raw: string | Buffer): unknown {
    try {
      return JSON.parse(raw.toString());
    } catch {
      throw new DomainError(400, "JSON inválido");
    }
  }
  function json(res: http.ServerResponse, status: number, value: unknown) {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      // API answers are data for the site's own pages, never search results.
      "X-Robots-Tag": "noindex",
    });
    res.end(JSON.stringify(value));
  }
  const server = http.createServer(async (req, res) => {
    let publicDocumentLocale: Locale | undefined;
    const correlationId = randomBytes(12).toString("hex");
    trace.enterWith(correlationId);
    res.setHeader("X-Request-Id", correlationId);
    res.on("finish", () =>
      trace.run(correlationId, () =>
        safeLog("http.complete", { status: res.statusCode }),
      ),
    );
    try {
      // Bare domain → canonical www host, keeping path and query. Read-only
      // requests only: a redirected POST would lose or replay its body.
      const host = String(req.headers.host ?? "").toLowerCase();
      if (
        canonicalApex &&
        host === canonicalApex &&
        (req.method === "GET" || req.method === "HEAD")
      ) {
        res.writeHead(301, {
          Location: origin + (req.url?.startsWith("/") ? req.url : "/"),
          "Cache-Control": "public, max-age=3600",
        });
        return res.end();
      }
      const url = new URL(req.url ?? "/", origin),
        path = url.pathname;
      const language = url.searchParams.get("lang");
      const locale = isLocale(language) ? language : "en";
      if ((req.method === "GET" || req.method === "HEAD") &&
          !/^\/(?:api|operations|brand|fonts|payments)(?:\/|$)/.test(path) &&
          /^\/(?:[\w-]+(?:\/[\w-]+)*\/?)?$/.test(path)) publicDocumentLocale = locale;
      if (path.startsWith("/api/")) {
        // API answers are data for the site's own pages, never search results.
        res.setHeader("X-Robots-Tag", "noindex");
        const rateKey =
            (req.socket.remoteAddress ?? "local") +
            (path === "/api/login" ? ":login" : ""),
          rate = limiter.get(rateKey);
        if (!rate || rate.until < Date.now())
          limiter.set(rateKey, { count: 1, until: Date.now() + 60000 });
        else if (++rate.count > (path === "/api/login" ? 10 : 300))
          throw new DomainError(
            429,
            "Demasiadas solicitudes; espera un minuto",
          );
        if (
          serveCatalogRead(
            req,
            res,
            url,
            () => store.read(),
            catalogReadEnabled(process.env),
          )
        )
          return;
        const storefrontMode = storefrontCatalogMode(process.env);
        if (
          serveStorefrontCatalog(
            req,
            res,
            path,
            () => store.read(),
            storefrontMode,
          )
        )
          return;
        if (path.startsWith("/api/checkout")) {
          // Dynamic adoption without a valid published revision sells nothing.
          const published = publishedRevision(store.read(), storefrontMode);
          const enabled =
            published.sellable &&
            ((runtime.environment === "staging" &&
              process.env.PROVIDER_MODE === "test" &&
              !!paymennt) ||
              (runtime.environment === "production" &&
                process.env.PROVIDER_MODE === "live" &&
                paymennt?.environment === "live") ||
              (isolatedTest &&
                overrides.payment instanceof PaymenntProvider)) &&
            !!webhookSecret;
          if (req.method === "GET" && path === "/api/checkout/config") {
            const s = store.read();
            const product = s.catalog?.find(
              (p) =>
                p.id === "pan-de-muerto" &&
                p.active !== false &&
                p.availability !== "unavailable",
            );
            const products = (published.sellable ? (s.catalog ?? []) : [])
              .filter(
                (p) =>
                  p.active !== false &&
                  p.availability !== "unavailable" &&
                  availableSku(p.id) &&
                  storefrontSkuPublished(s, p.id),
              )
              .map((p) => ({
                id: p.id,
                name: p.name,
                priceFils: p.priceFils,
                description: p.description ?? null,
              }));
            const today = dubaiToday();
            res.setHeader("Cache-Control", "no-store");
            res.setHeader("X-Content-Type-Options", "nosniff");
            return sendPublicJson(req, res, {
              enabled: enabled && products.length > 0,
              catalogAvailable: products.length > 0,
              catalog: {
                dynamic: published.dynamic,
                revision: published.revision,
              },
              packPricing: packPricingPolicy(s.catalog ?? []),
              personalizedPacks: {
                enabled: packBuilderEnabled(),
                rules:
                  packBuilderEnabled() && published.sellable
                    ? publishedPackRules(s)
                    : [],
              },
              paymentFlow: "web",
              mode: enabled ? (paymennt?.environment ?? "test") : "offline",
              products,
              slots: configuredSlots(),
              serverNow: new Date().toISOString(),
              dates: {
                min: earliestFulfillmentDate(),
                max: addDays(today, MAX_BOOKING_DAYS),
              },
              deliveryAddressMode,
              addressVerificationRequired: deliveryAddressMode === "google",
              publicKey: null,
              frame: null,
              product: product
                ? {
                    id: product.id,
                    name: product.name,
                    priceFils: product.priceFils,
                  }
                : null,
              zones: publicDeliveryAreas(s.zones),
            });
          }
          if (!enabled && !path.startsWith("/api/checkout/address"))
            throw new DomainError(
              503,
              "Online payment is currently unavailable. Please try again later.",
            );
          if (req.method !== "POST")
            throw new DomainError(405, "Method not allowed");
          if (req.headers.origin !== origin)
            throw new DomainError(403, "Origin rejected");
          if (
            !(req.headers["content-type"] ?? "").startsWith("application/json")
          )
            throw new DomainError(415, "JSON required");
          const body = parse(await rawBody(req));
          if (
            paymennt?.environment === "live" &&
            [
              "/api/checkout/token",
              "/api/checkout/prepare",
              "/api/checkout/retry",
              "/api/checkout",
            ].includes(path)
          )
            throw new DomainError(
              403,
              "LIVE supports hosted web checkout only",
            );
          if (
            path === "/api/checkout/retry" ||
            path === "/api/checkout/token" ||
            path === "/api/checkout/prepare" ||
            path === "/api/checkout/reconcile"
          ) {
            if (
              path !== "/api/checkout/reconcile" &&
              !process.env.PAYMENNT_PUBLIC_KEY
            )
              throw new DomainError(503, "Embedded payment unavailable");
            if (path === "/api/checkout/retry") {
              const { key } = z.object({ key: z.uuid() }).strict().parse(body);
              return json(res, 200, await retryEmbeddedPayment(service, key));
            }
            if (path === "/api/checkout/token")
              return json(
                res,
                200,
                await submitEmbeddedPayment(service, body, origin),
              );
            if (path === "/api/checkout/reconcile") {
              const { key } = z.object({ key: z.uuid() }).strict().parse(body);
              return json(
                res,
                200,
                await reconcileEmbeddedPayment(service, key),
              );
            }
            const key = z.uuid().parse(req.headers["idempotency-key"]);
            return json(
              res,
              200,
              await createWebCheckout(service, body, key, true),
            );
          }
          if (path === "/api/checkout/address/suggestions") {
            const { query } = z
              .object({ query: z.string().trim().min(3).max(200) })
              .strict()
              .parse(body);
            return json(res, 200, {
              suggestions:
                (await service.geo.addressProvider?.suggest(query)) ?? [],
            });
          }
          if (path === "/api/checkout/address/select") {
            const { id } = z
              .object({ id: z.string().regex(/^[a-f0-9]{64}$/) })
              .strict()
              .parse(body);
            const entry = service.geo.addressProvider?.retrieve(id);
            if (!entry)
              throw new DomainError(
                422,
                "Select a verified address suggestion.",
              );
            const resolved = service.geo.resolveAddress?.(
              entry.address,
              entry.building,
              service.store.read().zones,
              id,
            );
            return json(res, 200, {
              address: entry.address,
              building: entry.building,
              addressRef: id,
              status: resolved ? "VERIFIED" : "COMMUNITY_UNRESOLVED",
              ...(resolved
                ? {
                    zoneId: resolved.zoneId,
                    ...(() => {
                      const zone = service.store
                        .read()
                        .zones.find((z) => z.id === resolved.zoneId)!;
                      return { name: zone.name, minOrderAed: zone.minOrderAed };
                    })(),
                  }
                : {}),
            });
          }
          if (path === "/api/checkout/address") {
            const input = z
              .object({
                zoneId: z.string().max(100),
                address: deliveryStreet,
                building: deliveryBuilding,
                addressRef: z
                  .string()
                  .regex(/^[a-f0-9]{64}$/)
                  .optional(),
              })
              .strict()
              .parse(body);
            const zone = authoritativeAddress(service, input);
            return json(res, 200, {
              zoneId: zone.id,
              name: zone.name,
              minOrderAed: zone.minOrderAed,
              corrected: zone.id !== input.zoneId,
            });
          }
          if (path === "/api/checkout/quote")
            return json(res, 200, quoteWebCheckout(service, body));
          if (path === "/api/checkout/resume")
            return json(res, 200, await recoverWebCheckout(service, body));
          if (path === "/api/checkout/status") {
            const { key } = z.object({ key: z.uuid() }).strict().parse(body);
            return json(res, 200, readWebCheckoutStatus(service, key));
          }
          if (path === "/api/checkout/web") {
            const key = z.uuid().parse(req.headers["idempotency-key"]);
            return json(
              res,
              200,
              await createWebCheckout(
                service,
                body,
                key,
                "web",
                origin,
                req.headers["x-checkout-quote-revision"] === undefined
                  ? undefined
                  : z
                      .string()
                      .regex(/^[a-f0-9]{64}$/)
                      .parse(req.headers["x-checkout-quote-revision"]),
              ),
            );
          }
          if (path === "/api/checkout") {
            const key = z.uuid().parse(req.headers["idempotency-key"]);
            return json(res, 200, await createWebCheckout(service, body, key));
          }
          throw new DomainError(404, "Not found");
        }
        if (req.method === "GET" && path === "/api/health")
          return json(res, 200, {
            ok: true,
            environment: runtime.environment,
            mode:
              runtime.environment === "production"
                ? process.env.PROVIDER_MODE
                : "integration",
            revision: process.env.BUILD_SOURCE_SHA ?? "unknown",
          });
        if (req.method === "GET" && path === "/api/ready") {
          const result = readiness.snapshot();
          return json(res, result.storage ? 200 : 503, {
            storage: result.storage,
            environment: runtime.environment,
          });
        }
        if (req.method === "GET" && path === "/api/webhooks/whatsapp" && meta) {
          const challenge = meta.challenge(url.searchParams);
          if (!challenge) throw new DomainError(403, "Verificación rechazada");
          res.writeHead(200, { "Content-Type": "text/plain" });
          return res.end(challenge);
        }
        if (req.method === "POST" && path.startsWith("/api/webhooks/")) {
          const raw = await rawBody(
            req,
            path === "/api/webhooks/whatsapp" ? 8 * 1024 * 1024 : 65536,
          );
          if (
            path === "/api/webhooks/payment" &&
            (!isolatedTest || service.payment.name === "paymennt")
          ) {
            if (!paymentVerifier.configured)
              throw new DomainError(503, "WEBHOOK NOT CONFIGURED");
            if (
              !paymentVerifier.verify(
                raw,
                String(req.headers["x-pointcheckout-hmac-sha256"] ?? ""),
              )
            )
              throw new DomainError(401, "Firma inválida");
            // The signature is valid from here on: the sender is Paymennt.
            // Say why a notification is refused, without logging any value.
            let event;
            try {
              z.enum(paymentTopics).parse(req.headers["x-pointcheckout-topic"]);
              event = notificationSchema.parse(parse(raw));
            } catch (error) {
              let body: unknown;
              try {
                body = JSON.parse(raw.toString());
              } catch {
                body = undefined;
              }
              safeLog(
                "webhook.rejected",
                describeRejection(req.headers["x-pointcheckout-topic"], body),
              );
              throw error;
            }
            return json(
              res,
              200,
              await service.acceptPaymentNotification(event),
            );
          }
          if (!isolatedTest && !meta && path === "/api/webhooks/whatsapp")
            throw new DomainError(503, "BLOCKED — EXTERNAL CREDENTIALS");
          if (meta && path === "/api/webhooks/whatsapp") {
            // Inbound authenticity needs the app secret. Without it the
            // payload cannot be proven to come from Meta, so it is refused
            // rather than processed unsigned.
            if (!meta.verifier)
              throw new DomainError(503, "WEBHOOK NOT CONFIGURED");
            if (
              !meta.verifier.verify(
                raw,
                String(req.headers["x-hub-signature-256"] ?? ""),
              )
            )
              throw new DomainError(401, "Firma inválida");
            let events;
            try {
              events = meta.normalize(parse(raw));
            } catch (error) {
              if (error instanceof ProviderFailure)
                throw new DomainError(400, "Evento WhatsApp rechazado");
              throw error;
            }
            return json(res, 200, service.acceptInboundBatch(events));
          }
          if (
            !(
              path === "/api/webhooks/payment"
                ? service.payment.verifier
                : verifier
            ).verify(raw, String(req.headers["x-hub-signature-256"] ?? ""))
          )
            throw new DomainError(401, "Firma inválida");
          if (path === "/api/webhooks/whatsapp") {
            const event = inboundSchema.parse(parse(raw));
            if (event.type === "message" && event.location)
              await service.geo.prepare?.(event.location);
            return json(res, 200, service.inbound(event));
          }
          if (path === "/api/webhooks/payment")
            return json(res, 200, service.paymentWebhook(parse(raw)));
          throw new DomainError(404, "Webhook no encontrado");
        }
        if (req.method !== "GET" && req.headers.origin !== origin)
          throw new DomainError(403, "Origen inválido");
        if (req.method === "POST" && path === "/api/login") {
          const body = z
            .object({ id: z.string(), password: z.string().max(200) })
            .parse(parse(await rawBody(req)));
          const user = users.find((u) => u.id === body.id);
          const calculated = scryptSync(
            body.password,
            user?.salt ?? "unknown-user-salt",
            64,
          );
          if (
            !user ||
            !timingSafeEqual(calculated, Buffer.from(user.hash, "hex"))
          )
            throw new DomainError(401, "Credenciales inválidas");
          const id = randomBytes(32).toString("hex");
          sessions.set(id, {
            actor: { id: user.id, role: user.role },
            expires: Date.now() + runtime.sessionTtlSeconds * 1000,
          });
          res.setHeader(
            "Set-Cookie",
            `tl_session=${id}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${runtime.sessionTtlSeconds}`,
          );
          return json(res, 200, { ok: true });
        }
        const current = actor(req);
        // Product Hub V2: its own module; roles are enforced inside it.
        if (
          serveAnalytics(
            req,
            res,
            path,
            () => store.read(),
            current,
            runtime.environment,
          )
        )
          return;
        if (
          await serveOrderDocuments(
            req,
            res,
            path,
            () => store.read(),
            current,
            async () => parse(await rawBody(req)),
          )
        )
          return;
        if (await serveProductHub(req, res, path, store, current)) return;
        if (path === "/api/mcp") {
          if (process.env.MCP_ENABLED !== "true")
            throw new DomainError(404, "Not found");
          if (req.headers.origin !== origin)
            throw new DomainError(403, "Origin rejected");
          if (req.method !== "POST")
            throw new DomainError(405, "Method not allowed");
          if (
            !(req.headers["content-type"] ?? "").startsWith("application/json")
          )
            throw new DomainError(415, "JSON required");
          return json(
            res,
            200,
            mcpRead(service, parse(await rawBody(req)), current),
          );
        }
        if (path === "/api/ai/knowledge" && req.method === "POST") {
          aiGateway.updateKnowledge(parse(await rawBody(req)), current);
          return json(res, 200, { ok: true });
        }
        if (path === "/api/ai/control" && req.method === "POST") {
          const body = z
            .object({
              id: z.string(),
              version: z.number().int(),
              action: z.enum(["takeover", "return", "pause", "resolve"]),
              mode: z.enum(modes).optional(),
            })
            .strict()
            .parse(parse(await rawBody(req)));
          aiGateway.control(
            body.id,
            current,
            body.version,
            body.action,
            body.mode,
          );
          return json(res, 200, { ok: true });
        }
        if (path === "/api/ai/generate" && req.method === "POST") {
          const body = z
            .object({ id: z.string(), version: z.number().int() })
            .strict()
            .parse(parse(await rawBody(req)));
          const context = aiGateway.snapshot(body.id);
          if (
            context.version !== body.version ||
            (context.owner && context.owner !== current.id)
          )
            throw new DomainError(
              409,
              "Toma la conversación y actualiza antes de generar",
            );
          if (!aiConfig.enabled || !aiConfig.configured)
            throw new DomainError(409, "AI NOT CONFIGURED");
          await ai.process(body.id, true);
          return json(res, 200, { ok: true });
        }
        if (path === "/api/ai/approve" && req.method === "POST") {
          const body = z
            .object({
              id: z.string(),
              runId: z.string(),
              version: z.number().int(),
              action: z.enum(["send", "reject", "action"]),
              text: z.string().max(4000).optional(),
            })
            .strict()
            .parse(parse(await rawBody(req)));
          aiGateway.approve(
            body.id,
            body.runId,
            current,
            body.version,
            body.action,
            body.text,
          );
          return json(res, 200, { ok: true });
        }
        if (path === "/api/admin/diagnostics") {
          if (current.role !== "admin" || !staging)
            throw new DomainError(
              403,
              "Solo administradores pueden ejecutar diagnósticos",
            );
          if (req.method === "GET") return json(res, 200, readiness.snapshot());
          if (req.method === "POST") {
            const body = z
              .object({
                provider: z.enum(["paymennt", "geo", "meta"]),
                location: locationSchema.optional(),
              })
              .strict()
              .parse(parse(await rawBody(req)));
            try {
              return json(
                res,
                200,
                await readiness.probe(body.provider, body.location),
              );
            } catch {
              throw new DomainError(
                409,
                "Diagnóstico no disponible o en curso; espera e intenta de nuevo",
              );
            }
          }
        }
        if (req.method === "POST" && path === "/api/logout") {
          for (const [key, session] of sessions)
            if (session.actor.id === current.id) sessions.delete(key);
          res.setHeader(
            "Set-Cookie",
            "tl_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0",
          );
          return json(res, 200, { ok: true });
        }
        if (req.method === "POST" && path === "/api/payments/reconcile") {
          const body = z
            .object({ paymentId: z.string().min(1) })
            .parse(parse(await rawBody(req)));
          return json(
            res,
            200,
            await service.reconcile(body.paymentId, current),
          );
        }
        if (req.method === "GET" && path === "/api/workspace") {
          const s = store.read();
          for (const o of s.orders)
            if (
              o.location &&
              ["Building", "Awaiting Location", "Minimum Check"].includes(
                o.state,
              )
            )
              try {
                await service.geo.prepare?.(o.location);
              } catch {
                /* Keep unresolved GPS reviewable during provider outage. */
              }
          for (const o of s.orders)
            if (
              ["Building", "Awaiting Location", "Minimum Check"].includes(
                o.state,
              )
            )
              o.quote = quoteOrder(
                s.zones,
                o.lines,
                o.address,
                o.location,
                service.geo,
                o.manualZoneId,
                s.catalog ?? [],
              );
          return json(res, 200, {
            environment: runtime.environment,
            mode: "integration",
            actor: current,
            agents: users.map((u) => ({ id: u.id, name: u.id })),
            numbers: service.operationalNumbers,
            catalog: (s.catalog ?? []).filter(
              (p) =>
                p.active !== false &&
                p.availability !== "unavailable" &&
                availableSku(p.id),
            ),
            // English names approved in Product Hub, for staff screens and tickets.
            productNames: approvedOperationsNames(s),
            zones: s.zones,
            conversations: s.conversations,
            orders: s.orders,
            payments: s.payments,
            operationsNotifications: s.operationsNotifications ?? [],
            customerNotifications: s.customerNotifications ?? [],
            customerEmailProvider: emailProvider?.name ?? null,
            operationsEmailProvider: operationsEmail?.provider.name ?? null,
            operationsEmailNotifications: (
              s.operationsEmailNotifications ?? []
            ).map((n) => ({
              id: n.id,
              orderId: n.orderId,
              status: n.status,
              attemptCount: n.attemptCount,
              createdAt: n.createdAt,
              sentAt: n.sentAt,
              lastError: n.lastError,
            })),
            operationsOutboundEnabled,
            readiness:
              staging && current.role === "admin"
                ? readiness.snapshot()
                : undefined,
            uatScenarios: s.uatScenarios ?? [],
            integrationHealth: {
              inboundFailed: (s.inboundDeliveries ?? []).filter(
                (d) => d.status === "failed",
              ).length,
            },
            ai: {
              configured: aiConfig.configured,
              enabled: aiConfig.enabled,
              defaultMode: aiConfig.defaultMode,
              autonomousAllowed: aiConfig.autonomousAllowed,
              ...aiGateway.summary(),
              knowledge:
                current.role === "admin" ? (s.ai?.knowledge ?? []) : undefined,
              enquiries: s.ai?.enquiries ?? [],
            },
            jobs: s.jobs.filter((j) => j.status !== "done"),
          });
        }
        if (req.method === "POST" && path === "/api/commands") {
          const command = commandSchema.parse(parse(await rawBody(req)));
          const location =
            command.type === "location"
              ? command.location
              : "id" in command
                ? store.read().orders.find((o) => o.id === command.id)?.location
                : undefined;
          if (location) {
            try {
              await service.geo.prepare?.(location);
            } catch {
              /* Persist location; payment remains blocked until resolution. */
            }
          }
          const result = service.command(
            command,
            String(req.headers["idempotency-key"] ?? ""),
            current,
          );
          return json(res, 200, result);
        }
        throw new DomainError(404, "Ruta no encontrada");
      }
      if (
        [
          "/demo",
          "/mvp",
          "/legacy-inbox",
          "/inbox",
          "/admin",
          "/operations",
        ].includes(path)
      ) {
        res.writeHead(308, { Location: "/operations/inbox" });
        return res.end();
      }
      if (req.method !== "GET" && req.method !== "HEAD")
        throw new DomainError(405, "Método no permitido");
      // One URL per page: `/menu/` and `/menu` must not both answer.
      const withoutSlash = trailingSlashTarget(path, url.search);
      if (withoutSlash) {
        res.writeHead(301, {
          Location: withoutSlash,
          "Cache-Control": "public, max-age=3600",
        });
        return res.end();
      }
      // `/terms.html` and `/index.html` are the same documents as `/terms` and `/`.
      const alias = htmlAliasTarget(path, url.search, prerenderedPages);
      if (alias) {
        res.writeHead(301, {
          Location: alias,
          "Cache-Control": "public, max-age=3600",
        });
        return res.end();
      }
      // Staff, cart and payment pages, and any non-public deployment, stay
      // out of search indexes.
      const robots = robotsDirective(path, runtime.environment);
      if (robots) res.setHeader("X-Robots-Tag", robots);
      // The Founder-approved V3.2 integration preview exists ONLY in isolated tests.
      // It must never create a new public route in staging or Production.
      if (isolatedTest && path.startsWith("/visual-v32"))
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
      // Uploaded catalog images live in SQLite, not in the static bundle.
      if (
        serveHubMedia(req, res, path, store, () => {
          try {
            return actor(req);
          } catch {
            return null;
          }
        })
      )
        return;
      const root = resolve("dist/client"),
        candidate = resolve(root, "." + decodeURIComponent(path));
      if (candidate !== root && !candidate.startsWith(root + "/"))
        throw new DomainError(404, "No encontrado");
      const assetPath = candidate.slice(root.length);
      if (
        ["/app-shell.html", "/product-shell.html", "/cart-shell.html", "/checkout-shell.html", "/checkout-return-shell.html", "/operations-shell.html"].includes(assetPath) ||
        /^\/\.localized(?:\/|$)/.test(assetPath)
      )
        throw new DomainError(404, "Ruta no encontrada");
      const linkedProduct = path === "/menu" && url.searchParams.get("product");
      if (path === "/menu/rosca-de-reyes" || linkedProduct === "rosca-de-reyes") {
        url.searchParams.delete("product");
        url.searchParams.delete("q");
        url.searchParams.delete("subcategory");
        url.searchParams.set("category", "rosca-de-reyes");
        res.writeHead(301, { Location: `/bakery${url.search}` });
        return res.end();
      }
      if (linkedProduct && isProductPagePath(`/menu/${linkedProduct}`)) {
        url.searchParams.delete("product");
        res.writeHead(301, { Location: `/menu/${linkedProduct}${url.search}` });
        return res.end();
      }
      // Public pages use the same V3.2 layout before and after scripts load.
      const productPage = isProductPagePath(path);
      const transactionShell = path === "/cart" ? "cart-shell" :
        path === "/checkout" ? "checkout-shell" :
        path === "/checkout/return" ? "checkout-return-shell" : null;
      if (path === "/" || prerenderedPages.some((page) => page === path) || productPage || transactionShell) {
        const page = transactionShell ?? (productPage ? "product-shell" : path === "/" ? "index" : path.slice(1));
        const localeDirectory = locale === "en" ? "." : `.localized/${locale}`;
        const file = resolve(root, localeDirectory, page + ".html");
        if (!existsSync(file))
          throw new DomainError(404, "Ejecuta el build para servir la aplicación");
        const shell = markDynamicCatalog(file);
        // The two public reads gate the catalog. Start them while the browser loads
        // the application bundle; the native fetch preload is confined to this document.
        const html = path === "/bakery" && storefrontCatalogMode(process.env) === "on"
          ? Buffer.from(shell.toString("utf8").replace(/<script type="module"/,
              '<link rel="preload" as="fetch" crossorigin="anonymous" href="/api/storefront/catalog"><link rel="preload" as="fetch" crossorigin="anonymous" href="/api/checkout/config"><script type="module"'))
          : shell;
        const body = productPage
          ? renderProductPage(html.toString("utf8"), path, store.read(), storefrontCatalogMode(process.env), locale)
          : html;
        res.writeHead(200, {
          "Content-Type": "text/html",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "same-origin",
          "Content-Security-Policy": customerCsp,
          ...(transactionShell ? { "Cache-Control": "no-store" } : productPage ? { "Cache-Control": "no-cache" } : {}),
        });
        return res.end(req.method === "HEAD" ? undefined : body);
      }
      if (
        !existsSync(candidate) &&
        ![
          "/",
          "/menu",
          "/bakery",
          "/contact",
          "/journal",
          "/how-to-order",
          "/cart",
          "/checkout",
          "/checkout/return",
          ...(isolatedTest ? [
             "/visual-v32", "/visual-v32/menu", "/visual-v32/bakery",
             "/visual-v32/journal", "/visual-v32/contact", "/visual-v32/cart", "/visual-v32/checkout",
             "/visual-v32/checkout/return", "/visual-v32/how-to-order",
             "/visual-v32/terms", "/visual-v32/privacy",
             "/visual-v32/refund-policy", "/visual-v32/delivery-policy",
           ] : []),
          "/operations/overview",
          "/operations/analytics",
          "/operations/products",
          "/operations/print",
          "/operations/settings",
          "/operations/inbox",
          "/operations/orders",
          "/operations/production",
          "/operations/delivery",
          "/operations/zones",
          ...(staging ? ["/operations/readiness"] : []),
        ].includes(path) &&
        // One order page per internal id. Only the app shell is served here:
        // order data still comes from the authenticated workspace API.
        !/^\/operations\/orders\/[A-Za-z0-9_-]{1,100}$/.test(path)
      )
        throw new DomainError(404, "Ruta no encontrada");
      const file =
        existsSync(candidate) && statSync(candidate).isFile()
          ? candidate
          : resolve(
              root,
              path.startsWith("/operations/") ? "operations-shell.html" : "app-shell.html",
            );
      if (!existsSync(file))
        throw new DomainError(
          404,
          "Ejecuta el build para servir la aplicación",
        );
      const mime: Record<string, string> = {
        ".html": "text/html",
        ".js": "text/javascript",
        ".css": "text/css",
        ".png": "image/png",
        ".avif": "image/avif",
        ".webp": "image/webp",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".svg": "image/svg+xml",
        ".woff2": "font/woff2",
        ".mp4": "video/mp4",
        ".ico": "image/x-icon",
        ".txt": "text/plain; charset=utf-8",
        ".xml": "application/xml; charset=utf-8",
      };
      const body = markDynamicCatalog(file);
      const headers = {
        "Content-Type": mime[extname(file)] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "same-origin",
        "Content-Security-Policy": customerCsp,
        "Accept-Ranges": "bytes",
        ...(file === candidate && immutableAsset(path)
          ? { "Cache-Control": "public, max-age=31536000, immutable" }
          : {}),
      };
      if (file === candidate && revalidatedAsset(path)) {
        const stat = statSync(file);
        const etag = weakEtag(stat.size, stat.mtimeMs);
        Object.assign(headers, {
          ETag: etag,
          "Last-Modified": stat.mtime.toUTCString(),
          "Cache-Control": REVALIDATED_CACHE_CONTROL,
        });
        const match = req.headers["if-none-match"];
        if (match && match.split(",").some((t) => t.trim() === etag)) {
          res.writeHead(304, headers);
          return res.end();
        }
      }
      // Only content-hashed JS/CSS has a build-time Brotli representation.
      // The CDN may otherwise gzip these files. Never compress or change ranges
      // for video, images, mutable media, or any non-immutable file.
      const variedAsset = file === candidate && immutableAsset(path);
      if (variedAsset) Object.assign(headers, { Vary: "Accept-Encoding" });
      const brotliFile = variedAsset ? resolve("dist/node/compressed", path.split("/").at(-1)! + ".br") : null;
      if (brotliFile && !req.headers.range && acceptsEncoding(req.headers["accept-encoding"], "br") && existsSync(brotliFile)) {
        const compressed = readFileSync(brotliFile);
        res.writeHead(200, { ...headers, "Content-Encoding": "br", "Content-Length": compressed.length, "Accept-Ranges": "none" });
        return res.end(req.method === "HEAD" ? undefined : compressed);
      }
      const range = byteRange(
        typeof req.headers.range === "string" ? req.headers.range : undefined,
        body.length,
      );
      if (range.status === 416) {
        res.writeHead(416, {
          ...headers,
          "Content-Range": `bytes */${body.length}`,
        });
        res.end();
      } else if (range.status === 206) {
        res.writeHead(206, {
          ...headers,
          "Content-Range": `bytes ${range.start}-${range.end}/${body.length}`,
          "Content-Length": range.end - range.start + 1,
        });
        res.end(
          req.method === "HEAD"
            ? undefined
            : body.subarray(range.start, range.end + 1),
        );
      } else {
        res.writeHead(200, { ...headers, "Content-Length": body.length });
        res.end(req.method === "HEAD" ? undefined : body);
      }
    } catch (error) {
      const status =
        error instanceof DomainError
          ? error.status
          : error instanceof ZodError
            ? 400
            : 500;
      const message =
        status === 404 && publicDocumentLocale && error instanceof DomainError &&
        (error.message === "Ruta no encontrada" || error.message === "Product not found")
          ? storefrontLabels[publicDocumentLocale].notFound
          : error instanceof DomainError
          ? error.message
          : error instanceof ZodError
            ? "Datos inválidos; revisa los campos"
            : "No se pudo completar la acción. Intenta nuevamente.";
      json(res, status, {
        ok: false,
        code:
          error instanceof DomainError && error.publicCode
            ? error.publicCode
            : error instanceof ZodError
              ? "INVALID_REQUEST"
              : "INTERNAL_ERROR",
        message,
        // Compatibility for existing operations clients; contains the same safe text.
        error: message,
      });
    }
  });
  const backupTimer = backups
    ? setInterval(() => {
        void backups.run().catch(() => safeLog("worker.failed"));
      }, backups.intervalMinutes * 60000)
    : undefined;
  let agentWorking = false;
  const agentTimer = setInterval(() => {
    if (agentWorking || !aiConfig.enabled || !aiConfig.configured) return;
    agentWorking = true;
    void ai
      .tick()
      .catch(() => {})
      .finally(() => {
        agentWorking = false;
      });
  }, 1000);
  let working = false;
  const timer = setInterval(() => {
    if (working) return;
    working = true;
    void service
      .drain()
      .then(() =>
        dispatchOperationsNotifications(store, {
          outboundEnabled: operationsOutboundEnabled,
          notifier: operationsNotifier,
          activationSince: operationsActivationSince,
          sourcePhone: operationsSender?.phone,
          recipientPhones: service.operationsManagerPhone
            ? [service.operationsManagerPhone]
            : [],
        }),
      )
      .then(() =>
        dispatchCustomerNotifications(
          store,
          emailProvider,
          "customerNotifications",
          service.customerPaidEmailSince,
          service.customerEmailV2Since,
        ),
      )
      .then(() =>
        dispatchCustomerNotifications(
          store,
          operationsEmail?.provider ?? null,
          "operationsEmailNotifications",
        ),
      )
      .catch(() => {
        safeLog("worker.failed");
      })
      .finally(() => {
        working = false;
      });
    for (const [k, v] of limiter) if (v.until < Date.now()) limiter.delete(k);
    for (const [k, v] of sessions)
      if (v.expires < Date.now()) sessions.delete(k);
  }, 300);
  server.listen(
    Number(process.env.PORT ?? process.env.API_PORT ?? 3001),
    process.env.HOST ?? "127.0.0.1",
    () =>
      console.log(
        `Commerce listening on ${process.env.PORT ?? process.env.API_PORT ?? 3001}`,
      ),
  );
  function close() {
    clearInterval(timer);
    clearInterval(agentTimer);
    if (backupTimer) clearInterval(backupTimer);
    server.close(() => {
      const finish = setInterval(() => {
        if (working || agentWorking) return;
        clearInterval(finish);
        void (backups?.run() ?? Promise.resolve())
          .catch(() => {})
          .finally(() => {
            store.close();
            process.exit(0);
          });
      }, 25);
    });
  }
  process.on("SIGTERM", close);
  process.on("SIGINT", close);

  return { server, service, store };
}
