import type { WasteCategoryCode } from "../shared/wasteDeclaration";

// Educational subdivisions only. Both residual groups use the existing Resid
// code; this catalog never writes or changes submission classifications.
export const awarenessCategories = [
  {
    id: "bio",
    code: "Bio",
    title: "Biodegradables",
    icon: "leaf",
    darkColor: "#a7eac0",
    lightColor: "#27784a",
    belongs: "Food scraps, fruit and vegetable peels, leaves and garden trimmings.",
    prepare:
      "Keep food waste in a separate covered container. Set aside suitable plant scraps and dry leaves for composting.",
    exclude:
      "Plastic packaging, sanitary waste, chemicals and pet waste. Not all food scraps are suitable for a home compost bin.",
  },
  {
    id: "recyclable",
    code: "Recyc",
    title: "Recyclables",
    icon: "recycle",
    darkColor: "#a5d5ff",
    lightColor: "#2362a0",
    belongs:
      "Clean paper and cardboard, plastic bottles, metal cans, and intact glass bottles or jars accepted locally.",
    prepare:
      "Empty containers, rinse only when needed and keep materials dry. Separate by material and confirm local acceptance.",
    exclude: "Food-soiled paper, diapers, sanitary pads, bulbs, batteries and chemical containers.",
  },
  {
    id: "recovery",
    code: "Resid",
    title: "Residuals with Potential for Recycling",
    icon: "recovery",
    darkColor: "#d9b8ff",
    lightColor: "#7541a8",
    belongs:
      "Clean flexible plastic bags, pouches, sachets, textiles and rubber that a confirmed recovery program accepts.",
    prepare:
      "Keep clean and dry, separate from regular recyclables, and ask the Barangay/LGU whether a recovery program accepts them.",
    exclude:
      "Soiled wrappers, sanitary waste and hazardous materials. Recovery potential does not guarantee local recycling.",
  },
  {
    id: "disposal",
    code: "Resid",
    title: "Residuals for Disposal",
    icon: "trash",
    darkColor: "#d2d9d5",
    lightColor: "#53645b",
    belongs:
      "Used diapers, sanitary pads, soiled tissues, and non-recoverable or contaminated packaging.",
    prepare:
      "Secure in a closed bag or container. Keep separate from compostables and clean recyclables; follow authorized collection instructions.",
    exclude: "Batteries, bulbs, electronics, medicines, chemicals and loose sharp objects.",
  },
  {
    id: "special",
    code: "Spec",
    title: "Special Wastes",
    icon: "warning",
    darkColor: "#ffc281",
    lightColor: "#a94c09",
    belongs:
      "Batteries, bulbs, electronics, expired medicines, paint or chemical containers, bulky items and construction debris requiring separate arrangements.",
    prepare:
      "Keep separate and out of children's reach. Retain product labels and ask the Barangay/LGU or appropriate authority for authorized handling.",
    exclude:
      "Do not mix with routine household collection, burn, pour into drains, dismantle electronics or mix chemicals.",
  },
] as const satisfies readonly {
  id: string;
  code: WasteCategoryCode;
  title: string;
  icon: string;
  darkColor: string;
  lightColor: string;
  belongs: string;
  prepare: string;
  exclude: string;
}[];

