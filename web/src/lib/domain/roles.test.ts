import { describe, expect, it } from "vitest";
import { can, rolesFor } from "./roles";
import type { Permission } from "./roles";

const MANAGER_CAN: Permission[] = ["customers", "campaigns", "analytics", "settings"];
const OWNER_ONLY: Permission[] = ["status", "program", "card", "tapKeys", "staff", "team"];

describe("roles", () => {
  it("lets an owner do everything", () => {
    for (const permission of [...MANAGER_CAN, ...OWNER_ONLY]) expect(can("owner", permission)).toBe(true);
  });

  it("lets a manager handle customers, campaigns, analytics and settings, as the Team page promises", () => {
    for (const permission of MANAGER_CAN) expect(can("manager", permission)).toBe(true);
  });

  it("keeps program rules, card design, tap keys, staff, go live and the team owner-only", () => {
    for (const permission of OWNER_ONLY) {
      expect(can("manager", permission)).toBe(false);
      expect(rolesFor(permission)).toEqual(["owner"]);
    }
  });
});
