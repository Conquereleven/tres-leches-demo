import { selectionAllergens } from "../../shared/rosca-allergens";
import { AllergenDisclosure } from "./AllergenDisclosure";
import { withdrawnConchaSku } from "../../shared/storefront-visibility";
import {
  savedCheckout,
  rememberCheckout,
  savedDraft,
  rememberDraft,
  clearCheckoutDraft,
} from "./checkout-storage";
import { useLiveCatalog } from "./live-catalog";
const formatAed = (n: number) => (Number.isFinite(n) ? formatPrice(n) : "—");
import { PackBuilder, CompositionDetails, packComplete } from "./PackBuilder";
import {
  lineKey,
  packSpec,
  type Composition,
  type PackSnapshot,
} from "../../shared/pack-composition";
import { ComplementarySuggestions } from "./CatalogDiscovery";
import { packCopy, packCopyNumber } from "../../shared/pack-copy";
import {
  TRICOLOR_COLORS,
  isTricolorColor,
  tricolorSpec,
  tricolorCopy,
  type TricolorColor,
} from "../../shared/tricolor";
import { storefrontI18n } from "./locales/engine";
import { useLanguage as useCustomerLanguage } from "./localization";
import { QuantityInput } from "./QuantityInput";
import { normalizeWhatsAppNumber } from "../../shared/contact";
import {
  ResponsiveMedia,
  selectedProductMedia,
  publishedMediaAuthority,
} from "./media";
import { AddressAutocomplete } from "./AddressAutocomplete";
import { CustomerCopy } from "./localization";
import { useCheckoutNow } from "./cart";
import {
  validWindow,
  leadHours,
  earliestFulfillmentDate,
  nextDayClosed,
} from "../../shared/commerce-policy";
import { FloatingShopping } from "./SiteChrome";
import "./storefront.css";
import { business } from "./business";
import { AreaField } from "./AreaField";
import { PICKUP_LOCATION } from "../../shared/pickup-location";
import { menuFamilyForSku, storefrontProductForSku } from "./menu";
/**
 * The 3L online store: cart → delivery → details → payment → confirmation.
 *
 * Prices shown here are for display only. The server re-prices the cart from
 * the approved catalog and delivery zone until checkout acceptance. The accepted
 * quote is frozen for payment creation. Card details are entered only on Paymennt.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  CaretDown,
  Check,
  CheckCircle,
  HourglassMedium,
  LockSimple,
  Minus,
  Plus,
  ShieldCheck,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import "./brand.css";
import "./checkout.css";
import {
  Button,
  Input,
  Select,
  Textarea,
  WhatsAppCTA,
} from "./primitives";
import { collections, formatAed as formatPrice } from "./content";
import { SiteFooter } from "./SiteChrome";
import {
  FULFILMENT_STEPS,
  PAID_STATES,
  firstName,
  fulfilmentStep,
  paymentStateOf,
  paymentStateOfError,
  stateCopy,
  type CustomerPaymentState,
} from "./checkout-states";
import {
  belowMinimumLines,
  cart,
  cartSubtotalFils,
  displayLinePrice,
  skuQuantityLimit,
  cartQuantityBounds,
  minQty,
  useCart,
  useCheckoutConfig,
  type CartLine,
  type CheckoutConfig,
} from "./cart";

// ── Shared ───────────────────────────────────────────────────────────────

type Quote = {
  quoteRevision?: string;
  eligible: boolean;
  minimumMet: boolean;
  reason: string;
  subtotalFils: number;
  feeFils: number | null;
  totalFils: number | null;
  minOrderAed: number | null;
  zoneName: string | null;
};
type Summary = {
  items: {
    productId: string;
    color?: TricolorColor;
    composition?: Composition;
    rosca?: CartLine["rosca"];
    packSnapshot?: PackSnapshot;
    name: string;
    quantity: number;
    lineFils: number;
  }[];
  subtotalFils: number;
  feeFils: number;
  fulfillmentMethod?: "delivery" | "pickup";
  pickup?: { pickupDate: string; preferredTime: string };
  delivery?: Delivery & { zoneName?: string };
  customerName?: string;
  customerFirstName?: string;
};
type Status = {
  fulfillmentPending?: boolean;
  fulfillmentProposal?: { date: string; slot: string };
  orderId: string;
  /** "#001" once paid; null before payment and for orders paid before numbering. */
  orderNumber?: string | null;
  status: string;
  paymentStatus: string;
  paymentFlow?: "web";
  amountFils: number;
  currency: string;
  url: string | null;
  actionRequired?: "review_payment" | "complete_payment" | null;
  /** Ended before Paymennt below the 6-piece minimum; correct the cart to retry. */
  rejection?: "minimum_quantity";
  summary?: Summary;
  /** TPL-2: this cart differs from an attempt that is still open or unverified. */
  conflict?: "previous_payment_open" | "previous_payment_unverified";
};
type Delivery = {
  addressRef?: string;
  zoneId: string;
  address: string;
  building: string;
  unit?: string;
  date: string;
  slot: string;
  notes?: string;
};
type Customer = {
  whatsappNumber?: string;
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  instructions?: string;
};
type Billing = {
  sameAsDelivery: boolean;
  name?: string;
  address1?: string;
  address2?: string;
  city?: string;
  zip?: string;
  country?: string;
};
const fullName = (c: Partial<Customer>) =>
  [c.firstName?.trim(), c.lastName?.trim()].filter(Boolean).join(" ");
/** What a customer quotes to us: the short number once paid, else the internal reference. */
const reference = (s: { orderId: string; orderNumber?: string | null }) =>
  s.orderNumber ?? s.orderId;
/** 3L delivers only within Dubai; a delivery address is in Dubai, UAE. */
const SERVICE_AREA = { city: "Dubai", country: "AE" };
/** ISO 3166-1 alpha-2 codes; names come from the browser, in English. */
const COUNTRY_CODES =
  "AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(
    " ",
  );
function countryName(code: string) {
  try {
    return (
      new Intl.DisplayNames([storefrontI18n.language], { type: "region" }).of(
        code,
      ) ?? code
    );
  } catch {
    return code;
  }
}
const COUNTRIES = COUNTRY_CODES.map((code) => ({
  code,
  name: countryName(code),
})).sort((a, b) =>
  a.code === "AE" ? -1 : b.code === "AE" ? 1 : a.name.localeCompare(b.name),
);
/** The billing address exactly as it will be sent, for the review screen. */
function billingLines(billing: Billing, delivery: Delivery, name: string) {
  return billing.sameAsDelivery
    ? [
        name,
        delivery.unit && `Unit ${delivery.unit}`,
        delivery.building,
        delivery.address,
        SERVICE_AREA.city,
        countryName(SERVICE_AREA.country),
      ]
    : [
        billing.name?.trim() || name,
        billing.address1,
        billing.address2,
        billing.city,
        billing.zip,
        countryName(billing.country ?? SERVICE_AREA.country),
      ];
}
// Country is never blank: it defaults to the UAE and is fixed for pickup.
const billingComplete = (b: Billing) =>
  b.sameAsDelivery || !!(b.address1?.trim() && b.city?.trim());