export type AwarenessCategoryId = (typeof awarenessCategories)[number]["id"];
type WasteItem = {
  name: string;
  category: AwarenessCategoryId;
  aliases: readonly string[];
  preparation: string;
  warning?: string;
};
export const wasteItems: readonly WasteItem[] = [
  {
    name: "Food scraps",
    category: "bio",
    aliases: ["kitchen waste", "food waste", "leftovers", "fruit peels", "vegetable peels"],
    preparation:
      "Separate from packaging and keep in a covered food-waste container. Fruit and vegetable scraps can go into a suitable home compost bin.",
    warning: "Keep meat, fish, dairy and oily leftovers out of a beginner backyard compost bin.",
  },
  {
    name: "Leaves",
    category: "bio",
    aliases: ["leaf", "garden waste", "grass clippings"],
    preparation:
      "Separate from litter. Dry leaves can be mixed with suitable fruit and vegetable scraps for composting.",
  },
  {
    name: "Plastic bottles",
    category: "recyclable",
    aliases: ["plastic bottle", "pet bottle", "water bottle", "plastik"],
    preparation:
      "Empty and rinse if needed; keep dry. Confirm accepted plastics and cap instructions with the local collector.",
    warning: "Bottles that held chemicals need special guidance, even when empty.",
  },
  {
    name: "Sachets",
    category: "recovery",
    aliases: ["sachet", "sachett", "sachhet", "pouch", "wrappers", "flexible packaging"],
    preparation:
      "Separate clean, dry sachets only for a confirmed recovery program. If none accepts them, follow local residual-disposal instructions.",
    warning:
      "Do not assume sachets belong with ordinary recyclables; soiled wrappers are residuals for disposal.",
  },
  {
    name: "Cardboard",
    category: "recyclable",
    aliases: ["carton", "card board", "cardbord", "boxes", "paper"],
    preparation:
      "Flatten clean cardboard and keep it dry. Separate heavily food-soiled, waxed or coated pieces and confirm local acceptance.",
  },
  {
    name: "Glass bottles",
    category: "recyclable",
    aliases: ["glass bottle", "bote", "glass jar", "jars"],
    preparation:
      "Empty intact bottles or jars and store securely. Ask whether the local recycler accepts that glass type.",
    warning: "Broken glass and light bulbs require separate precautions.",
  },
  {
    name: "Aluminum cans",
    category: "recyclable",
    aliases: ["aluminium", "aluminum", "can", "cans", "tin can", "metal cans"],
    preparation: "Empty, rinse if needed and keep dry. Avoid exposed sharp edges.",
    warning: "Do not puncture pressurized spray cans; ask the Barangay/LGU about special handling.",
  },
  {
    name: "Batteries",
    category: "special",
    aliases: ["battery", "battary", "batery", "batterys", "lithium", "button cell"],
    preparation:
      "Store intact batteries separately in a dry place away from children and metal objects. Ask the Barangay/LGU or an authorized handler about disposal.",
    warning:
      "Do not open, crush or burn. Avoid handling leaking, swollen or hot batteries; seek qualified assistance.",
  },
  {
    name: "Light bulbs",
    category: "special",
    aliases: ["bulb", "lightbulb", "fluorescent", "cfl", "led bulb"],
    preparation:
      "Keep bulbs intact in protective packaging, separate from bottle glass. Ask local authorities about accepted bulb disposal.",
    warning:
      "Some bulbs contain mercury. Do not break them; if broken, keep people away and seek official cleanup guidance.",
  },
  {
    name: "Mobile phones",
    category: "special",
    aliases: [
      "phone",
      "cellphone",
      "cell phone",
      "electronics",
      "electronic waste",
      "e waste",
      "ewaste",
      "charger",
    ],
    preparation:
      "Keep electronics dry and intact. Ask the Barangay/LGU or an authorized e-waste handler about collection.",
    warning:
      "Do not dismantle devices or remove built-in batteries. Keep damaged or swollen devices away from ordinary waste.",
  },
  {
    name: "Diapers",
    category: "disposal",
    aliases: ["diaper", "nappy", "nappies", "used diapers"],
    preparation:
      "Secure used diapers in a closed bag and follow local residual collection instructions.",
    warning: "Do not place in recycling or home compost.",
  },
  {
    name: "Sanitary pads",
    category: "disposal",
    aliases: ["sanitary pad", "pads", "napkin", "sanitary napkins"],
    preparation: "Wrap used pads and secure them with residual waste in a closed bag.",
    warning: "Keep separate from recyclables and compostables.",
  },
  {
    name: "Broken glass",
    category: "disposal",
    aliases: ["glass shards", "shards", "broken bottle"],
    preparation:
      "For ordinary household glass, use a rigid puncture-resistant container, label it as sharp waste and confirm the collector's instructions.",
    warning:
      "Do not touch shards with bare hands or put loose glass in bags. Broken bulbs or chemically contaminated glass need special guidance.",
  },
  {
    name: "Paint containers",
    category: "special",
    aliases: ["paint can", "paint cans", "paint", "chemical containers", "thinner"],
    preparation:
      "Keep tightly closed in the original labeled container, separate from other waste. Ask the Barangay/LGU or environmental authority about disposal.",
    warning:
      "Do not rinse chemicals into drains, mix leftovers or burn containers. Empty containers may still hold hazardous residue.",
  },
  {
    name: "Expired medicines",
    category: "special",
    aliases: ["medicine", "medicines", "medication", "tablets", "expired drugs"],
    preparation:
      "Keep securely stored away from children and pets. Ask a pharmacist, local health office or Barangay about authorized disposal.",
    warning:
      "Do not share unused medicines or pour them into drains; follow local health-authority advice.",
  },
  {
    name: "Construction debris",
    category: "special",
    aliases: ["rubble", "cement", "concrete", "renovation", "building waste"],
    preparation:
      "Keep debris separate and arrange authorized handling through the Barangay/LGU before placing it out.",
    warning:
      "Do not dump into canals or vacant lots. Avoid disturbing unknown, dusty or potentially hazardous building materials.",
  },
];

