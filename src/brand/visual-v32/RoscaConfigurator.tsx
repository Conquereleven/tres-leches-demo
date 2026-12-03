import { AllergenDisclosure } from "../AllergenDisclosure";
import { MediaPicture, selectedOptionMedia, selectedProductMedia } from "../media";
import "./rosca-experience.css";
import { useId, useState, type ReactNode } from "react";
import { cart, cartQuantityBounds, displayLinePrice, useCart, type CheckoutConfig } from "../cart";
import { useLanguage } from "../localization";
import { QuantityInput } from "../QuantityInput";
import { storefrontMoney } from "./ApprovedPurchaseSelector";
import {
  fillings, roscaLines, roscaNames, roscaSizes, roscaSku, toppings,
  roscaToppingFils, roscaVariant, type RoscaModifiers, type RoscaLine, type RoscaSize,
} from "../../../shared/rosca";

const experience = {
  en: { review: "Review your Rosca", hot: "Hot Chocolate", tradition: "Complete the tradition", none: "No toppings", photo: "Rosca de Reyes assortment" },
  es: { review: "Revisa tu Rosca", hot: "Chocolate caliente", tradition: "Completa la tradición", none: "Sin coberturas", photo: "Surtido de roscas de Reyes" },
  ar: { review: "راجع تفاصيل الروسكا", hot: "شوكولاتة ساخنة", tradition: "أكمل التقليد", none: "دون إضافات", photo: "تشكيلة روسكا دي رييس" },
};

