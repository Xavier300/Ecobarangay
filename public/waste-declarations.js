// Generated from mobile/src/shared/wasteDeclaration.ts; run npm run sync:schedules.
(function(root) { const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.otherWasteMaxLength = exports.otherWasteOption = exports.wasteCategories = void 0;
exports.declarationRemarks = declarationRemarks;
exports.readDeclaration = readDeclaration;
exports.validateDeclarationPayload = validateDeclarationPayload;
exports.declarationText = declarationText;
exports.wasteCategories = [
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
];
exports.otherWasteOption = "Others";
exports.otherWasteMaxLength = 120;
function declarationRemarks(categories, selections, remarks, otherDescriptions = {}, quantities) {
    const declared = [];
    const details = exports.wasteCategories
        .filter((category) => categories.includes(category.code))
        .map((category) => {
        const items = selections[category.code] || [];
        const selected = category.items.filter((item) => items.includes(item));
        if (items.includes(exports.otherWasteOption)) {
            const specified = (otherDescriptions[category.code] || "").trim().replace(/\s+/g, " ");
            if (!specified)
                throw new Error(`Please specify the other waste for ${category.name}.`);
            if (specified.length > exports.otherWasteMaxLength)
                throw new Error(`Keep the other waste description for ${category.name} to ${exports.otherWasteMaxLength} characters.`);
            selected.push(`${exports.otherWasteOption}: ${specified}`);
        }
        if (!selected.length)
            throw new Error(`Select at least one specific item for ${category.name}.`);
        if (quantities) {
            selected.forEach((item) => {
                const key = item.startsWith(`${exports.otherWasteOption}: `) ? exports.otherWasteOption : item;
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
    return [...details, ...(remarks.trim() ? [`Additional remarks: ${remarks.trim()}`] : [])].join("\n");
}
function readDeclaration(raw) {
    if (!raw?.trim().startsWith("{"))
        return null;
    let value;
    try {
        value = JSON.parse(raw);
    }
    catch {
        return null;
    }
    if (!value || typeof value !== "object" || !("ecobarangay_declaration" in value))
        return null;
    const data = value;
    if (data.ecobarangay_declaration !== 1 ||
        !Array.isArray(data.items) ||
        !data.items.length ||
        data.items.length > 24 ||
        typeof data.remarks !== "string")
        throw new Error("Invalid declared waste item details.");
    const items = [];
    const seen = new Set();
    for (const entry of data.items) {
        if (!entry || typeof entry !== "object")
            throw new Error("Invalid declared waste item.");
        const row = entry;
        const category = exports.wasteCategories.find((c) => c.code === row.category);
        if (!category ||
            typeof row.item !== "string" ||
            typeof row.quantity !== "number" ||
            !Number.isSafeInteger(row.quantity) ||
            row.quantity <= 0)
            throw new Error("Declared quantities must be whole numbers greater than zero.");
        const known = category.items.includes(row.item);
        const other = row.item.startsWith("Others: ") &&
            row.item.slice(8).trim().length > 0 &&
            row.item.slice(8).length <= exports.otherWasteMaxLength;
        const key = `${category.code}:${row.item}`;
        if ((!known && !other) || seen.has(key))
            throw new Error("Invalid or duplicate declared waste item.");
        seen.add(key);
        items.push({ category: category.code, item: row.item, quantity: row.quantity });
    }
    return { items, remarks: data.remarks };
}
function validateDeclarationPayload(remarks, categories) {
    const details = readDeclaration(remarks);
    if (details &&
        (details.items.some((item) => !categories.includes(item.category)) ||
            categories.some((category) => !details.items.some((item) => item.category === category))))
        throw new Error("Declared items must belong to the selected waste categories.");
}
function declarationText(raw) {
    try {
        const data = readDeclaration(raw);
        if (!data)
            return raw || "";
        const rows = exports.wasteCategories
            .filter((c) => data.items.some((i) => i.category === c.code))
            .map((c) => `${c.name}:\n${data.items
            .filter((i) => i.category === c.code)
            .map((i) => `${i.item} — ${i.quantity} ${i.quantity === 1 ? "item" : "items"}`)
            .join("\n")}`);
        return [...rows, ...(data.remarks ? [`Additional remarks: ${data.remarks}`] : [])].join("\n");
    }
    catch {
        return "Declared item details could not be read. Refresh or contact the barangay.";
    }
}

root.EBWasteDeclarations = exports;
})(typeof window === "undefined" ? globalThis : window);
