/**
 * Who can do what in the dashboard. This is the server's copy of the
 * "What each role can do" card on the Team page: keep the two in step.
 *
 * Owner: everything, including program rules, card design, tap keys, staff,
 * going live or pausing, and who manages the business.
 * Manager: customers, campaigns, manual adjustments, analytics and settings.
 * Anything not on the manager line is owner-only. Offers count as campaigns,
 * since campaigns can already hand out offers of their own.
 */
export type Role = "owner" | "manager";

export type Permission =
  | "customers" // customer profiles, manual adjustments, one-off messages
  | "campaigns" // automations, broadcasts, time-limited offers, AI copy
  | "analytics"
  | "settings" // business profile and messaging limits
  | "status" // go live, pause, resume
  | "program" // stamp card rules
  | "card" // card design
  | "tapKeys"
  | "staff" // staff members and their PINs
  | "team"; // adding and removing managers

const ALLOWED: Record<Permission, readonly Role[]> = {
  customers: ["owner", "manager"],
  campaigns: ["owner", "manager"],
  analytics: ["owner", "manager"],
  settings: ["owner", "manager"],
  status: ["owner"],
  program: ["owner"],
  card: ["owner"],
  tapKeys: ["owner"],
  staff: ["owner"],
  team: ["owner"],
};

/** The roles allowed to do something. */
export function rolesFor(permission: Permission): readonly Role[] {
  return ALLOWED[permission];
}

export function can(role: Role, permission: Permission): boolean {
  return ALLOWED[permission].includes(role);
}
