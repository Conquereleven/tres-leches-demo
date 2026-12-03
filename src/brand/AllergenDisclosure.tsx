import { allergenNames, selectionAllergens } from "../../shared/rosca-allergens";
import { roscaVariant, type RoscaModifiers } from "../../shared/rosca";
import { useLanguage } from "./localization";
import { localizedKey } from "./locales/engine";
import "./allergen-disclosure.css";

export function AllergenDisclosure({ sku, modifiers, precaution = true }: {
  sku: string; modifiers?: RoscaModifiers; precaution?: boolean;
}) {
  const { language } = useLanguage();
  const allergens = selectionAllergens(sku, modifiers);
  if (!allergens) return null;
  const t = (key: string) => localizedKey(`menu:allergens_${key}`, language);
  const pending = roscaVariant(sku)?.line === "filled" && !modifiers?.filling;
  return <div className="b-allergen-disclosure" data-allergen-sku={sku} aria-live="polite" aria-atomic="true">
    <strong>{t("title")}</strong>
    <p>{t("contains")}: {allergens.map(item => allergenNames[language][item]).join(language === "ar" ? "، " : ", ")}.</p>
    {pending && <p>{t("pending")}</p>}
    {precaution && <p>{t("precaution")}</p>}
  </div>;
}
