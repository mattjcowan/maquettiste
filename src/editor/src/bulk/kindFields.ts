// The plain-value members of each element kind, generated from schemas/v1 (scripts/gen-kind-fields.mjs, `npm run gen`).
import data from "./kindFields.json";

export interface KindField {
  name: string;
  /** text, number, boolean, choice (one of `values`) or ref (an element id). */
  type: "text" | "number" | "boolean" | "choice" | "ref";
  values?: string[];
}

export interface KindShape {
  tags: boolean;
  stereotypes: boolean;
  fields: KindField[];
}

export const KIND_FIELDS: Readonly<Record<string, KindShape>> = data as Record<string, KindShape>;