function Choices({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="rosca-step"><legend>{title}</legend><div className="rosca-choices">{children}</div></fieldset>;
}

function Choice({ name, checked, onChange, children, multiple = false, disabled = false }: {
  name?: string; checked: boolean; onChange: () => void; children: ReactNode; multiple?: boolean; disabled?: boolean;
}) {
  return <label className="rosca-choice">
    <input type={multiple ? "checkbox" : "radio"} name={name} checked={checked} onChange={onChange} disabled={disabled} />
    <span className="rosca-choice-body">{children}</span>
  </label>;
}

const copy = {
  en: { line: "Rosca", size: "Size and servings", filling: "Filling", choose: "Choose a filling", toppings: "Toppings", quantity: "Quantity", total: "Total", add: "Add to cart", added: "Added to cart", unavailable: "Online ordering is unavailable for this selection." },
  es: { line: "Rosca", size: "Tamaño y porciones", filling: "Relleno", choose: "Elige un relleno", toppings: "Coberturas", quantity: "Cantidad", total: "Total", add: "Añadir al carrito", added: "Añadido al carrito", unavailable: "Esta opción no está disponible para pedidos en línea." },
  ar: { line: "روسكا", size: "الحجم والحصص", filling: "الحشوة", choose: "اختر الحشوة", toppings: "الإضافات", quantity: "الكمية", total: "المجموع", add: "أضف إلى السلة", added: "أُضيف إلى السلة", unavailable: "هذا الخيار غير متاح للطلب عبر الإنترنت." },
} as const;

const unavailableOption = { en: "Unavailable", es: "No disponible", ar: "غير متاح" };

export function RoscaConfigurator({ config, available, modifiersPublished, hotOptions, requestedSku }: {
  config: CheckoutConfig;
  available: ReadonlySet<string>;
  modifiersPublished: boolean;
  hotOptions: readonly string[];
  requestedSku: string | null;
}) {
  const { language } = useLanguage();
  const names = roscaNames[language];
  const t = copy[language];
  const cartLines = useCart();
  const id = useId();
  const canBuy = (kind: RoscaLine, option: RoscaSize) =>
    (kind !== "blackberry" || option !== "mono-portion") &&
    (kind === "classic" || modifiersPublished) && available.has(roscaSku(kind, option));
  const variant = requestedSku ? roscaVariant(requestedSku) : undefined;
  const requested = variant && canBuy(variant.line, variant.size) ? variant : undefined;
  const [line, setLine] = useState<RoscaLine | undefined>(requested?.line);
  const [size, setSize] = useState<RoscaSize>(requested?.size ?? "mono-portion");
  const [filling, setFilling] = useState<RoscaModifiers["filling"]>();
  const [selected, setSelected] = useState<RoscaModifiers["toppings"]>([]);
  const [quantity, setQuantity] = useState(1);
  const [validQuantity, setValidQuantity] = useState(true);
  const [added, setAdded] = useState(false);
  const kind = line ?? roscaLines.find(option => roscaSizes.some(size => canBuy(option, size))) ?? "classic";
  const sizes = roscaSizes.filter(option => kind !== "blackberry" || option !== "mono-portion");
  const currentSize = sizes.includes(size) && canBuy(kind, size) ? size : sizes.find(option => canBuy(kind, option));
  const sku = currentSize ? roscaSku(kind, currentSize) : undefined;
  const product = config.products.find(item => item.id === sku);
  const custom = !!product && modifiersPublished;
  const preparation = custom ? { ...(kind === "filled" && filling ? { filling } : {}), toppings: selected } : undefined;
  const pricedLine = { productId: sku ?? "", quantity, rosca: preparation };
  const total = product ? displayLinePrice(pricedLine, product.priceFils, config.packPricing) * quantity : NaN;
  const { max } = cartQuantityBounds(cartLines, pricedLine);
  const ready = config.enabled && !!product && validQuantity && quantity <= max &&
    Number.isSafeInteger(total) && total > 0 && (kind !== "filled" || !!filling);
  const money = (amount: number) => storefrontMoney(amount, language);

  const labels = experience[language];
  const photo = sku && selectedOptionMedia("rosca-de-reyes", "rosca-commercial", "", sku);
  const toppingText = preparation?.toppings.length ? preparation.toppings.map(item => names[item]).join(" · ") : labels.none;

  return <div className="rosca-experience">
    <div className="rosca-product">
      <figure className="rosca-product-photo">
        {photo && currentSize ? <MediaPicture key={sku} asset={photo} alt={`${names[kind]} · ${names[currentSize]}`} sizes="(max-width: 760px) 94vw, 480px" />
          : <img src="/brand/editorial/rosca-de-reyes.jpg" alt={labels.photo} loading="lazy" decoding="async" />}
      </figure>
      <form className="rosca-builder" data-rosca-configurator onChange={() => setAdded(false)}
        onSubmit={event => {
          event.preventDefault();
          if (!ready || !sku) return;
          cart.add(sku, quantity, undefined, undefined, undefined, preparation);
          setAdded(true);
        }}>
        <Choices title={t.line}>
          {roscaLines.map(option => <Choice key={option} name={id+"-type"} checked={kind === option}
            onChange={() => setLine(option)}>{names[option]}
            {!roscaSizes.some(size => canBuy(option, size)) && <small>{unavailableOption[language]}</small>}
          </Choice>)}
        </Choices>
        <Choices title={t.size}>
          {sizes.map(option => {
            const price = canBuy(kind, option) ? config.products.find(item => item.id === roscaSku(kind, option))?.priceFils : undefined;
            const [weight, servings] = names[option].split(" · ");
            return <Choice key={option} name={id+"-size"} checked={currentSize === option} disabled={price === undefined} onChange={() => setSize(option)}>
              <strong>{weight}</strong>{servings && <small>{servings}</small>}
              <small>{price === undefined ? unavailableOption[language] : money(price)}</small>
            </Choice>;
          })}
        </Choices>
        {kind === "filled" && <Choices title={t.filling}>
          {fillings.map(option => <Choice key={option} name={id+"-filling"} checked={custom && filling === option} disabled={!custom}
            onChange={() => setFilling(option)}>{names[option]}</Choice>)}
        </Choices>}
        <Choices title={custom ? t.toppings : `${t.toppings} · ${unavailableOption[language]}`}>
          {toppings.map(option => <Choice key={option} multiple checked={custom && selected.includes(option)} disabled={!custom}
            onChange={() => setSelected(previous => toppings.filter(item =>
              item === option ? !previous.includes(item) : previous.includes(item)))}>{names[option]}</Choice>)}
        </Choices>
        <div className="rosca-review">
          <h2>{labels.review}</h2>
          <div className="rosca-review-details" aria-live="polite">
            <strong>{names[kind]}{currentSize && ` · ${names[currentSize]}`}</strong>
            {!product && <p>{t.unavailable}</p>}
            {custom && kind === "filled" && <p>{filling ? names[filling] : t.choose}</p>}
            <p>{toppingText} · +{money(roscaToppingFils[preparation?.toppings.length ?? 0]!)}</p>
          </div>
          <AllergenDisclosure sku={sku ?? roscaSku(kind, size)} modifiers={preparation} />
          <div className="rosca-buy-row">
            <label>{t.quantity}
              <QuantityInput label={t.quantity} value={quantity} min={1} max={max}
                onChange={setQuantity} onDraftValidityChange={setValidQuantity} showMaximum={false} />
            </label>
            <output aria-live="polite">{t.total} · {Number.isSafeInteger(total) ? money(total) : "—"}</output>
            <button type="submit" className="v32-new-action" disabled={!ready}>{t.add}</button>
          </div>
          <p role="status">{added ? t.added : ""}</p>
        </div>
      </form>
    </div>
    <HotChocolate config={config} options={hotOptions} />
  </div>;
}

function HotChocolate({ config, options }: { config: CheckoutConfig; options: readonly string[] }) {
  const { language } = useLanguage();
  const t = copy[language];
  const labels = experience[language];
  const sizes = language === "ar" ? ["٥٠٠ مل", "١ لتر"] : language === "es" ? ["500 ml", "1 litro"] : ["500 ml", "1 litre"];
  const id = useId();
  const lines = useCart();
  const [selection, setSelection] = useState("hot-chocolate-500-ml");
  const [quantity, setQuantity] = useState(1);
  const [valid, setValid] = useState(true);
  const [added, setAdded] = useState(false);
  const products = ["hot-chocolate-500-ml", "hot-chocolate-1-litre"].map((sku, index) => {
    const product = options.includes(sku) && config.products.find(item => item.id === sku);
    return { id: sku, size: sizes[index], price: product ? product.priceFils : undefined };
  });
  const selected = products.find(product => product.id === selection && product.price !== undefined) ??
    products.find(product => product.price !== undefined);
  const total = selected?.price === undefined ? NaN : selected.price * quantity;
  const { max } = cartQuantityBounds(lines, { productId: selected?.id ?? "", quantity });
  const ready = config.enabled && valid && quantity <= max && Number.isSafeInteger(total) && total > 0;
  const photo = (selected && selectedOptionMedia("hot-chocolate", "hot-chocolate", "", selected.id)) ??
    selectedProductMedia("hot-chocolate", "hot-chocolate", "");
  const money = (amount: number) => storefrontMoney(amount, language);

  return <section className="rosca-chocolate" aria-labelledby={id}>
    <div className="rosca-chocolate-intro">
      <p>{labels.tradition}</p>
      <h2 id={id}>{labels.hot}</h2>
      {photo && <MediaPicture key={photo.sourceId} asset={photo} alt={labels.hot} sizes="320px" />}
    </div>
    <form onChange={() => setAdded(false)} onSubmit={event => {
      event.preventDefault();
      if (!ready || !selected) return;
      cart.add(selected.id, quantity);
      setAdded(true);
    }}>
      <Choices title={language === "ar" ? "الحجم" : language === "es" ? "Tamaño" : "Size"}>
        {products.map(product => <Choice key={product.id} name={id+"-size"} checked={selected?.id === product.id}
          disabled={product.price === undefined} onChange={() => setSelection(product.id)}>
          <strong>{product.size}</strong><small>{product.price === undefined ? unavailableOption[language] : money(product.price)}</small>
        </Choice>)}
      </Choices>
      <AllergenDisclosure sku={selected?.id ?? selection} />
      <div className="rosca-buy-row">
        <label>{t.quantity}
          <QuantityInput label={t.quantity} value={quantity} min={1} max={max}
            onChange={setQuantity} onDraftValidityChange={setValid} showMaximum={false} />
        </label>
        <output aria-live="polite">{t.total} · {Number.isSafeInteger(total) ? money(total) : "—"}</output>
        <button type="submit" className="v32-new-action" disabled={!ready}>{t.add}</button>
      </div>
      <p role="status">{added ? t.added : ""}</p>
    </form>
  </section>;
}
