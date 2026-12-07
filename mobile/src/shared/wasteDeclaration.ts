export const wasteCategories = [
  {
    code: "Bio",
    name: "Biodegradable Waste",
    description: "Food scraps, leaves, garden waste",
    items: [
      "Food scraps",
      "Fruit and vegetable peels",
      "Leaves",
      "Grass clippings",
      "Small branches",
    ],
  },
  {
    code: "Recyc",
    name: "Recyclable Waste",
    description: "Clean paper, plastic, glass, metal",
    items: ["Paper", "Cardboard", "Plastic bottles", "Glass bottles and jars", "Metal cans"],
  },
  {
    code: "Resid",
    name: "Residual Waste",
    description: "Soiled or non-recyclable waste",
    items: [
      "Used diapers",
      "Sanitary pads",
      "Soiled tissues",
      "Sachets and wrappers",
      "Non-recyclable packaging",
    ],
  },
  {
    code: "Spec",
    name: "Special Waste",
    description: "Batteries, chemicals, e-waste, medicines",
    items: [
      "Batteries",
      "Light bulbs",
      "Electronic waste",
      "Expired medicines",
      "Paint and chemical containers",
    ],
  },
] as const;

export type WasteCategoryCode = (typeof wasteCategories)[number]["code"];
export type WasteSelections = Partial<Record<WasteCategoryCode, string[]>>;
export type WasteOtherDescriptions = Partial<Record<WasteCategoryCode, string>>;
export type WasteItemQuantities = Partial<Record<WasteCategoryCode, Record<string, string>>>;
export type DeclaredWasteItem = { category: WasteCategoryCode; item: string; quantity: number };
export const otherWasteOption = "Others";
export const otherWasteMaxLength = 120;

export function declarationRemarks(
  categories: WasteCategoryCode[],
  selections: WasteSelections,
  remarks: string,
  otherDescriptions: WasteOtherDescriptions = {},
  quantities?: WasteItemQuantities,
) {
  const declared: DeclaredWasteItem[] = [];
  const details = wasteCategories
    .filter((category) => categories.includes(category.code))
    .map((category) => {
      const items = selections[category.code] || [];
      const selected: string[] = category.items.filter((item) => items.includes(item));
      if (items.includes(otherWasteOption)) {
        const specified = (otherDescriptions[category.code] || "").trim().replace(/\s+/g, " ");
        if (!specified) throw new Error(`Please specify the other waste for ${category.name}.`);
        if (specified.length > otherWasteMaxLength)
          throw new Error(
            `Keep the other waste description for ${category.name} to ${otherWasteMaxLength} characters.`,
          );
        selected.push(`${otherWasteOption}: ${specified}`);
      }
      if (!selected.length)
        throw new Error(`Select at least one specific item for ${category.name}.`);
      if (quantities) {
        selected.forEach((item) => {
          const key = item.startsWith(`${otherWasteOption}: `) ? otherWasteOption : item;
          const raw = quantities[category.code]?.[key] || "";
          const quantity = Number(raw);
          if (!/^\d+$/.test(raw) || !Number.isSafeInteger(quantity) || quantity <= 0)
            throw new Error(`Enter a whole number greater than zero for ${item}.`);
          declared.push({ category: category.code, item, quantity });
        });
      }
      return `${category.name}: ${selected.join(", ")}`;
    });
  if (quantities)
    return JSON.stringify({ ecobarangay_declaration: 1, items: declared, remarks: remarks.trim() });
  return [...details, ...(remarks.trim() ? [`Additional remarks: ${remarks.trim()}`] : [])].join(
    "\n",
  );
}

export function readDeclaration(raw: string | null | undefined): {
  items: DeclaredWasteItem[];
  remarks: string;
} | null {
  if (!raw?.trim().startsWith("{")) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || !("ecobarangay_declaration" in value)) return null;
  const data = value as { ecobarangay_declaration: unknown; items?: unknown; remarks?: unknown };
  if (
    data.ecobarangay_declaration !== 1 ||
    !Array.isArray(data.items) ||
    !data.items.length ||
    data.items.length > 24 ||
    typeof data.remarks !== "string"
  )
    throw new Error("Invalid declared waste item details.");
  const items: DeclaredWasteItem[] = [];
  const seen = new Set<string>();
  for (const entry of data.items as unknown[]) {
    if (!entry || typeof entry !== "object") throw new Error("Invalid declared waste item.");
    const row = entry as { category?: unknown; item?: unknown; quantity?: unknown };
    const category = wasteCategories.find((c) => c.code === row.category);
    if (
      !category ||
      typeof row.item !== "string" ||
      typeof row.quantity !== "number" ||
      !Number.isSafeInteger(row.quantity) ||
      row.quantity <= 0
    )
      throw new Error("Declared quantities must be whole numbers greater than zero.");
    const known = (category.items as readonly string[]).includes(row.item);
    const other =
      row.item.startsWith("Others: ") &&
      row.item.slice(8).trim().length > 0 &&
      row.item.slice(8).length <= otherWasteMaxLength;
    const key = `${category.code}:${row.item}`;
    if ((!known && !other) || seen.has(key))
      throw new Error("Invalid or duplicate declared waste item.");
    seen.add(key);
    items.push({ category: category.code, item: row.item, quantity: row.quantity });
  }
  return { items, remarks: data.remarks };
}

export function validateDeclarationPayload(remarks: string, categories: string[]) {
  const details = readDeclaration(remarks);
  if (
    details &&
    (details.items.some((item) => !categories.includes(item.category)) ||
      categories.some((category) => !details.items.some((item) => item.category === category)))
  )
    throw new Error("Declared items must belong to the selected waste categories.");
}
export function declarationText(raw: string | null | undefined): string {
  try {
    const data = readDeclaration(raw);
    if (!data) return raw || "";
    const rows = wasteCategories
      .filter((c) => data.items.some((i) => i.category === c.code))
      .map(
        (c) =>
          `${c.name}:\n${data.items
            .filter((i) => i.category === c.code)
            .map((i) => `${i.item} — ${i.quantity} ${i.quantity === 1 ? "item" : "items"}`)
            .join("\n")}`,
      );
    return [...rows, ...(data.remarks ? [`Additional remarks: ${data.remarks}`] : [])].join("\n");
  } catch {
    return "Declared item details could not be read. Refresh or contact the barangay.";
  }
}
