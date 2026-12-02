import { useId, useState } from "react";
import { cart, cartQuantityBounds, displayLinePrice, useCart, type CheckoutConfig } from "../cart";
import { useLanguage } from "../localization";
import { QuantityInput } from "../QuantityInput";
import { storefrontMoney } from "./ApprovedPurchaseSelector";
import {
  fillings, roscaLines, roscaNames, roscaSizes, roscaSku, toppings,
  roscaToppingFils, type RoscaModifiers, type RoscaLine, type RoscaSize,
} from "../../../shared/rosca";

const copy = {
  en: { line: "Rosca", size: "Size and servings", filling: "Filling", choose: "Choose a filling", toppings: "Toppings", quantity: "Quantity", total: "Total", add: "Add to cart", added: "Added to cart", unavailable: "Online ordering is unavailable for this selection." },
  es: { line: "Rosca", size: "Tamaño y porciones", filling: "Relleno", choose: "Elige un relleno", toppings: "Coberturas", quantity: "Cantidad", total: "Total", add: "Añadir al carrito", added: "Añadido al carrito", unavailable: "Esta opción no está disponible para pedidos en línea." },
  ar: { line: "روسكا", size: "الحجم والحصص", filling: "الحشوة", choose: "اختر الحشوة", toppings: "الإضافات", quantity: "الكمية", total: "المجموع", add: "أضف إلى السلة", added: "أُضيف إلى السلة", unavailable: "هذا الخيار غير متاح للطلب عبر الإنترنت." },
} as const;

export function RoscaConfigurator({ config, available }: {
  config: CheckoutConfig;
  available: ReadonlySet<string>;
}) {
  const { language } = useLanguage();
  const names = roscaNames[language];
  const t = copy[language];
  const cartLines = useCart();
  const id = useId();
  const [line, setLine] = useState<RoscaLine>("classic");
  const [size, setSize] = useState<RoscaSize>("mono-portion");
  const [filling, setFilling] = useState<RoscaModifiers["filling"]>();
  const [selected, setSelected] = useState<RoscaModifiers["toppings"]>([]);
  const [quantity, setQuantity] = useState(1);
  const [validQuantity, setValidQuantity] = useState(true);
  const [added, setAdded] = useState(false);
  const sizesFor = (kind: RoscaLine) => roscaSizes.filter(option =>
    !(kind === "blackberry" && option === "mono-portion") && available.has(roscaSku(kind, option)));
  const types = roscaLines.filter(kind => sizesFor(kind).length);
  const kind = types.includes(line) ? line : types[0];
  if (!kind) return <p role="status">{t.unavailable}</p>;
  const sizes = sizesFor(kind);
  const currentSize = sizes.includes(size) ? size : sizes[0]!;
  const sku = roscaSku(kind, currentSize);
  const product = config.products.find(item => item.id === sku);
  const preparation = { ...(kind === "filled" && filling ? { filling } : {}), toppings: selected };
  const cartLine = { productId: sku, quantity, rosca: preparation };
  const pricedLine = kind === "filled" && !filling
    ? { ...cartLine, rosca: { ...preparation, filling: fillings[0] } }
    : cartLine;
  const unit = displayLinePrice(pricedLine, product?.priceFils ?? 0, config.packPricing);
  const total = unit * quantity;
  const { max } = cartQuantityBounds(cartLines, cartLine);
  const ready = config.enabled && !!product && validQuantity && quantity <= max &&
    Number.isSafeInteger(total) && total > 0 && (kind !== "filled" || !!filling);
  const money = (amount: number) => storefrontMoney(amount, language);

  return <form className="v32-rosca-configurator" data-rosca-configurator onChange={() => setAdded(false)}
    onSubmit={event => {
      event.preventDefault();
      if (!ready) return;
      cart.add(sku, quantity, undefined, undefined, undefined, preparation);
      setAdded(true);
    }}>
    <fieldset>
      <legend>{t.line}</legend>
      {types.map(option => <label key={option}>
        <input type="radio" name="rosca-line" value={option} checked={kind === option}
          onChange={() => setLine(option)} />{names[option]}
      </label>)}
    </fieldset>
    <div><label htmlFor={id + "-size"}>{t.size}</label>
      <select id={id + "-size"} value={currentSize} onChange={event => setSize(event.target.value as RoscaSize)}>
        {sizes.map(option => <option key={option} value={option}>{names[option]}</option>)}
      </select>
    </div>
    {kind === "filled" && <div><label htmlFor={id + "-filling"}>{t.filling}</label>
      <select id={id + "-filling"} required value={filling ?? ""} onChange={event => setFilling((event.target.value || undefined) as RoscaModifiers["filling"])}>
        <option value="">{t.choose}</option>
        {fillings.map(option => <option key={option} value={option}>{names[option]}</option>)}
      </select>
    </div>}
    <fieldset>
      <legend>{t.toppings} · +{money(roscaToppingFils[selected.length]!)}</legend>
      {toppings.map(option => <label key={option}>
        <input type="checkbox" value={option} checked={selected.includes(option)}
          onChange={event => {
            const checked = event.target.checked;
            setSelected(previous => toppings.filter(topping => topping === option ? checked : previous.includes(topping)));
          }} />{names[option]}
      </label>)}
    </fieldset>
    <div className="v32-rosca-submit">
      <QuantityInput label={t.quantity} value={quantity} min={1} max={max}
        onChange={setQuantity} onDraftValidityChange={setValidQuantity} showMaximum={false} />
      <output aria-live="polite">{t.total} · {Number.isSafeInteger(total) ? money(total) : "—"}</output>
      <button type="submit" className="v32-new-action" disabled={!ready}>{t.add}</button>
      <span role="status">{added ? t.added : ""}</span>
    </div>
  </form>;
}
