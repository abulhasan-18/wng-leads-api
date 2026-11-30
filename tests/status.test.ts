import { describe, expect, it } from "vitest";
import { validateStatusTransition } from "@/lib/status";

describe("validateStatusTransition", () => {
  it("allows valid forward workflow transitions", () => {
    expect(validateStatusTransition("new", "contacted")).toEqual({ allowed: true });
    expect(validateStatusTransition("new", "qualified")).toEqual({ allowed: true });
    expect(validateStatusTransition("new", "closed_lost")).toEqual({ allowed: true });
    expect(validateStatusTransition("contacted", "qualified")).toEqual({ allowed: true });
    expect(validateStatusTransition("contacted", "closed_won")).toEqual({ allowed: true });
    expect(validateStatusTransition("qualified", "closed_won")).toEqual({ allowed: true });
    expect(validateStatusTransition("qualified", "closed_lost")).toEqual({ allowed: true });
  });

  it("allows re-engaging a closed_lost lead back to contacted", () => {
    expect(validateStatusTransition("closed_lost", "contacted")).toEqual({
      allowed: true,
    });
  });

  it("treats keeping the same status as valid (idempotent PATCH with note)", () => {
    expect(validateStatusTransition("contacted", "contacted")).toEqual({
      allowed: true,
    });
  });

  it("blocks invalid shortcuts, regressions, and changes out of closed_won", () => {
    expect(validateStatusTransition("new", "closed_won")).toEqual({
      allowed: false,
      allowedTargets: ["contacted", "qualified", "closed_lost"],
    });
    expect(validateStatusTransition("qualified", "new").allowed).toBe(false);
    expect(validateStatusTransition("contacted", "new").allowed).toBe(false);
    expect(validateStatusTransition("closed_won", "closed_lost")).toEqual({
      allowed: false,
      allowedTargets: [],
    });
    expect(validateStatusTransition("closed_won", "contacted").allowed).toBe(false);
  });
});