async function post<T>(
  path: string,
  body: unknown,
  key?: string,
  quoteRevision?: string,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { "Idempotency-Key": key } : {}),
        ...(quoteRevision
          ? { "X-Checkout-Quote-Revision": quoteRevision }
          : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw Object.assign(
      new Error(
        /\/checkout\/(web|resume|reconcile)$/.test(path)
          ? "The payment result could not be verified. Your order is held for review."
          : "Something went wrong. Please try again.",
      ),
      { status: 503 },
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(
      new Error(
        friendly(data.message ?? data.error) ??
          "Something went wrong. Please try again.",
      ),
      { status: res.status },
    );
  return data as T;
}
/** Server messages written for operators are replaced with customer copy. */
function friendly(message?: string) {
  if (!message) return undefined;
  if (
    /held for review|could not be verified|previous payment must be verified|recovery requires review/i.test(
      message,
    )
  )
    return "The payment result could not be verified. Your order is held for review.";
  if (/could not be processed/i.test(message))
    return "Payment could not be processed. Please check your details or try again.";

  if (/mínimo/i.test(message))
    return "Your order is below the minimum for this delivery area.";
  if (/pendiente de revisión|Regla pendiente/i.test(message))
    return "Online delivery isn't available for this area yet.";
  if (/catálogo|product unavailable/i.test(message))
    return "An item in your cart is no longer available.";
  if (message === "The order amount exceeds the supported online payment range.")
    return message;
  if (/[áéíóúñ¿]/i.test(message))
    return "Something went wrong. Please try again.";
  return "Something went wrong. Please try again.";
}
/** Mirrors the server's UAE mobile rule so mistakes are caught before submit. */
export function normalizeUaeMobile(raw: string) {
  const m = /^(?:\+971|00971|971|0)?(5\d{8})$/.exec(
    raw.replace(/[\s\-().]/g, ""),
  );
  return m ? `+971${m[1]}` : null;
}
const CUTOFF_SEEN = "3l-cutoff-notice";
function loadDraft(): {
  step?: number;
  fulfillmentMethod?: "delivery" | "pickup";
  delivery?: Partial<Delivery>;
  customer?: Partial<Customer>;
  billing?: Billing;
} {
  try {
    const draft = (savedDraft() ?? {}) as {
      step?: number;
      fulfillmentMethod?: "delivery" | "pickup";
      delivery?: Partial<Delivery>;
      customer?: Partial<Customer> & { name?: string };
      billing?: Billing;
    };
    // A draft saved before names were captured separately holds one "name".
    // Offer a best-effort split the customer can correct; nothing is lost.
    const legacy = draft.customer?.name;
    if (typeof legacy === "string" && !draft.customer?.firstName) {
      const [first, ...rest] = legacy.trim().split(/\s+/);
      draft.customer = {
        ...draft.customer,
        firstName: first ?? "",
        lastName: rest.join(" "),
      };
      delete draft.customer.name;
    }
    return draft;
  } catch {
    return {};
  }
}
function saveDraft(draft: {
  step?: number;
  fulfillmentMethod?: "delivery" | "pickup";
  delivery?: Partial<Delivery>;
  customer?: Partial<Customer>;
  billing?: Billing;
}) {
  try {
    rememberDraft(draft);
  } catch {
    /* Session storage unavailable: the form still works on this page. */
  }
}
const longDate = (iso?: string) =>
  iso
    ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(
        storefrontI18n.language === "en" ? "en-GB" : storefrontI18n.language,
        {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        },
      )
    : "";

/** Owner-approved photograph for a catalog product, when one exists. */
function productImage(productId: string) {
  const image = Object.values(collections)
    .flat()
    .find((p) => p.id === productId)?.image;
  const family = menuFamilyForSku(productId);
  return image?.src ? image : family?.image ? { src: family.image } : null;
}
function Thumb({ productId, name }: { productId: string; name: string }) {
  useLiveCatalog();
  const image = publishedMediaAuthority() ? null : productImage(productId);
  const family = menuFamilyForSku(productId);
  const option = family?.options.find((o) => o.id === productId);
  // The same square photographic thumbnail contract applies to every family.
  const thumbClass = "b-co-thumb";
  if (
    family &&
    option &&
    selectedProductMedia(
      storefrontProductForSku(productId)?.id,
      family.id,
      option.variant,
      option.size,
    )
  )
    return (
      <ResponsiveMedia
        productId={storefrontProductForSku(productId)?.id}
        family={family.id}
        variant={option.variant}
        size={option.size}
        alt=""
        fallback={
          family.id === "conchas-traditional" && option.variant !== "Chocolate"
            ? "/brand/icon.png"
            : image?.src
        }
        className={thumbClass}
        sizes="72px"
      />
    );
  if (publishedMediaAuthority())
    return (
      <span className={`${thumbClass} b-co-thumb-empty`} aria-hidden>
        <CustomerCopy>3L</CustomerCopy>
      </span>
    );
  if (tricolorSpec(productId))
    return (
      <img
        className={thumbClass}
        src="/brand/icon.png"
        alt=""
        style={{ objectFit: "contain" }}
      />
    );
  return image ? (
    <img
      className={thumbClass}
      src={image.src!}
      alt=""
      width={72}
      height={72}
      loading="lazy"
      decoding="async"
    />
  ) : (
    <span className={`${thumbClass} b-co-thumb-empty`} aria-hidden>
      {name.slice(0, 1)}
    </span>
  );
}

const STEPS = ["Cart", "Fulfillment", "Details", "Payment", "Confirmation"];
function Progress({ step }: { step: number }) {
  const { text: localize } = useCustomerLanguage();

  return (
    <nav className="b-co-progress" aria-label={localize("Checkout progress")}>
      <p className="b-co-progress-count" aria-hidden>
        <CustomerCopy>Step</CustomerCopy> {step + 1}{" "}
        <CustomerCopy>of</CustomerCopy> {STEPS.length} ·{" "}
        <strong>
          <CustomerCopy>{STEPS[step]!}</CustomerCopy>
        </strong>
      </p>
      <ol>
        {STEPS.map((label, i) => (
          <li
            key={label}
            className={i < step ? "done" : i === step ? "current" : undefined}
            aria-current={i === step ? "step" : undefined}
          >
            <span className="b-co-dot" aria-hidden>
              {i < step ? <Check weight="bold" /> : i + 1}
            </span>
            <span className="b-co-step-label">
              <CustomerCopy>{label}</CustomerCopy>
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
function CheckoutSecurity() {
  return (
    <div className="b-co-header b-co-security">
      <p className="b-co-secure">
        <LockSimple aria-hidden weight="bold" />{" "}
        <CustomerCopy>Secure checkout</CustomerCopy>
      </p>
    </div>
  );
}
function ShopShell({
  step,
  title,
  children,
  bare,
}: {
  step: number;
  title: string;
  children: ReactNode;
  /** Confirmation and status pages render their own heading. */
  bare?: boolean;
}) {
  const toContact = () => {
    location.href = "/contact";
  };
  return (
    <div className="brand-experience b-entered b-shop">
      <main id="main-content" className="b-shop-main">
        <CheckoutSecurity />
        <Progress step={step} />
        {!bare && (
          <h1>
            <CustomerCopy>{title}</CustomerCopy>
          </h1>
        )}
        {children}
      </main>
      <SiteFooter onContactUnavailable={toContact} />
      <FloatingShopping />
    </div>
  );
}
function Totals({
  subtotal,
  total,
}: {
  subtotal: number;
  fee: number | null;
  total: number | null;
  feePending?: boolean;
  fulfillmentMethod?: "delivery" | "pickup";
}) {
  return (
    <dl className="b-shop-totals">
      <div>
        <dt>
          <CustomerCopy>Subtotal</CustomerCopy>
        </dt>
        <dd>
          <CustomerCopy>{formatAed(subtotal)}</CustomerCopy>
        </dd>
      </div>
      {total != null && (
        <div className="b-shop-grand">
          <dt>
            <CustomerCopy>Total</CustomerCopy>
          </dt>
          <dd>
            <CustomerCopy>{formatAed(total)}</CustomerCopy>
          </dd>
        </div>
      )}
    </dl>
  );
}
function Card({
  title,
  headingRef,
  action,
  children,
  className = "",
}: {
  title: string;
  headingRef?: React.Ref<HTMLHeadingElement>;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`b-co-card ${className}`}>
      <header>
        <h2 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          <CustomerCopy>{title}</CustomerCopy>
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}
/**
 * Order summary. A sticky side column on desktop; on mobile a collapsed bar
 * showing the total that expands to the full breakdown.
 */
function OrderSummary({
  lines,
  config,
  subtotal,
  fee,
  total,
  feePending,
  fulfillmentMethod = "delivery",
  children,
}: {
  lines: CartLine[];
  config: CheckoutConfig;
  subtotal: number;
  fee: number | null;
  total: number | null;
  feePending?: boolean;
  children?: ReactNode;
  fulfillmentMethod?: "delivery" | "pickup";
}) {
  const { text: localize } = useCustomerLanguage();

  const [open, setOpen] = useState(false);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  return (
    <aside className="b-co-summary" aria-label={localize("Order summary")}>
      <button
        type="button"
        className="b-co-summary-toggle"
        aria-expanded={open}
        aria-controls="b-co-summary-body"
        onClick={() => setOpen((o) => !o)}
      >
        <span>
          <CustomerCopy>{open ? "Hide" : "Show"}</CustomerCopy>{" "}
          <CustomerCopy>order summary</CustomerCopy>{" "}
          <CaretDown aria-hidden weight="bold" />
        </span>
        <strong>
          <CustomerCopy>{formatAed(total ?? subtotal)}</CustomerCopy>
        </strong>
      </button>
      <div
        id="b-co-summary-body"
        className="b-co-summary-body"
        data-open={open}
      >
        <h2>
          <CustomerCopy>Your order</CustomerCopy>{" "}
          <span className="b-caption">
            <CustomerCopy>{`${count} items`}</CustomerCopy>
          </span>
        </h2>
        <ul className="b-co-summary-items">
          {lines.map((l) => {
            const p = config.products.find((p) => p.id === l.productId);
            if (!p) return null;
            return (
              <li key={lineKey(l)}>
                <span className="b-co-thumb-wrap">
                  <Thumb productId={p.id} name={p.name} />
                  <span className="b-co-thumb-qty" aria-hidden>
                    {l.quantity}
                  </span>
                </span>
                <span>
                  <strong>
                    <CustomerCopy>{p.name}</CustomerCopy>
                  </strong>
                  <CompositionDetails line={l} />
                  <span className="b-caption">
                    <CustomerCopy>
                      {formatAed(
                        displayLinePrice(l, p.priceFils, config.packPricing),
                      )}
                    </CustomerCopy>{" "}
                    × {l.quantity}
                  </span>
                </span>
                <span className="b-co-money">
                  <CustomerCopy>
                    {formatAed(
                      displayLinePrice(l, p.priceFils, config.packPricing) *
                        l.quantity,
                    )}
                  </CustomerCopy>
                </span>
              </li>
            );
          })}
        </ul>
        <Totals
          subtotal={subtotal}
          fee={fee}
          total={total}
          fulfillmentMethod={fulfillmentMethod}
          feePending={feePending}
        />
        {children}
      </div>
      {lines.map(l => {
        const p = config.products.find(item => item.id === l.productId);
        if (!p || !selectionAllergens(l.productId, l.rosca)) return null;
        return <div key={lineKey(l)} data-checkout-allergen-item>
          <strong><CustomerCopy>{p.name}</CustomerCopy></strong>
          <CompositionDetails line={l} />
          <AllergenDisclosure sku={l.productId} modifiers={l.rosca} />
        </div>;
      })}
    </aside>
  );
}
function Unavailable({ retry }: { retry?: () => void }) {
  return (
    <div className="b-shop-panel">
      <p>
        <CustomerCopy>
          Online ordering is not available right now. Our team is happy to take
          your order on WhatsApp.
        </CustomerCopy>
      </p>
      <WhatsAppCTA
        unavailable={() => (location.href = "/contact")}
        message="Hello 3L, I'd like to place an order."
      >
        <CustomerCopy>ASK ABOUT COVERAGE</CustomerCopy>
      </WhatsAppCTA>
      {retry && (
        <button className="b-link" onClick={retry}>
          <CustomerCopy>Try again</CustomerCopy>
        </button>
      )}
    </div>
  );
}
function EmptyCart() {
  return (
    <div className="b-shop-panel b-co-empty">
      <p>
        <CustomerCopy>Your cart is empty.</CustomerCopy>
      </p>
      <a className="b-button" href="/menu">
        <CustomerCopy>BROWSE THE COLLECTION</CustomerCopy>
      </a>
    </div>
  );
}

// ── Product card and header ──────────────────────────────────────────────

/**
 * Add-to-cart for a product card. Renders only when online ordering is live
 * for this product; otherwise the card keeps its existing WhatsApp ordering.
 */
export function AddToCart({
  productId,
  fallback,
}: {
  productId: string;
  fallback: ReactNode;
}) {
  const { text: localize, language } = useCustomerLanguage();

  const { config, loading } = useCheckoutConfig();
  const lines = useCart();
  const min = minQty(productId);
  const quantityLimit = skuQuantityLimit(productId);
  const maximum = quantityLimit ?? Number.MAX_SAFE_INTEGER;
  const [quantity, setQuantity] = useState(min);
  const [added, setAdded] = useState(false);
  const [composition, setComposition] = useState<Composition>([]);
  const [color, setColor] = useState<TricolorColor | "">("");
  const product = config?.products.find((p) => p.id === productId);
  if (loading) return <>{fallback}</>;
  if (!product) return <>{fallback}</>;
  const inCart = lines
    .filter((l) => l.productId === productId)
    .reduce((n, l) => n + l.quantity, 0);
  const custom = !!config?.personalizedPacks?.enabled && !!packSpec(productId);
  const tricolor = tricolorSpec(productId);
  return (
    <div className="b-add-to-cart">
      <AllergenDisclosure sku={productId} />
      {tricolor?.kind === "single" && (
        <label className="b-menu-selectors">
          {tricolorCopy[language].color}
          <select
            required
            value={color}
            onChange={(e) =>
              setColor(isTricolorColor(e.target.value) ? e.target.value : "")
            }
          >
            <option value="">{tricolorCopy[language].choose}</option>
            {TRICOLOR_COLORS.map((c) => (
              <option key={c} value={c}>
                {tricolorCopy[language][c]}
              </option>
            ))}
          </select>
        </label>
      )}
      {tricolor?.kind === "single" && !color && (
        <p>{tricolorCopy[language].piece}</p>
      )}
      {tricolor && (tricolor.kind === "fixed" || color) && (
        <CompositionDetails
          line={{ productId, quantity, ...(color ? { color } : {}) }}
        />
      )}
      {custom && (
        <PackBuilder
          productId={productId}
          config={config!}
          value={composition}
          onChange={setComposition}
        />
      )}
      {custom && (
        <p className="b-box-label">{packCopy(language).numberBoxes}</p>
      )}
      {min > 1 && (
        <p className="b-menu-advance" data-minimum-notice>
          <CustomerCopy>Minimum order: 6 pieces</CustomerCopy>
        </p>
      )}
      <div
        className="b-qty"
        role="group"
        aria-label={
          custom ? packCopy(language).numberBoxes : localize("Quantity")
        }
      >
        <button
          type="button"
          aria-label={localize("Decrease quantity")}
          disabled={quantity <= min}
          onClick={() => setQuantity((q) => Math.max(min, q - 1))}
        >
          <Minus aria-hidden />
        </button>
        <QuantityInput
          value={quantity}
          min={min}
          max={Math.max(min, maximum - inCart)}
          showMaximum={quantityLimit !== undefined}
          label={custom ? packCopy(language).numberBoxes : localize("Quantity")}
          onChange={setQuantity}
        />
        <button
          type="button"
          aria-label={localize("Increase quantity")}
          disabled={quantity + inCart >= maximum}
          onClick={() => setQuantity((q) => Math.min(maximum - inCart, q + 1))}
        >
          <Plus aria-hidden />
        </button>
      </div>
      <Button
        type="button"
        disabled={
          inCart >= maximum ||
          (tricolor?.kind === "single" && !color) ||
          (custom && !packComplete(productId, composition, config!))
        }
        onClick={() => {
          if (
            quantity < min ||
            quantity + inCart > maximum ||
            (custom && !packComplete(productId, composition, config!))
          )
            return;
          cart.add(
            productId,
            quantity,
            custom ? composition : undefined,
            color || undefined,
          );
          setAdded(true);
          setQuantity(min);
        }}
      >
        {custom && !packComplete(productId, composition, config!) ? (
          packCopyNumber(
            composition.reduce((n, c) => n + c.units, 0) >=
              packSpec(productId)!.capacity
              ? packCopy(language).reviewSelection
              : packCopy(language).remainingCta,
            Math.max(
              0,
              packSpec(productId)!.capacity -
                composition.reduce((n, c) => n + c.units, 0),
            ),
          )
        ) : (
          <>
            <CustomerCopy>ADD TO CART ·</CustomerCopy>{" "}
            <CustomerCopy>
              {formatAed(
                displayLinePrice(
                  {
                    productId,
                    quantity,
                    composition: custom ? composition : undefined,
                  },
                  product.priceFils,
                  config?.packPricing,
                ) * quantity,
              )}
            </CustomerCopy>
          </>
        )}
      </Button>
      {added && <ComplementarySuggestions contextSku={productId} afterAdd />}
      {(added || inCart > 0) && (
        <a className="b-link" href="/cart" aria-live="polite">
          {inCart} <CustomerCopy>in your cart · View cart</CustomerCopy>
        </a>
      )}
    </div>
  );
}

// ── Cart page ────────────────────────────────────────────────────────────

function CartPackEditor({
  line,
  config,
}: {
  line: CartLine;
  config: CheckoutConfig;
}) {
  const { language } = useCustomerLanguage();
  const [value, setValue] = useState<Composition>(line.composition ?? []);
  return (
    <details className="b-pack-edit">
      <summary>{packCopy(language).edit}</summary>
      <PackBuilder
        productId={line.productId}
        config={config}
        value={value}
        onChange={setValue}
      />
      <button
        type="button"
        className="b-link"
        disabled={!packComplete(line.productId, value, config)}
        onClick={() => cart.edit(lineKey(line), value)}
      >
        {packCopy(language).save}
      </button>
    </details>
  );
}

function CartTricolorColor({ line }: { line: CartLine }) {
  const { language } = useCustomerLanguage();
  return (
    <label className="b-menu-selectors">
      {tricolorCopy[language].color}
      <select
        required
        value={line.color ?? ""}
        onChange={(e) => {
          if (isTricolorColor(e.target.value))
            cart.editColor(lineKey(line), e.target.value);
        }}
      >
        <option value="">{tricolorCopy[language].choose}</option>
        {TRICOLOR_COLORS.map((c) => (
          <option key={c} value={c}>
            {tricolorCopy[language][c]}
          </option>
        ))}
      </select>
    </label>
  );
}
function CartItems({
  lines,
  config,
}: {
  lines: CartLine[];
  config: CheckoutConfig;
}) {
  const { text: localize } = useCustomerLanguage();

  return (
    <ul className="b-co-items">
      {lines.map((l) => {
        const p = config.products.find((p) => p.id === l.productId);
        if (!p)
          return (
            <li key={lineKey(l)} className="b-cart-unavailable">
              <span>
                <CustomerCopy>This item is no longer available.</CustomerCopy>
              </span>
              <button
                className="b-link"
                onClick={() => cart.remove(lineKey(l))}
              >
                <CustomerCopy>Remove</CustomerCopy>
              </button>
            </li>
          );
        const bounds = cartQuantityBounds(lines, l);
        return (
          <li key={lineKey(l)} className="b-co-item">
            <Thumb productId={p.id} name={p.name} />
            <div className="b-co-item-copy">
              <strong>
                <CustomerCopy>{p.name}</CustomerCopy>
              </strong>
              <CompositionDetails line={l} />
              <AllergenDisclosure sku={l.productId} modifiers={l.rosca} />
              {minQty(l.productId) > 1 && (
                <span className="b-caption" data-minimum-notice>
                  <CustomerCopy>Minimum order: 6 pieces</CustomerCopy>
                </span>
              )}
              {l.quantity < minQty(l.productId) && (
                <button
                  type="button"
                  className="b-link"
                  onClick={() => cart.set(lineKey(l), minQty(l.productId))}
                >
                  <CustomerCopy>Update to 6 pieces</CustomerCopy>
                </button>
              )}
              {tricolorSpec(l.productId)?.kind === "single" && (
                <CartTricolorColor line={l} />
              )}
              {config.personalizedPacks?.enabled && packSpec(l.productId) && (
                <CartPackEditor line={l} config={config} />
              )}
              {p.description && (
                <span className="b-caption">
                  <CustomerCopy>{p.description}</CustomerCopy>
                </span>
              )}
              <span className="b-caption">
                <CustomerCopy>
                  {formatAed(
                    displayLinePrice(l, p.priceFils, config.packPricing),
                  )}
                </CustomerCopy>{" "}
                <CustomerCopy>each</CustomerCopy>
              </span>
            </div>
            <div
              className="b-qty"
              role="group"
              aria-label={localize(`${p.name} quantity`)}
            >
              <button
                type="button"
                aria-label={localize(`Decrease ${p.name}`)}
                disabled={minQty(l.productId) > 1 && l.quantity <= bounds.min}
                onClick={() =>
                  l.quantity === 1
                    ? cart.remove(lineKey(l))
                    : cart.set(lineKey(l), l.quantity - 1)
                }
              >
                <Minus aria-hidden />
              </button>
              <QuantityInput
                value={l.quantity}
                {...bounds}
                label={localize(`${p.name} quantity`)}
                onChange={(n) => cart.set(lineKey(l), n)}
              />
              <button
                type="button"
                aria-label={localize(`Increase ${p.name}`)}
                disabled={l.quantity >= bounds.max}
                onClick={() =>
                  cart.set(
                    lineKey(l),
                    Math.max(bounds.min, l.quantity + 1),
                  )
                }
              >
                <Plus aria-hidden />
              </button>
            </div>
            <span className="b-co-money b-co-item-total">
              <CustomerCopy>
                {formatAed(
                  displayLinePrice(l, p.priceFils, config.packPricing) *
                    l.quantity,
                )}
              </CustomerCopy>
            </span>
            <button
              type="button"
              className="b-cart-remove"
              aria-label={localize(`Remove ${p.name}`)}
              onClick={() => cart.remove(lineKey(l))}
            >
              <Trash aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function CartPage() {
  const { text: localize } = useCustomerLanguage();

  const lines = useCart();
  const { config, loading, retry } = useCheckoutConfig();
  if (loading)
    return (
      <ShopShell step={0} title={localize("Your cart")}>
        <p role="status">
          <CustomerCopy>Loading your cart…</CustomerCopy>
        </p>
      </ShopShell>
    );
  if (!config || !config.products.length)
    return (
      <ShopShell step={0} title={localize("Your cart")}>
        <Unavailable retry={retry} />
      </ShopShell>
    );
  const known = lines.filter((l) =>
    config.products.some((p) => p.id === l.productId),
  );
  const ready = known.length > 0 && belowMinimumLines(lines).length === 0;
  const subtotal = cartSubtotalFils(lines, config.products, config.packPricing);
  return (
    <ShopShell step={0} title={localize("Your cart")}>
      {lines.length === 0 ? (
        <EmptyCart />
      ) : (
        <div className="b-co-layout">
          <div className="b-co-main">
            <CartItems lines={lines} config={config} />
            <div className="b-co-inline-links">
              <a className="b-link" href="/menu">
                <ArrowLeft className="b-directional" aria-hidden />{" "}
                <CustomerCopy>Continue shopping</CustomerCopy>
              </a>
              <button
                className="b-link"
                onClick={() => {
                  if (window.confirm("Remove all items from your cart?"))
                    cart.clear();
                }}
              >
                <CustomerCopy>Clear cart</CustomerCopy>
              </button>
            </div>
          </div>
          <aside className="b-co-summary b-co-summary-static">
            <div className="b-co-summary-body" data-open>
              <h2>
                <CustomerCopy>Order total</CustomerCopy>
              </h2>
              <Totals subtotal={subtotal} fee={null} total={null} feePending />
              <p className="b-caption">
                <CustomerCopy>
                  Delivery is included once your area’s minimum order is
                  reached. Your area and address are confirmed in the next step.
                </CustomerCopy>
              </p>
              {known.length > 0 && !ready && (
                <p role="alert" data-minimum-blocker>
                  <CustomerCopy>
                    Update items below the 6-piece minimum to continue.
                  </CustomerCopy>
                </p>
              )}
              <a
                className={`b-button b-co-cta ${ready ? "" : "b-disabled"}`}
                aria-disabled={!ready}
                href={ready ? "/checkout" : undefined}
              >
                <CustomerCopy>CONTINUE TO FULFILLMENT</CustomerCopy>
              </a>
              <p className="b-co-assurance">
                <ShieldCheck aria-hidden />{" "}
                <CustomerCopy>
                  Secure card payment · Visa and Mastercard
                </CustomerCopy>
              </p>
            </div>
          </aside>
        </div>
      )}
    </ShopShell>
  );
}

// ── Checkout ─────────────────────────────────────────────────────────────

export function CheckoutPage() {
  const { text: localize, language } = useCustomerLanguage();

  const lines = useCart();
  const { config, loading, retry } = useCheckoutConfig();
  const now = useCheckoutNow(config);
  const draft = useMemo(loadDraft, []);
  const [step, setStep] = useState(1);
  const [fulfillmentMethod, setFulfillmentMethod] = useState<
    "delivery" | "pickup"
  >(draft.fulfillmentMethod ?? "delivery");
  const pickup = fulfillmentMethod === "pickup";
  const [delivery, setDelivery] = useState<Partial<Delivery>>(
    draft.delivery ?? {},
  );
  const [customer, setCustomer] = useState<Partial<Customer>>(
    draft.customer ?? {},
  );
  // Default: billing address is the same as the delivery address.
  const [billing, setBilling] = useState<Billing>(
    draft.billing ?? { sameAsDelivery: true },
  );
  const resumeSaved = useRef(
    draft.step === 3 ||
      new URLSearchParams(location.search).get("recover") === "1",
  );
  const [areaMissing, setAreaMissing] = useState(false);
  const [cutoffDialog, setCutoffDialog] = useState(false);
  const [addressBusy, setAddressBusy] = useState(false);
  const [addressNotice, setAddressNotice] = useState("");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const needsCartReview = lines.some(
    (line) => withdrawnConchaSku(line.productId) ||
      (config?.enabled && !config.products.some((p) => p.id === line.productId)),
  );
  const cartLines = useMemo(
    () =>
      config
        ? lines.filter((l) => config.products.some((p) => p.id === l.productId))
        : [],
    [lines, config],
  );
  const quoteRequest = useMemo(() => {
    if (needsCartReview || !config?.enabled || (!pickup && !delivery.zoneId) || !cartLines.length)
      return null;
    return {
      lines: cartLines,
      ...(pickup ? { fulfillmentMethod: "pickup" } : { zoneId: delivery.zoneId }),
    };
  }, [cartLines, config?.enabled, delivery.zoneId, needsCartReview, pickup]);
  const [quoted, setQuoted] = useState<{
    request: NonNullable<typeof quoteRequest>;
    quote?: Quote;
    error?: string;
  } | null>(null);
  const currentQuote = quoted?.request === quoteRequest ? quoted : null;
  const quote = currentQuote?.quote ?? null;
  const quoteError = currentQuote?.error;

  useEffect(
    () => saveDraft({ step, fulfillmentMethod, delivery, customer, billing }),
    [step, fulfillmentMethod, delivery, customer, billing],
  );
  useEffect(() => {
    heading.current?.focus();
    window.scrollTo({ top: 0 });
  }, [step]);
  // Keep a response valid only for the exact lines and fulfillment just quoted.
  useEffect(() => {
    if (!quoteRequest) return;
    let active = true;
    post<Quote>("/api/checkout/quote", quoteRequest)
      .then((quote) => {
        if (active) setQuoted({ request: quoteRequest, quote });
      })
      .catch((error: Error) => {
        if (active) setQuoted({ request: quoteRequest, error: error.message });
      });
    return () => {
      active = false;
    };
  }, [quoteRequest]);

  useEffect(() => {
    if (needsCartReview || !resumeSaved.current || !config?.enabled || !quote?.eligible) return;
    resumeSaved.current = false;
    let active = true;
    void heldCheckout(
      checkoutBody({
        fulfillmentMethod,
        lines: cartLines,
        delivery,
        customer,
        billing,
      }),
      true,
    )
      .then(() => {
        if (active) setStep(3);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (
          error &&
          typeof error === "object" &&
          "status" in error &&
          Number(error.status) === 503
        )
          setStep(3);
        else
          setError(
            "Your saved details need review. Please check your address, date and current order total.",
          );
      });
    return () => {
      active = false;
    };
  }, [
    config,
    quote,
    fulfillmentMethod,
    cartLines,
    delivery,
    customer,
    billing,
    needsCartReview,
  ]);

  if (loading)
    return (
      <ShopShell step={1} title={localize("Checkout")}>
        <p role="status">
          <CustomerCopy>Preparing checkout…</CustomerCopy>
        </p>
      </ShopShell>
    );
  if (needsCartReview)
    return (
      <ShopShell step={1} title={localize("Checkout")}>
        <div className="b-shop-panel" role="alert">
          <p><CustomerCopy>This item is no longer available.</CustomerCopy></p>
          <a className="b-button" href="/cart"><CustomerCopy>Your cart</CustomerCopy></a>
        </div>
      </ShopShell>
    );
  if (!config?.enabled)
    return (
      <ShopShell step={1} title={localize("Checkout")}>
        <Unavailable retry={retry} />
      </ShopShell>
    );
  if (!cartLines.length)
    return (
      <ShopShell step={1} title={localize("Checkout")}>
        <EmptyCart />
      </ShopShell>
    );
  // TPL-21: a stale saved cart below a SKU minimum is corrected in the cart first.
  if (belowMinimumLines(cartLines).length)
    return (
      <ShopShell step={1} title={localize("Checkout")}>
        <div className="b-shop-panel" role="alert" data-minimum-blocker>
          <p>
            <CustomerCopy>
              Update items below the 6-piece minimum to continue.
            </CustomerCopy>
          </p>
          <a className="b-button" href="/cart">
            <CustomerCopy>Your cart</CustomerCopy>
          </a>
        </div>
      </ShopShell>
    );

  const subtotal = cartSubtotalFils(
    cartLines,
    config.products,
    config.packPricing,
  );
  // Server-calibrated clock, Dubai rules, and this cart's own lead time.
  const earliest = earliestFulfillmentDate(
    now,
    leadHours(cartLines.map((l) => l.productId)),
  );
  const minFils = (quote?.minOrderAed ?? 0) * 100;
  /**
   * Once per closed evening, when the customer reaches the date — never on
   * page load. Returns true when the dialog was opened.
   */
  const announceCutoff = () => {
    if (!nextDayClosed(now) || delivery.date || cutoffDialog) return false;
    try {
      if (sessionStorage.getItem(CUTOFF_SEEN) === earliest) return false;
      sessionStorage.setItem(CUTOFF_SEEN, earliest);
    } catch {
      /* Without storage the dialog may show again; harmless. */
    }
    setCutoffDialog(true);
    return true;
  };
  const set = <K extends keyof Delivery>(k: K, v: Delivery[K]) => {
    setError("");
    if (["address", "building", "zoneId"].includes(k)) setAddressNotice("");
    setDelivery((d) => ({
      ...d,
      ...(config?.addressVerificationRequired &&
      ["address", "building"].includes(k)
        ? { addressRef: undefined, zoneId: "" }
        : {}),
      [k]: v,
    }));
  };
  const setB = <K extends keyof Billing>(k: K, v: Billing[K]) => {
    setError("");
    setBilling((b) => ({ ...b, [k]: v }));
  };
  const setC = <K extends keyof Customer>(k: K, v: Customer[K]) => {
    setError("");
    setCustomer((c) => ({ ...c, [k]: v }));
  };
  const summary = (
    <OrderSummary
      key={step}
      fulfillmentMethod={fulfillmentMethod}
      lines={cartLines}
      config={config}
      subtotal={quote?.subtotalFils ?? subtotal}
      fee={quote?.feeFils ?? null}
      total={quote?.eligible ? quote.totalFils : null}
      feePending={!quote}
    />
  );

  if (step === 1)
    return (
      <ShopShell step={1} title={localize("Delivery or pickup")}>
        <div className="b-co-layout">
          {summary}
          <form
            className="b-shop-form b-co-main"
            onSubmit={(e) => {
              e.preventDefault();
              if (!quote?.eligible || addressBusy) return;
              if (
                !validWindow(
                  delivery.date ?? "",
                  delivery.slot ?? "",
                  now,
                  leadHours(cartLines.map((l) => l.productId)),
                )
              ) {
                setError(
                  "Choose a date from tomorrow and a window with enough advance notice.",
                );
                return;
              }
              if (pickup) {
                setStep(2);
                return;
              }
              setAddressBusy(true);
              setError("");
              void post<{ zoneId: string; name: string; corrected: boolean }>(
                "/api/checkout/address",
                {
                  zoneId: delivery.zoneId,
                  address: delivery.address,
                  building: delivery.building,
                  addressRef: delivery.addressRef,
                },
              )
                .then((result) => {
                  if (result.corrected) {
                    setDelivery((d) => ({ ...d, zoneId: result.zoneId }));
                    setAddressNotice(
                      `We verified your address in ${result.name} and updated the area. Please review its minimum order.`,
                    );
                  } else setStep(2);
                })
                .catch((error: Error) => setError(error.message))
                .finally(() => setAddressBusy(false));
            }}
          >
            <Card
              title={localize(pickup ? "Pickup details" : "Delivery details")}
              headingRef={heading}
            >
              <fieldset className="b-fulfillment-choice">
                <legend>
                  <CustomerCopy>How would you like your order?</CustomerCopy>
                </legend>
                {(["delivery", "pickup"] as const).map((method) => (
                  <label key={method}>
                    <input
                      type="radio"
                      name="fulfillment"
                      checked={fulfillmentMethod === method}
                      onChange={() => {
                        setFulfillmentMethod(method);
                        setAreaMissing(false);
                        setError("");
                        // Pickup has no delivery address to reuse. Returning to
                        // delivery restores the default only if nothing was typed.
                        setBilling((b) =>
                          method === "pickup"
                            ? { ...b, sameAsDelivery: false, country: "AE" }
                            : b.address1?.trim()
                              ? b
                              : { ...b, sameAsDelivery: true },
                        );
                      }}
                    />
                    <CustomerCopy>
                      {method === "pickup" ? "PICKUP" : "DELIVERY"}
                    </CustomerCopy>
                  </label>
                ))}
              </fieldset>
              {pickup ? (
                <div className="b-co-billing-preview">
                  <strong>
                    <CustomerCopy>Pickup ·</CustomerCopy>{" "}
                    <CustomerCopy>{PICKUP_LOCATION.name}</CustomerCopy>
                  </strong>
                  <p>
                    <bdi>{PICKUP_LOCATION.lines.join(", ")}</bdi>
                  </p>
                  <p>
                    <CustomerCopy>
                      Your order will be ready for pickup at the selected date
                      and time.
                    </CustomerCopy>
                  </p>
                </div>
              ) : (
                <p className="b-caption">
                  <CustomerCopy>
                    Delivery — Included once minimum order is reached
                  </CustomerCopy>
                </p>
              )}
              {!pickup && (
                <>
                  <div className="b-field">
                    <span className="b-field-label" aria-hidden="true">
                      <CustomerCopy>Delivery area</CustomerCopy>
                    </span>
                    <AreaField
                      areas={config.zones}
                      value={delivery.zoneId ?? ""}
                      disabled={config.addressVerificationRequired}
                      onChange={(zoneId) => set("zoneId", zoneId)}
                      onNoMatch={setAreaMissing}
                    />
                  </div>
                  {areaMissing && (
                    <div className="b-shop-notice" role="status">
                      <p>
                        <CustomerCopy>
                          Try another spelling, contact 3L or choose pickup.
                        </CustomerCopy>
                      </p>
                      <WhatsAppCTA
                        unavailable={() => (location.href = "/contact")}
                        message="Hello 3L, could you help me check delivery coverage for my area?"
                      >
                        <CustomerCopy>ASK ABOUT COVERAGE</CustomerCopy>
                      </WhatsAppCTA>
                    </div>
                  )}
                  {quote && (
                    <div aria-live="polite">
                      {quote.eligible ? (
                        <>
                          <p className="b-caption">
                            <CustomerCopy>{`Minimum order for ${quote.zoneName} is ${formatAed(minFils)}.`}</CustomerCopy>
                          </p>
                        </>
                      ) : (
                        <p className="b-shop-notice" role="status">
                          <CustomerCopy>
                            {quote.minimumMet === false &&
                            quote.minOrderAed != null
                              ? `The minimum order for ${quote.zoneName ?? "this area"} is ${formatAed(minFils)}. Add ${formatAed(Math.max(0, minFils - quote.subtotalFils))} more to continue.`
                              : "Online delivery is not currently available for the selected area."}
                          </CustomerCopy>{" "}
                          {quote.minimumMet === false && (
                            <a className="b-link" href="/cart">
                              <CustomerCopy>Edit cart</CustomerCopy>
                            </a>
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
              <fieldset disabled={!pickup && areaMissing}>
                {!pickup && (
                  <>
                    <label>
                      <CustomerCopy>Street address and community</CustomerCopy>{" "}
                      {config.addressVerificationRequired ? (
                        <AddressAutocomplete
                          value={delivery.address ?? ""}
                          verified={!!delivery.addressRef}
                          onChange={(value) => set("address", value)}
                          onSelected={(result) => {
                            setError("");
                            setAddressNotice(
                              result.status === "VERIFIED"
                                ? `Verified address. Delivery area: ${result.name}. Minimum order: AED ${result.minOrderAed}.`
                                : "Coverage verified. We could not determine your delivery area. Contact 3L or choose pickup.",
                            );
                            setDelivery((d) => ({
                              ...d,
                              address: result.address,
                              building: result.building,
                              addressRef: result.addressRef,
                              zoneId: result.zoneId ?? "",
                            }));
                          }}
                        />
                      ) : (
                        <Input
                          required
                          minLength={5}
                          maxLength={300}
                          autoComplete="street-address"
                          value={delivery.address ?? ""}
                          onChange={(e) => set("address", e.target.value)}
                        />
                      )}
                    </label>
                    <div className="b-shop-row">
                      <label>
                        <CustomerCopy>Building or villa</CustomerCopy>{" "}
                        <Input
                          required
                          maxLength={120}
                          value={delivery.building ?? ""}
                          onChange={(e) => set("building", e.target.value)}
                        />
                      </label>
                      <label>
                        <CustomerCopy>Apartment or unit</CustomerCopy>{" "}
                        <span className="b-optional">
                          <CustomerCopy>(optional)</CustomerCopy>
                        </span>
                        <Input
                          maxLength={40}
                          value={delivery.unit ?? ""}
                          onChange={(e) => set("unit", e.target.value)}
                        />
                      </label>
                    </div>
                  </>
                )}
                <p className="b-shop-notice" role="status">
                  <CustomerCopy>
                    Orders for next-day production close at 9:00 PM Dubai time.
                  </CustomerCopy>
                  {nextDayClosed(now) && (
                    <>
                      <br />
                      <CustomerCopy>{`Next-day ordering is closed. Your earliest available date is ${new Date(`${earliestFulfillmentDate(now, leadHours(cartLines.map((l) => l.productId)))}T12:00:00+04:00`).toLocaleDateString(language, { timeZone: "Asia/Dubai", day: "numeric", month: "long", year: "numeric" })}.`}</CustomerCopy>
                    </>
                  )}
                </p>
                <div className="b-shop-row">
                  <label>
                    <CustomerCopy>
                      {pickup ? "Pickup date" : "Delivery date"}
                    </CustomerCopy>
                    <Input
                      required
                      type="date"
                      min={earliest}
                      max={config.dates.max}
                      value={delivery.date ?? ""}
                      // Safari does not reliably report focus on a date field,
                      // so reaching it by tap is handled as well.
                      onFocus={() => void announceCutoff()}
                      onPointerDown={(e) => {
                        if (announceCutoff()) e.preventDefault();
                      }}
                      onChange={(e) => {
                        const next = e.target.value;
                        // Asking for a date that closed at 9 PM explains itself
                        // instead of silently failing. The date is not accepted.
                        if (next && next < earliest && nextDayClosed(now)) {
                          setCutoffDialog(true);
                          return;
                        }
                        set("date", next);
                        set("slot", "");
                      }}
                    />
                  </label>
                  {config.slots.length ? (
                    <label>
                      <CustomerCopy>
                        {pickup ? "Pickup time" : "Delivery time"}
                      </CustomerCopy>
                      <Select
                        required
                        value={delivery.slot ?? ""}
                        onChange={(e) => set("slot", e.target.value)}
                      >
                        <option value="">
                          <CustomerCopy>Choose a time</CustomerCopy>
                        </option>
                        {config.slots.map((s) => (
                          <option
                            key={s}
                            value={s}
                            disabled={
                              !validWindow(
                                delivery.date ?? "",
                                s,
                                now,
                                leadHours(cartLines.map((l) => l.productId)),
                              )
                            }
                          >
                            <CustomerCopy>{s}</CustomerCopy>
                          </option>
                        ))}
                      </Select>
                    </label>
                  ) : (
                    <label>
                      <CustomerCopy>
                        {pickup
                          ? "Preferred pickup time"
                          : "Preferred delivery time"}
                      </CustomerCopy>
                      <Input
                        required
                        maxLength={60}
                        placeholder={localize("e.g. afternoon, after 4 pm")}
                        value={delivery.slot ?? ""}
                        onChange={(e) => set("slot", e.target.value)}
                      />
                    </label>
                  )}
                </div>
                {!config.slots.length && (
                  <p className="b-caption">
                    <CustomerCopy>
                      Our team confirms the preferred time with you.
                    </CustomerCopy>
                  </p>
                )}
                {!pickup && (
                  <label>
                    <CustomerCopy>Delivery notes</CustomerCopy>{" "}
                    <span className="b-optional">
                      <CustomerCopy>(optional)</CustomerCopy>
                    </span>
                    <Textarea
                      rows={3}
                      maxLength={500}
                      placeholder={localize(
                        "Gate code, landmark, who will receive it",
                      )}
                      value={delivery.notes ?? ""}
                      onChange={(e) => set("notes", e.target.value)}
                    />
                  </label>
                )}
              </fieldset>
            </Card>
            {(error || quoteError) && (
              <p role="alert">
                <CustomerCopy>{error || quoteError || ""}</CustomerCopy>
              </p>
            )}
            {cutoffDialog && (
              <CutoffDialog
                date={longDate(earliest)}
                onChoose={() => {
                  set("date", earliest);
                  set("slot", "");
                  setCutoffDialog(false);
                }}
                onClose={() => setCutoffDialog(false)}
              />
            )}
            {addressNotice && (
              <p role="status">
                <CustomerCopy>{addressNotice}</CustomerCopy>
              </p>
            )}
            <div className="b-shop-actions">
              <Button
                type="submit"
                className="b-co-cta"
                disabled={
                  !quote?.eligible ||
                  !validWindow(
                    delivery.date ?? "",
                    delivery.slot ?? "",
                    now,
                    leadHours(cartLines.map((line) => line.productId)),
                  ) ||
                  (!pickup &&
                    (areaMissing ||
                      (config.addressVerificationRequired &&
                        !delivery.addressRef)))
                }
              >
                <CustomerCopy>
                  {addressBusy
                    ? config.addressVerificationRequired
                      ? "VERIFYING ADDRESS…"
                      : "CHECKING DELIVERY AREA…"
                    : "CONTINUE TO DETAILS"}
                </CustomerCopy>
              </Button>
              <a className="b-link" href="/cart">
                <ArrowLeft className="b-directional" aria-hidden />{" "}
                <CustomerCopy>Back to cart</CustomerCopy>
              </a>
            </div>
          </form>
        </div>
      </ShopShell>
    );

  if (step === 2) {
    const phoneOk = !!normalizeUaeMobile(customer.phone ?? "");
    return (
      <ShopShell step={2} title={localize("Your details")}>
        <div className="b-co-layout">
          {summary}
          <form
            className="b-shop-form b-co-main"
            onSubmit={(e) => {
              e.preventDefault();
              if (!quote?.eligible) return;
              if (!phoneOk) {
                setError("Please enter a valid UAE mobile number.");
                return;
              }
              if (
                customer.whatsappNumber?.trim() &&
                !normalizeWhatsAppNumber(customer.whatsappNumber)
              ) {
                setError(
                  "Please include the country code in your WhatsApp number, for example +52.",
                );
                return;
              }
              if (!billingComplete(billing)) {
                setError("Please complete your billing address.");
                return;
              }
              setStep(3);
            }}
          >
            <Card title={localize("Contact details")} headingRef={heading}>
              <div className="b-shop-row">
                <label>
                  <CustomerCopy>First name</CustomerCopy>{" "}
                  <Input
                    required
                    maxLength={60}
                    autoComplete="given-name"
                    value={customer.firstName ?? ""}
                    onChange={(e) => setC("firstName", e.target.value)}
                  />
                </label>
                <label>
                  <CustomerCopy>Last name</CustomerCopy>{" "}
                  <Input
                    required
                    maxLength={60}
                    autoComplete="family-name"
                    value={customer.lastName ?? ""}
                    onChange={(e) => setC("lastName", e.target.value)}
                  />
                </label>
              </div>
              <div className="b-shop-row">
                <label>
                  <CustomerCopy>Mobile number</CustomerCopy>{" "}
                  <Input
                    required
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="05X XXX XXXX"
                    aria-invalid={!!customer.phone && !phoneOk}
                    aria-describedby="b-phone-help"
                    value={customer.phone ?? ""}
                    onChange={(e) => setC("phone", e.target.value)}
                  />
                </label>
                <label>
                  <CustomerCopy>Email for payment receipt</CustomerCopy>{" "}
                  <Input
                    required
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    value={customer.email ?? ""}
                    onChange={(e) => setC("email", e.target.value)}
                  />
                </label>
              </div>
              <p id="b-phone-help" className="b-caption">
                <CustomerCopy>
                  A UAE mobile number, so our team can reach you.
                </CustomerCopy>
              </p>
              <label>
                <CustomerCopy>WhatsApp number (optional)</CustomerCopy>
                <Input
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  maxLength={40}
                  placeholder="+52 55 1234 5678"
                  aria-describedby="b-whatsapp-help"
                  value={customer.whatsappNumber ?? ""}
                  onChange={(e) => setC("whatsappNumber", e.target.value)}
                />
              </label>
              <p id="b-whatsapp-help" className="b-caption">
                <CustomerCopy>
                  Add the WhatsApp number where we can contact you.
                  International numbers are welcome.
                </CustomerCopy>
              </p>
              <label>
                <CustomerCopy>Special instructions</CustomerCopy>{" "}
                <span className="b-optional">
                  <CustomerCopy>(optional)</CustomerCopy>
                </span>
                <Textarea
                  rows={3}
                  maxLength={500}
                  placeholder={localize(
                    "A message for the cake, allergies to mention, anything we should know",
                  )}
                  value={customer.instructions ?? ""}
                  onChange={(e) => setC("instructions", e.target.value)}
                />
              </label>
            </Card>
            <Card
              title={localize(
                pickup ? "Billing address for your card" : "Billing address",
              )}
            >
              {!pickup && (
                <label className="b-check b-co-toggle">
                  <input
                    type="checkbox"
                    checked={!pickup && billing.sameAsDelivery}
                    disabled={pickup}
                    onChange={(e) => setB("sameAsDelivery", e.target.checked)}
                  />
                  <span>
                    <CustomerCopy>
                      Billing address is the same as delivery address
                    </CustomerCopy>
                  </span>
                </label>
              )}
              {pickup && (
                <p className="b-caption">
                  <CustomerCopy>
                    Your billing address is required for payment. No delivery
                    address is needed.
                  </CustomerCopy>
                </p>
              )}
              {billing.sameAsDelivery ? (
                <p className="b-caption b-co-address-preview">
                  <bdi>
                    {billingLines(
                      billing,
                      delivery as Delivery,
                      fullName(customer),
                    )
                      .filter(Boolean)
                      .join(", ")}
                  </bdi>
                </p>
              ) : pickup ? (
                // The provider's minimum, and nothing else: the name comes
                // from the contact details above, the country is the UAE.
                <fieldset className="b-shop-billing">
                  <legend className="b-visually-hidden">
                    <CustomerCopy>Billing address for your card</CustomerCopy>
                  </legend>
                  <div className="b-shop-row">
                    <label>
                      <CustomerCopy>Street address</CustomerCopy>{" "}
                      <Input
                        required
                        maxLength={200}
                        autoComplete="billing address-line1"
                        value={billing.address1 ?? ""}
                        onChange={(e) => setB("address1", e.target.value)}
                      />
                    </label>
                    <label>
                      <CustomerCopy>City</CustomerCopy>{" "}
                      <Input
                        required
                        maxLength={100}
                        autoComplete="billing address-level2"
                        value={billing.city ?? ""}
                        onChange={(e) => setB("city", e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    <CustomerCopy>Country</CustomerCopy>{" "}
                    <Input
                      readOnly
                      aria-readonly="true"
                      autoComplete="off"
                      value={localize("United Arab Emirates")}
                    />
                  </label>
                </fieldset>
              ) : (
                <fieldset className="b-shop-billing">
                  <legend className="b-visually-hidden">
                    <CustomerCopy>Billing address</CustomerCopy>
                  </legend>
                  <label>
                    <CustomerCopy>Name on billing address</CustomerCopy>{" "}
                    <Input
                      required
                      maxLength={100}
                      autoComplete="billing name"
                      value={billing.name ?? ""}
                      onChange={(e) => setB("name", e.target.value)}
                    />
                  </label>
                  <label>
                    <CustomerCopy>Address line 1</CustomerCopy>{" "}
                    <Input
                      required
                      maxLength={200}
                      autoComplete="billing address-line1"
                      value={billing.address1 ?? ""}
                      onChange={(e) => setB("address1", e.target.value)}
                    />
                  </label>
                  <label>
                    <CustomerCopy>Address line 2</CustomerCopy>{" "}
                    <span className="b-optional">
                      <CustomerCopy>(optional)</CustomerCopy>
                    </span>
                    <Input
                      maxLength={300}
                      autoComplete="billing address-line2"
                      value={billing.address2 ?? ""}
                      onChange={(e) => setB("address2", e.target.value)}
                    />
                  </label>
                  <div className="b-shop-row">
                    <label>
                      <CustomerCopy>City</CustomerCopy>{" "}
                      <Input
                        required
                        maxLength={100}
                        autoComplete="billing address-level2"
                        value={billing.city ?? ""}
                        onChange={(e) => setB("city", e.target.value)}
                      />
                    </label>
                    <label>
                      <CustomerCopy>Postal code</CustomerCopy>{" "}
                      <span className="b-optional">
                        <CustomerCopy>(optional)</CustomerCopy>
                      </span>
                      <Input
                        maxLength={20}
                        autoComplete="billing postal-code"
                        value={billing.zip ?? ""}
                        onChange={(e) => setB("zip", e.target.value)}
                      />
                    </label>
                  </div>
                  <label>
                    <CustomerCopy>Country</CustomerCopy>{" "}
                    <Select
                      required
                      autoComplete="billing country"
                      value={billing.country ?? "AE"}
                      onChange={(e) => setB("country", e.target.value)}
                    >
                      <option value="">
                        <CustomerCopy>Choose a country</CustomerCopy>
                      </option>
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {countryName(c.code)}
                        </option>
                      ))}
                    </Select>
                  </label>
                </fieldset>
              )}
            </Card>
            {(error || quoteError) && (
              <p role="alert">
                <CustomerCopy>{error || quoteError || ""}</CustomerCopy>
              </p>
            )}
            <div className="b-shop-actions">
              <Button type="submit" className="b-co-cta" disabled={!quote?.eligible}>
                <CustomerCopy>REVIEW ORDER</CustomerCopy>
              </Button>
              <button
                type="button"
                className="b-link"
                onClick={() => setStep(1)}
              >
                <ArrowLeft className="b-directional" aria-hidden />{" "}
                <CustomerCopy>Back to delivery</CustomerCopy>
              </button>
            </div>
          </form>
        </div>
      </ShopShell>
    );
  }

  return (
    <PaymentStep
      config={config}
      lines={cartLines}
      fulfillmentMethod={fulfillmentMethod}
      delivery={delivery as Delivery}
      customer={customer as Customer}
      billing={billing}
      quote={quote}
      quoteError={quoteError}
      subtotal={subtotal}
      back={() => setStep(2)}
      backToDelivery={() => setStep(1)}
    />
  );
}

const MAX_HELD_CHECKS = 3;
/** Resolve this cart on the server before reusing a session checkout. */
async function heldCheckout(
  checkout: unknown,
  validateDraft = false,
): Promise<Status | null> {
  const saved = savedCheckout();
  if (!saved?.key && !validateDraft) return null;
  const result = await post<{
    key: string | null;
    cartHash?: string;
    changed: boolean;
    conflict?: Status["conflict"];
    status?: Status;
  }>("/api/checkout/resume", {
    ...(saved?.key ? { key: saved.key } : {}),
    checkout,
  });
  if (result.key)
    rememberCheckout({
      key: result.key,
      cartHash: result.cartHash,
      retryReady:
        result.changed || (saved?.key === result.key && saved.retryReady),
    });
  if (!result.status) return null;
  const status = result.conflict
    ? { ...result.status, conflict: result.conflict }
    : result.status;
  if (status.conflict) return status;
  return status.actionRequired === "review_payment" ||
    [
      "creating",
      "pending",
      "authorized",
      "pending_confirmation",
      "paid",
    ].includes(status.paymentStatus)
    ? status
    : null;
}

/** Accepted card marks: the official, unmodified files on white tiles. */
/**
 * Explains the 9 PM Dubai cutoff at the moment it matters. It only ever offers
 * the earliest date the server will accept; closing it changes nothing, and
 * the server rejects a closed date whatever the browser sends.
 */
function CutoffDialog({
  date,
  onChoose,
  onClose,
}: {
  date: string;
  onChoose: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="b-co-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id={`${id}-title`}>
        <CustomerCopy>Next-day ordering is closed</CustomerCopy>
      </h2>
      <p id={`${id}-text`}>
        <CustomerCopy>
          Orders for next-day production close at 9:00 PM Dubai time.
        </CustomerCopy>{" "}
        <CustomerCopy>{`The earliest available production date is now ${date}.`}</CustomerCopy>
      </p>
      <div className="b-co-dialog-actions">
        <Button type="button" className="b-co-cta" autoFocus onClick={onChoose}>
          <CustomerCopy>{`Choose ${date}`}</CustomerCopy>
        </Button>
        <button type="button" className="b-link" onClick={onClose}>
          <CustomerCopy>Continue</CustomerCopy>
        </button>
      </div>
    </dialog>
  );
}
function CardMarks() {
  const { text: localize } = useCustomerLanguage();

  return (
    <ul className="b-co-marks" aria-label={localize("Accepted cards")}>
      <li>
        <img
          src="/payments/visa.svg"
          alt={localize("Visa")}
          width="40"
          height="24"
        />
      </li>
      <li>
        <img
          src="/payments/mastercard.svg"
          alt={localize("Mastercard")}
          width="34"
          height="24"
        />
      </li>
    </ul>
  );
}
/** A customer payment state as a calm, self-contained panel. */
function StateNotice({
  state,
  title,
  message,
  detail,
  children,
}: {
  state: CustomerPaymentState;
  title?: string;
  message: string;
  detail?: string;
  children?: ReactNode;
}) {
  const Icon =
    state === "PAID"
      ? CheckCircle
      : state === "DECLINED" || state === "FAILED"
        ? WarningCircle
        : state === "HELD_FOR_REVIEW"
          ? HourglassMedium
          : ShieldCheck;
  return (
    <div className={`b-co-state b-co-state-${state.toLowerCase()}`}>
      <span className="b-co-state-icon" aria-hidden>
        {state === "PROCESSING" || state === "3DS_REDIRECT" ? (
          <span className="b-co-spinner" />
        ) : (
          <Icon weight="duotone" />
        )}
      </span>
      <div>
        {title && (
          <p className="b-co-state-title">
            <CustomerCopy>{title}</CustomerCopy>
          </p>
        )}
        <p>
          <CustomerCopy>{message}</CustomerCopy>
        </p>
        {detail && (
          <p className="b-co-state-detail">
            <CustomerCopy>{detail}</CustomerCopy>
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

function checkoutBody({
  fulfillmentMethod,
  lines,
  delivery,
  customer,
  billing,
}: {
  fulfillmentMethod: "delivery" | "pickup";
  lines: CartLine[];
  delivery: Partial<Delivery>;
  customer: Partial<Customer>;
  billing: Billing;
}) {
  const pickup = fulfillmentMethod === "pickup";
  return {
    lines,
    fulfillmentMethod,
    ...(pickup
      ? { pickup: { pickupDate: delivery.date, preferredTime: delivery.slot } }
      : {
          delivery: {
            ...delivery,
            unit: delivery.unit || undefined,
            notes: delivery.notes || undefined,
          },
        }),
    customer: {
      firstName: customer.firstName?.trim() ?? "",
      lastName: customer.lastName?.trim() ?? "",
      phone: customer.phone,
      email: customer.email,
      whatsappNumber: customer.whatsappNumber?.trim()
        ? (normalizeWhatsAppNumber(customer.whatsappNumber) ?? undefined)
        : undefined,
      instructions: customer.instructions || undefined,
    },
    billing: billing.sameAsDelivery
      ? { sameAsDelivery: true }
      : pickup
        ? {
            // Pickup: only what the provider requires. Never the shop's address.
            sameAsDelivery: false,
            name: fullName(customer),
            address1: billing.address1,
            city: billing.city,
            country: "AE",
          }
        : {
            sameAsDelivery: false,
            name: billing.name?.trim() || fullName(customer),
            address1: billing.address1,
            address2: billing.address2 || undefined,
            city: billing.city,
            zip: billing.zip || undefined,
            country: billing.country ?? "AE",
          },
  };
}

function PaymentStep({
  fulfillmentMethod,
  config,
  lines,
  delivery,
  customer,
  billing,
  quote,
  quoteError,
  subtotal,
  back,
  backToDelivery,
}: {
  fulfillmentMethod: "delivery" | "pickup";
  config: CheckoutConfig;
  lines: CartLine[];
  delivery: Delivery;
  customer: Customer;
  billing: Billing;
  quote: Quote | null;
  quoteError?: string;
  subtotal: number;
  back: () => void;
  backToDelivery: () => void;
}) {
  const { text: localize } = useCustomerLanguage();

  const [reviewedContext, setReviewedContext] = useState<string | null>(null);
  const [held, setHeld] = useState<Status | null>(null);
  const [checkingPrevious, setCheckingPrevious] = useState(true);
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  /** Unverified checks in a row; CHECK AGAIN stops offering an unchanged loop. */
  const [heldChecks, setHeldChecks] = useState(0);
  const [busy, setBusy] = useState(false);
  /** Set just before the page navigates away, so the button stays locked. */
  const [leaving, setLeaving] = useState<CustomerPaymentState | null>(null);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const pickup = fulfillmentMethod === "pickup";
  const zone = pickup
    ? undefined
    : config.zones.find((z) => z.id === delivery.zoneId);
  const body = checkoutBody({
    fulfillmentMethod,
    lines,
    delivery,
    customer,
    billing,
  });

  const cartContext = JSON.stringify(body);
  const reviewContext = quote?.eligible
    ? JSON.stringify([cartContext, quote.quoteRevision, quote.totalFils])
    : null;
  const reviewed = reviewContext !== null && reviewedContext === reviewContext;
  const currentReview = useRef<string | null>(null);
  useLayoutEffect(() => {
    currentReview.current = reviewContext;
    return () => {
      currentReview.current = null;
    };
  }, [reviewContext]);

  useEffect(() => {
    let active = true;
    setCheckingPrevious(true);
    setError("");
    setHeld(null);
    void heldCheckout(JSON.parse(cartContext))
      .then((previous) => {
        if (!active) return;
        setHeld(previous);
        setHeldChecks(0);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : "Unable to verify checkout.";
        setError(message);
        if (paymentStateOfError(message) === "HELD_FOR_REVIEW")
          setHeldChecks((n) => n + 1);
      })
      .finally(() => {
        if (active) setCheckingPrevious(false);
      });
    return () => {
      active = false;
    };
  }, [cartContext, recoveryRevision]);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!quote?.eligible || !reviewed || inFlight.current || checkingPrevious) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      // Same details → same idempotency key → the same order and payment.
      const fingerprint = JSON.stringify(body);
      const previous = await heldCheckout(body);
      if (currentReview.current !== reviewContext) {
        inFlight.current = false;
        setBusy(false);
        return;
      }
      if (previous) {
        setHeld(previous);
        inFlight.current = false;
        setBusy(false);
        return;
      }
      const saved = savedCheckout();
      const key =
        saved?.key && (!saved.fingerprint || saved.fingerprint === fingerprint)
          ? saved.key
          : crypto.randomUUID();
      rememberCheckout({ key, fingerprint });
      const result = await post<Status>(
        "/api/checkout/web",
        body,
        key,
        quote?.quoteRevision,
      );
      if (result.paymentStatus === "paid") {
        cart.clear();
        setLeaving("PAID");
        location.assign("/checkout/return");
        return;
      }
      if (result.actionRequired === "review_payment") {
        setLeaving("HELD_FOR_REVIEW");
        location.assign("/checkout/return");
        return;
      }
      setLeaving("PROCESSING");
      location.assign(result.url ?? "/checkout/return");
    } catch (err) {
      inFlight.current = false;
      setBusy(false);
      setError(err instanceof Error ? err.message : "Please try again.");
    }
  }
  const total = quote?.eligible ? quote.totalFils : null;
  const locked = busy || !!leaving || checkingPrevious;
  const issue = error ? paymentStateOfError(error) : null;
  const edit = (onClick: () => void, label: string) => (
    <button
      type="button"
      className="b-co-edit"
      onClick={onClick}
      aria-label={localize(label)}
    >
      <CustomerCopy>Edit</CustomerCopy>
    </button>
  );
  return (
    <ShopShell step={3} title={localize("Review and pay")}>
      <div className="b-co-layout">
        <OrderSummary
          lines={lines}
          config={config}
          fulfillmentMethod={fulfillmentMethod}
          subtotal={quote?.subtotalFils ?? subtotal}
          fee={quote?.feeFils ?? null}
          total={total}
          feePending={!quote}
        />
        <div className="b-co-main">
          {quoteError && <p role="alert"><CustomerCopy>{quoteError}</CustomerCopy></p>}
          <section
            className="b-co-card b-co-review"
            aria-label={localize("Order review")}
          >
            <div className="b-co-review-row">
              <h2>
                <CustomerCopy>Your order</CustomerCopy>
              </h2>
              <ul className="b-co-review-items">
                {lines.map((l) => {
                  const p = config.products.find((p) => p.id === l.productId);
                  return p ? (
                    <li key={lineKey(l)}>
                      <CustomerCopy>{p.name}</CustomerCopy>{" "}
                      <span className="b-caption">× {l.quantity}</span>
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
            <div className="b-co-review-row">
              <h2>
                <CustomerCopy>{pickup ? "Pickup" : "Delivery"}</CustomerCopy>
              </h2>
              <p>
                <bdi>{longDate(delivery.date)}</bdi> ·{" "}
                <CustomerCopy>{delivery.slot}</CustomerCopy>
                <br />
                <bdi>
                  {pickup
                    ? `${PICKUP_LOCATION.name} · ${PICKUP_LOCATION.lines.join(", ")}`
                    : [
                        delivery.unit && `Unit ${delivery.unit}`,
                        delivery.building,
                        delivery.address,
                        zone?.name,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                </bdi>
                {!pickup && delivery.notes && (
                  <>
                    <br />
                    <span className="b-caption">
                      <bdi>{delivery.notes}</bdi>
                    </span>
                  </>
                )}
              </p>
              {edit(backToDelivery, pickup ? "Edit pickup" : "Edit delivery")}
            </div>
            <div className="b-co-review-row">
              <h2>
                <CustomerCopy>Contact</CustomerCopy>
              </h2>
              <p>
                <bdi>{fullName(customer)}</bdi> ·{" "}
                <bdi dir="ltr">
                  {normalizeUaeMobile(customer.phone) ?? customer.phone}
                </bdi>
                {customer.whatsappNumber && (
                  <>
                    <br /> <CustomerCopy>WhatsApp:</CustomerCopy>{" "}
                    <bdi dir="ltr">
                      {normalizeWhatsAppNumber(customer.whatsappNumber)}
                    </bdi>
                  </>
                )}
                {customer.email && (
                  <>
                    <br />
                    <bdi dir="ltr">{customer.email}</bdi>
                  </>
                )}
              </p>
              {edit(back, "Edit contact details")}
            </div>
            <div className="b-co-review-row">
              <h2>
                <CustomerCopy>Billing address</CustomerCopy>
              </h2>
              <p>
                {billing.sameAsDelivery && (
                  <>
                    <span className="b-caption">
                      <CustomerCopy>Same as delivery address</CustomerCopy>
                    </span>
                    <br />
                  </>
                )}
                <bdi>
                  {billingLines(billing, delivery, fullName(customer))
                    .filter(Boolean)
                    .join(", ")}
                </bdi>
              </p>
              {edit(back, "Edit billing address")}
            </div>
          </section>
          {held ? (
            <div className="b-co-card" role="alert">
              {held.paymentStatus === "paid" ? (
                <StateNotice
                  state="PAID"
                  title={localize("This order is already paid")}
                  message={`Order ${reference(held)} from this visit is already paid.`}
                />
              ) : held.conflict === "previous_payment_open" ? (
                <StateNotice
                  state="HOSTED_REDIRECT"
                  title={stateCopy("HOSTED_REDIRECT").title}
                  message={`Order ${reference(held)} still has an open payment, so these changes can't be applied to it.`}
                  detail="Complete that payment, or wait until it ends, before paying for a changed order."
                />
              ) : (
                <StateNotice
                  state={paymentStateOf(held)}
                  {...stateCopy(paymentStateOf(held), held.paymentStatus)}
                />
              )}
              {paymentStateOf(held) === "HOSTED_REDIRECT" && held.url && (
                <a className="b-button b-co-cta" href={held.url}>
                  <CustomerCopy>CONTINUE PAYMENT</CustomerCopy>
                </a>
              )}
              <a className="b-button b-co-cta" href="/checkout/return">
                <CustomerCopy>
                  {held.paymentStatus === "paid"
                    ? "VIEW CONFIRMATION"
                    : "CHECK PAYMENT STATUS"}
                </CustomerCopy>
              </a>
            </div>
          ) : !quote ? (
            !quoteError && (
              <p className="b-shop-notice" role="status">
                <CustomerCopy>Preparing checkout…</CustomerCopy>
              </p>
            )
          ) : total == null ? (
            <p className="b-shop-notice" role="alert">
              <CustomerCopy>
                Your order can no longer be delivered as chosen. Please go back
                and review your delivery area.
              </CustomerCopy>
            </p>
          ) : (
            <form
              className="b-shop-form b-co-card b-co-payment"
              onSubmit={pay}
              aria-busy={locked}
            >
              <header>
                <h2>
                  <CustomerCopy>Payment</CustomerCopy>
                </h2>
                <CardMarks />
              </header>
              <p className="b-caption">
                <CustomerCopy>
                  Continue to Paymennt’s secure payment page to complete your
                  order.
                </CustomerCopy>
              </p>
              {savedCheckout()?.retryReady && (
                <p role="status">
                  <CustomerCopy>
                    Your previous payment attempt has ended. Your details are
                    saved. Review your order before starting a new secure
                    payment.
                  </CustomerCopy>
                </p>
              )}
              <label className="b-check">
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={locked}
                  onChange={(e) => setReviewedContext(e.target.checked ? reviewContext : null)}
                />
                <span>
                  <CustomerCopy>
                    I've reviewed my order, fulfillment details and total, and I
                    accept the
                  </CustomerCopy>{" "}
                  <a href="/terms">
                    <CustomerCopy>terms</CustomerCopy>
                  </a>
                  ,{" "}
                  <a href="/refund-policy">
                    <CustomerCopy>refund policy</CustomerCopy>
                  </a>{" "}
                  <CustomerCopy>and</CustomerCopy>{" "}
                  <a href="/privacy">
                    <CustomerCopy>privacy policy</CustomerCopy>
                  </a>
                  .
                </span>
              </label>
              {locked && (
                <div role="status" aria-live="polite">
                  <StateNotice
                    state={leaving ?? "PROCESSING"}
                    {...(leaving === "3DS_REDIRECT"
                      ? stateCopy("3DS_REDIRECT")
                      : leaving === "HELD_FOR_REVIEW"
                        ? stateCopy("HELD_FOR_REVIEW")
                        : {
                            title: "Processing your payment…",
                            message:
                              "Please don't close or refresh this page, or pay again.",
                          })}
                  />
                </div>
              )}
              {error && (
                <div role="alert">
                  {issue ? (
                    <StateNotice
                      state={issue}
                      {...stateCopy(issue)}
                      detail={issue === "DECLINED" ? error : undefined}
                    >
                      {issue === "HELD_FOR_REVIEW" && (
                        <>
                          {heldChecks < MAX_HELD_CHECKS ? (
                            <Button
                              type="button"
                              disabled={checkingPrevious}
                              onClick={() => setRecoveryRevision((n) => n + 1)}
                            >
                              <CustomerCopy>CHECK AGAIN</CustomerCopy>
                            </Button>
                          ) : (
                            <p>
                              <CustomerCopy>
                                Please check again in a moment, or contact us.
                              </CustomerCopy>
                            </p>
                          )}
                          <a className="b-link" href="/checkout/return">
                            <CustomerCopy>Check payment status</CustomerCopy>
                          </a>
                        </>
                      )}
                    </StateNotice>
                  ) : (
                    <p className="b-co-error">
                      <CustomerCopy>{error}</CustomerCopy>{" "}
                      <a className="b-link" href="/checkout/return">
                        <CustomerCopy>Check payment status</CustomerCopy>
                      </a>
                    </p>
                  )}
                </div>
              )}
              {issue !== "HELD_FOR_REVIEW" && (
                <Button
                  type="submit"
                  className="b-co-cta b-co-pay"
                  disabled={locked || !reviewed}
                >
                  {locked ? (
                    <>
                      <span className="b-co-spinner" aria-hidden />{" "}
                      <CustomerCopy>PROCESSING…</CustomerCopy>
                    </>
                  ) : (
                    <CustomerCopy>{`PAY ${formatAed(total)}`}</CustomerCopy>
                  )}
                </Button>
              )}
              <p className="b-co-assurance">
                <LockSimple aria-hidden weight="bold" />{" "}
                <CustomerCopy>
                  Your card details are entered on Paymennt and are never seen
                  or stored by 3L.
                </CustomerCopy>
              </p>
            </form>
          )}
        </div>
      </div>
    </ShopShell>
  );
}

// ── Confirmation ─────────────────────────────────────────────────────────

/**
 * Confirmation and 3DS return. The URL carries no authority: status always
 * comes from the server's reconciled record, which asks the provider directly.
 */
export function CheckoutReturn() {
  const { text: localize } = useCustomerLanguage();

  const [result, setResult] = useState<Status | null>(null);
  const [error, setError] = useState("");
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    async function poll() {
      try {
        // Storage can be unavailable or malformed. Neither proves a failed payment.
        let key: string | null = null;
        try {
          key = savedCheckout()?.key ?? null;
        } catch {
          /* storage access denied */
        }
        if (!key) {
          if (active) setSessionUnavailable(true);
          return;
        }
        const data = await post<Status>("/api/checkout/reconcile", {
          key,
        });
        if (!active) return;
        setResult(data);
        setError("");
        if (
          data.paymentStatus === "paid" &&
          PAID_STATES.includes(data.status)
        ) {
          cart.clear();
          try {
            clearCheckoutDraft();
          } catch {
            /* ignore */
          }
          return;
        }
        if (
          [
            "creating",
            "pending",
            "authorized",
            "pending_confirmation",
          ].includes(data.paymentStatus) &&
          !data.actionRequired &&
          attempts++ < 30
        )
          timer = setTimeout(poll, 4000);
      } catch (e) {
        if (
          active &&
          e &&
          typeof e === "object" &&
          "status" in e &&
          [400, 401, 403, 404, 410].includes(Number(e.status))
        ) {
          setSessionUnavailable(true);
          return;
        }
        if (active)
          setError(
            e instanceof Error ? e.message : "Unable to check your payment.",
          );
      }
    }
    void poll();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [revision]);

  if (sessionUnavailable)
    return (
      <ShopShell step={3} title={localize("Check your order")} bare>
        <div className="b-co-status">
          <h1>
            <CustomerCopy>Check your order</CustomerCopy>
          </h1>
          <div role="status" aria-live="polite">
            <p>
              <CustomerCopy>
                This browser cannot securely retrieve your previous checkout.
              </CustomerCopy>
            </p>
            <p>
              <CustomerCopy>
                This does not mean your payment failed. Please do not pay again
                to check its status.
              </CustomerCopy>
            </p>
            <p>
              <CustomerCopy>
                If you received a confirmation email, keep it for your records.
                Otherwise, contact 3L so we can help check your order securely.
              </CustomerCopy>
            </p>
          </div>
          <div className="b-shop-actions">
            <SupportLink />
          </div>
        </div>
      </ShopShell>
    );

  const state = result ? paymentStateOf(result) : null;
  if (
    result &&
    (state === "PAID" ||
      (result.paymentStatus === "paid" && result.fulfillmentPending))
  )
    return <Confirmation result={result} />;
  const belowMinimum =
    state === "FAILED" && result?.rejection === "minimum_quantity";
  const copy = belowMinimum
    ? {
        title: "Payment wasn't completed",
        message: "Minimum order: 6 pieces",
        detail: "Update items below the 6-piece minimum to continue.",
      }
    : state
      ? stateCopy(state, result?.paymentStatus)
      : error
        ? {
            title: "We couldn't load your payment",
            message: "Please check again in a moment, or contact us.",
          }
        : stateCopy("PROCESSING");
  return (
    <ShopShell step={3} title={localize(copy.title)} bare>
      <div className="b-co-status">
        <h1>
          <CustomerCopy>{copy.title}</CustomerCopy>
        </h1>
        <div role="status" aria-live="polite">
          <StateNotice
            state={state ?? (error ? "FAILED" : "PROCESSING")}
            message={copy.message}
            detail={copy.detail}
          />
        </div>
        {result && (
          <dl className="b-shop-receipt">
            <div>
              <dt>
                <CustomerCopy>Order number</CustomerCopy>
              </dt>
              <dd>
                <bdi>{reference(result)}</bdi>
              </dd>
            </div>
            <div>
              <dt>
                <CustomerCopy>Amount</CustomerCopy>
              </dt>
              <dd>
                <CustomerCopy>{formatAed(result.amountFils)}</CustomerCopy>
              </dd>
            </div>
          </dl>
        )}
        {error && (
          <p role="alert">
            <CustomerCopy>{error}</CustomerCopy>
          </p>
        )}
        <div className="b-shop-actions">
          {(state === "3DS_REDIRECT" || state === "HOSTED_REDIRECT") &&
            result?.url && (
              <a className="b-button b-co-cta" href={result.url}>
                <CustomerCopy>CONTINUE PAYMENT</CustomerCopy>
              </a>
            )}
          {belowMinimum ? (
            <a className="b-button b-co-cta" href="/cart">
              <CustomerCopy>Edit cart</CustomerCopy>
            </a>
          ) : (
            (state === "DECLINED" || state === "FAILED") && (
              <a className="b-button b-co-cta" href="/checkout?recover=1">
                <CustomerCopy>TRY AGAIN</CustomerCopy>
              </a>
            )
          )}
          {state === "READY" && (
            <a className="b-button b-co-cta" href="/checkout">
              <CustomerCopy>RETURN TO CHECKOUT</CustomerCopy>
            </a>
          )}
          {(state === "PROCESSING" ||
            state === "HELD_FOR_REVIEW" ||
            (!state && error)) && (
            <Button
              className="b-co-cta"
              onClick={() => setRevision((n) => n + 1)}
            >
              <CustomerCopy>CHECK AGAIN</CustomerCopy>
            </Button>
          )}
          <SupportLink orderId={result ? reference(result) : undefined} />
        </div>
      </div>
    </ShopShell>
  );
}

/** Secondary help route: Liza's support WhatsApp. Never required to order. */
function SupportLink({ orderId }: { orderId?: string }) {
  return (
    <WhatsAppCTA
      className="b-co-support"
      unavailable={() => (location.href = "/contact")}
      message={
        orderId
          ? `Hello 3L, I have a question about my order ${orderId}.`
          : "Hello 3L, I have a question about my order."
      }
    >
      <CustomerCopy>Contact Pastelerías 3L</CustomerCopy>
    </WhatsAppCTA>
  );
}

/** Shown only for an authoritative, reconciled PAID order (see paymentStateOf). */
function Confirmation({ result }: { result: Status }) {
  const { text: localize, language } = useCustomerLanguage();

  const s = result.summary;
  const name = s?.customerFirstName ?? firstName(s?.customerName);
  const progress =
    result.summary?.fulfillmentMethod === "pickup" && result.status === "Ready"
      ? 2
      : fulfilmentStep(result.status);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  if (result.fulfillmentPending)
    return (
      <ShopShell step={4} title={localize("Paid")} bare>
        <div className="b-co-status" role="status">
          <h1>
            <CustomerCopy>Paid</CustomerCopy> · <bdi>{reference(result)}</bdi>
          </h1>
          <p>
            <CustomerCopy>
              Payment verified. Fulfillment is pending confirmation by you and
              the 3L team. Please do not pay again.
            </CustomerCopy>
          </p>
          <p>
            <CustomerCopy>{formatAed(result.amountFils)}</CustomerCopy>
          </p>
          <SupportLink orderId={reference(result)} />
        </div>
      </ShopShell>
    );
  return (
    <ShopShell step={4} title={localize("Thank you")} bare>
      <div className="b-co-confirm">
        <header className="b-co-confirm-hero">
          <span className="b-co-confirm-mark" aria-hidden>
            <Check weight="bold" />
          </span>
          <h1 ref={heading} tabIndex={-1}>
            <CustomerCopy>Thank you</CustomerCopy>
            {name && (
              <>
                {language === "ar" ? "، " : ", "}
                <bdi>{name}</bdi>
              </>
            )}
          </h1>
          <p className="b-co-confirm-lede" role="status">
            <CustomerCopy>Your order is confirmed</CustomerCopy>
          </p>
          <dl className="b-co-confirm-keys">
            <div>
              <dt>
                <CustomerCopy>Order</CustomerCopy>
              </dt>
              <dd>
                <bdi>{reference(result)}</bdi>
              </dd>
            </div>
            <div>
              <dt>
                <CustomerCopy>Paid</CustomerCopy>
              </dt>
              <dd>
                <CustomerCopy>{formatAed(result.amountFils)}</CustomerCopy>
              </dd>
            </div>
          </dl>
        </header>

        <div className="b-co-confirm-grid">
          {s && (
            <section className="b-co-card" aria-labelledby="b-conf-order">
              <header>
                <h2 id="b-conf-order">
                  <CustomerCopy>Order</CustomerCopy>
                </h2>
              </header>
              <ul className="b-co-summary-items">
                {s.items.map((i) => (
                  <li key={lineKey(i)}>
                    <span className="b-co-thumb-wrap">
                      <Thumb productId={i.productId} name={i.name} />
                      <span className="b-co-thumb-qty" aria-hidden>
                        {i.quantity}
                      </span>
                    </span>
                    <span>
                      <strong>
                        <CustomerCopy>{i.name}</CustomerCopy>
                      </strong>
                      <CompositionDetails line={i} />
                      <span className="b-caption">
                        <CustomerCopy>Quantity</CustomerCopy> {i.quantity}
                      </span>
                    </span>
                    <span className="b-co-money">
                      <CustomerCopy>{formatAed(i.lineFils)}</CustomerCopy>
                    </span>
                  </li>
                ))}
              </ul>
              <Totals
                subtotal={s.subtotalFils}
                fulfillmentMethod={s.fulfillmentMethod}
                fee={s.feeFils}
                total={result.amountFils}
              />
            </section>
          )}
          {s?.pickup && (
            <section className="b-co-card">
              <h2>
                <CustomerCopy>Pickup</CustomerCopy>
              </h2>
              <p>
                <CustomerCopy>{business.tradingName}</CustomerCopy>
                <br />
                {business.address}
              </p>
              <p>
                <bdi>{longDate(s.pickup.pickupDate)}</bdi> ·{" "}
                <CustomerCopy>{s.pickup.preferredTime}</CustomerCopy>
              </p>
              <p>
                <CustomerCopy>
                  Your order will be ready for pickup at the selected date and
                  time.
                </CustomerCopy>
              </p>
            </section>
          )}
          {s?.delivery && (
            <section className="b-co-card" aria-labelledby="b-conf-delivery">
              <header>
                <h2 id="b-conf-delivery">
                  <CustomerCopy>Delivery</CustomerCopy>
                </h2>
              </header>
              <dl className="b-shop-receipt b-co-facts">
                {s.delivery.zoneName && (
                  <div>
                    <dt>
                      <CustomerCopy>Zone</CustomerCopy>
                    </dt>
                    <dd>
                      <bdi>{s.delivery.zoneName}</bdi>
                    </dd>
                  </div>
                )}
                <div>
                  <dt>
                    <CustomerCopy>Address</CustomerCopy>
                  </dt>
                  <dd>
                    <bdi>
                      {[
                        s.delivery.unit,
                        s.delivery.building,
                        s.delivery.address,
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </bdi>
                  </dd>
                </div>
                <div>
                  <dt>
                    <CustomerCopy>Date</CustomerCopy>
                  </dt>
                  <dd>
                    <bdi>{longDate(s.delivery.date)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt>
                    <CustomerCopy>Preferred time</CustomerCopy>
                  </dt>
                  <dd>
                    <CustomerCopy>{s.delivery.slot}</CustomerCopy>
                  </dd>
                </div>
              </dl>
            </section>
          )}
          <section className="b-co-card" aria-labelledby="b-conf-payment">
            <header>
              <h2 id="b-conf-payment">
                <CustomerCopy>Payment</CustomerCopy>
              </h2>
            </header>
            <dl className="b-shop-receipt b-co-facts">
              <div>
                <dt>
                  <CustomerCopy>Status</CustomerCopy>
                </dt>
                <dd className="b-co-paid">
                  <CustomerCopy>Paid</CustomerCopy>{" "}
                  <Check aria-label={localize("confirmed")} weight="bold" />
                </dd>
              </div>
              <div>
                <dt>
                  <CustomerCopy>Amount</CustomerCopy>
                </dt>
                <dd>
                  <CustomerCopy>{formatAed(result.amountFils)}</CustomerCopy>
                </dd>
              </div>
              <div>
                <dt>
                  <CustomerCopy>Method</CustomerCopy>
                </dt>
                <dd>
                  <CustomerCopy>Card</CustomerCopy>
                </dd>
              </div>
              <div>
                <dt>
                  <CustomerCopy>Reference</CustomerCopy>
                </dt>
                <dd>
                  <bdi>{reference(result)}</bdi>
                </dd>
              </div>
            </dl>
          </section>
          <section
            className="b-co-card b-co-next"
            aria-labelledby="b-conf-next"
          >
            <header>
              <h2 id="b-conf-next">
                <CustomerCopy>What happens next</CustomerCopy>
              </h2>
            </header>
            <ol className="b-co-timeline">
              {(s?.fulfillmentMethod === "pickup"
                ? ["Confirmed", "Preparing", "Ready for pickup", "Collected"]
                : FULFILMENT_STEPS
              ).map((label, i) => (
                <li
                  key={label}
                  className={
                    i < progress ? "done" : i === progress ? "current" : ""
                  }
                  aria-current={i === progress ? "step" : undefined}
                >
                  <span className="b-co-dot" aria-hidden>
                    {i <= progress ? <Check weight="bold" /> : i + 1}
                  </span>
                  <CustomerCopy>{label}</CustomerCopy>
                </li>
              ))}
            </ol>
            <p className="b-caption">
              <CustomerCopy>
                You don't need to message us — our team is preparing your order
                and will contact you if anything about the fulfillment needs
                confirming.
              </CustomerCopy>
            </p>
          </section>
        </div>
        <div className="b-shop-actions b-co-confirm-actions">
          <a className="b-button b-co-cta" href="/">
            <CustomerCopy>BACK TO 3L</CustomerCopy>
          </a>
          <SupportLink orderId={reference(result)} />
        </div>
      </div>
    </ShopShell>
  );
}