export function normalizeWasteQuery(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
export function searchWasteItems(query: string) {
  const normalized = normalizeWasteQuery(query);
  if (!normalized) return [];
  const terms = normalized.split(/\s+/);
  return wasteItems.filter((item) =>
    [item.name, ...item.aliases].some((value) => {
      const text = normalizeWasteQuery(value);
      return terms.every((term) => text.includes(term));
    }),
  );
}

export const weeklyTips = [
  {
    title: "Keep recyclables clean and dry.",
    detail:
      "Empty containers and remove food residue before storing them with materials accepted locally.",
  },
  {
    title: "Give food waste its own container.",
    detail: "A covered container helps keep food scraps separate from dry recyclables.",
  },
  {
    title: "Recovery starts with separation.",
    detail: "Set aside clean sachets only when a confirmed local recovery program accepts them.",
  },
  {
    title: "Check the schedule before setting waste out.",
    detail: "Follow your zone's authorized collection day, time and accepted waste types.",
  },
  {
    title: "Keep special waste out of ordinary bags.",
    detail:
      "Store batteries, bulbs and electronics separately; ask local authorities about disposal.",
  },
  {
    title: "Start composting with plant scraps.",
    detail:
      "Mix fruit and vegetable scraps with dry leaves. Keep meat, dairy, oils and pet waste out.",
  },
  {
    title: "Protect people collecting your waste.",
    detail:
      "Keep sharp household glass in a rigid, labeled container and confirm local handling instructions.",
  },
  {
    title: "Report from a safe distance.",
    detail: "Record a location without confronting anyone or entering private property.",
  },
] as const;

// Monday midnight in Philippine time; no network, random selection or storage.
export function weeklyTip(date = new Date()) {
  const mondayEpoch = Date.UTC(1970, 0, 5);
  const week = Math.floor((date.getTime() + 8 * 60 * 60 * 1000 - mondayEpoch) / (7 * 86400000));
  const index = Number.isFinite(week)
    ? ((week % weeklyTips.length) + weeklyTips.length) % weeklyTips.length
    : 0;
  return weeklyTips[index];
}

export const householdGuides = [
  {
    id: "home",
    title: "How to Segregate at Home",
    icon: "guide",
    steps: [
      "Label separate containers for food waste, clean recyclables, residuals and special waste.",
      "Keep food scraps covered; keep dry recyclables free from food contamination.",
      "Separate clean recovery-potential materials only for a program that accepts them.",
      "Secure sanitary and other residual waste. Keep special waste separate and follow product labels and local advice.",
    ],
  },
  {
    id: "collection",
    title: "Before Collection",
    icon: "schedule",
    steps: [
      "Check your zone's collection day, time and accepted waste types.",
      "Prepare the existing Self-Compliance form where required; a form does not confirm pickup.",
      "Secure bags or containers so waste cannot spill. Keep sharp household glass in a rigid, labeled container and confirm handling instructions.",
      "Set waste out only at authorized times and points. Ask the Barangay about special or bulky waste first.",
    ],
  },
  {
    id: "compost",
    title: "Home Composting Basics",
    icon: "leaf",
    steps: [
      "Start with fruit and vegetable scraps, dry leaves and small untreated garden trimmings.",
      "Mix moist plant scraps with dry leaves; keep the mix damp rather than soaked and allow air circulation.",
      "Keep meat, fish, dairy, oils, pet waste, plastics and chemically treated materials out of a beginner backyard bin.",
      "Choose a suitable space and ask local environmental staff for help if pests or persistent odors develop.",
    ],
  },
] as const;

export const specialGuides = [
  {
    title: "Batteries",
    detail:
      "Store intact batteries dry, separately from metal objects and away from children. Do not open, crush or burn. For leaking, swollen or hot batteries, avoid handling and seek qualified assistance.",
  },
  {
    title: "Light bulbs",
    detail:
      "Protect intact bulbs from breakage and keep them separate from bottle glass. Some contain mercury. For a broken bulb, keep people away and seek official cleanup advice rather than treating it as ordinary shards.",
  },
  {
    title: "Electronic waste",
    detail:
      "Keep devices dry and intact. Do not dismantle them or remove built-in batteries. Damaged batteries require qualified handling; ask for an authorized e-waste disposal option.",
  },
  {
    title: "Expired medicines",
    detail:
      "Keep medicines securely stored away from children and pets. Do not share them. Ask a pharmacist or local health office about authorized disposal rather than putting medicines in drains.",
  },
  {
    title: "Construction debris",
    detail:
      "Keep debris separate and arrange authorized collection with the Barangay/LGU. Do not dump in canals or vacant lots. Avoid disturbing dusty, unknown or potentially hazardous materials.",
  },
] as const;

export const lawSources = {
  solidWaste: {
    title: "RA 9003 · Solid Waste Management Act",
    url: "https://lawphil.net/statutes/repacts/ra2001/ra_9003_2001.html",
  },
  cleanWater: {
    title: "RA 9275 · Philippine Clean Water Act",
    url: "https://lawphil.net/statutes/repacts/ra2004/ra_9275_2004.html",
  },
  amendment: {
    title: "RA 11898 · EPR amendment",
    url: "https://lawphil.net/statutes/repacts/ra2022/ra_11898_2022.html",
  },
} as const;

export const legalGuides = [
  {
    title: "Littering or dumping in public places",
    activity: "Throwing waste on roads, sidewalks, parks or in canals is prohibited.",
    basis: "RA 9003 · Sections 48(1) and 49(a)",
    penalty:
      "Original base penalty upon conviction: ₱300–₱1,000, or 1–15 days of community service, or both.",
    source: "solidWaste",
  },
  {
    title: "Dumping or burying waste in flood-prone areas",
    activity:
      "Open dumping or burying biodegradable or non-biodegradable waste in flood-prone areas is prohibited.",
    basis: "RA 9003 · Sections 48(6) and 49(c)",
    penalty:
      "Original base penalty upon conviction: ₱1,000–₱3,000, or imprisonment of 15 days–6 months, or both.",
    source: "solidWaste",
  },
  {
    title: "Bulk dumping outside authorized facilities",
    activity:
      "Transporting and dumping collected waste in bulk outside designated facilities is prohibited.",
    basis: "RA 9003 · Sections 48(13) and 49(e)",
    penalty:
      "Original base penalty upon conviction: ₱10,000–₱200,000, or imprisonment of 30 days–3 years, or both.",
    source: "solidWaste",
  },
  {
    title: "Protect canals, rivers and coastal waters",
    activity:
      "Depositing materials in or beside water bodies that may cause pollution or obstruct flow is prohibited under the Clean Water Act.",
    basis: "RA 9275 · Section 27(a)",
    penalty:
      "Penalties depend on the violation and applicable enforcement rules. Ask the LGU or DENR for the current assessment; no current fine is quoted here.",
    source: "cleanWater",
  },
] as const;

export const legalQualification =
  "The RA 9003 amounts shown are original statutory base penalties, not today's assessed fines. Section 49 requires increases of at least 10% every three years. The EPR amendment adds separate enterprise obligations and penalties. Verify current rules, applicable offenses and local ordinances with your Barangay/LGU.";
export const guidanceReminder =
  "Check with your Barangay/LGU for current disposal guidelines and regulations.";
export const safeReportingSteps = [
  "Stay in a safe public area and do not enter private property.",
  "Take photos only when safe and lawful; avoid capturing unrelated people unnecessarily.",
  "Record the incident location without approaching dangerous waste.",
  "Do not confront suspected offenders. For immediate danger, contact appropriate local emergency authorities.",
] as const;
