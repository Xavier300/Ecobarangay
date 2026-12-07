export const MOBILE_ROLES = ["resident", "collector", "admin", "official"] as const;
export type MobileRole = (typeof MOBILE_ROLES)[number];

export function trustedRole(rows: { role: string }[] | null | undefined): MobileRole {
  if (!rows || rows.length !== 1 || !MOBILE_ROLES.includes(rows[0].role as MobileRole)) {
    throw new Error(
      "Your account role could not be verified. Please contact the barangay administrator.",
    );
  }
  return rows[0].role as MobileRole;
}

export function destinationForRole(role: MobileRole | null) {
  if (role === "resident") return "/resident" as const;
  if (role === "collector") return "/collector" as const;
  if (role === "admin" || role === "official") return "/web-portal" as const;
  return null;
}
