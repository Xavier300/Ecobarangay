export type ServiceArea = { zone: string };

export const standardZones = ["Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5", "Zone 6"];

const defaultZoneColors: Record<string, string> = {
  "Zone 1": "#4ade80",
  "Zone 2": "#60a5fa",
  "Zone 3": "#fbbf24",
  "Zone 4": "#c084fc",
  "Zone 5": "#fb7185",
  "Zone 6": "#2dd4bf",
};

// Official schedule colors are saved in notes.color. Accept only hex colors,
// matching the web color picker; older/malformed notes use a stable fallback.
export function zoneColor(zone: string, notes?: string | null): string {
  if (notes) {
    try {
      const metadata: unknown = JSON.parse(notes);
      if (metadata && typeof metadata === "object" && "color" in metadata) {
        const color = metadata.color;
        if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) return color;
        if (typeof color === "string" && /^#[0-9a-f]{3}$/i.test(color))
          return `#${color
            .slice(1)
            .split("")
            .map((digit) => digit + digit)
            .join("")}`;
      }
    } catch {
      /* Legacy notes can be plain text. */
    }
  }
  return defaultZoneColors[canonicalServiceZone(zone)] || "#94a3b8";
}

export function zoneColorName(zone: string, notes?: string | null): string {
  const color = zoneColor(zone, notes).toLowerCase();
  const names: Record<string, string> = {
    "#4ade80": "Green",
    "#22c55e": "Green",
    "#60a5fa": "Blue",
    "#3b82f6": "Blue",
    "#fbbf24": "Amber",
    "#c084fc": "Purple",
    "#8b5cf6": "Purple",
    "#fb7185": "Rose",
    "#2dd4bf": "Teal",
    "#f59e0b": "Orange",
    "#ef4444": "Red",
  };
  return names[color] || `Custom (${color})`;
}

// Same initial zones used by the web portals while service areas load.
export const defaultServiceAreas: ServiceArea[] = standardZones.map((zone) => ({ zone }));

export function canonicalServiceZone(value: string) {
  const raw = value.trim();
  const match = /^(?:zone\s*|z\s*)?([a-f]|[1-6])$/i.exec(raw);
  if (!match) return raw;
  const number = /^[1-6]$/.test(match[1])
    ? Number(match[1])
    : match[1].toLowerCase().charCodeAt(0) - 96;
  return `Zone ${number}`;
}

export function normalizeServiceAreas(areas: ServiceArea[]) {
  const normalized = new Map<string, ServiceArea>();
  for (const area of [...defaultServiceAreas, ...areas]) {
    const zone = canonicalServiceZone(area.zone);
    if (!standardZones.includes(zone)) continue;
    normalized.set(zone, { zone });
  }
  return [...normalized.values()].sort(
    (left, right) => standardZones.indexOf(left.zone) - standardZones.indexOf(right.zone),
  );
}
