import { describe, expect, it } from "vitest";
import { normalizeCanadianPhone } from "@/lib/phone";

describe("normalizeCanadianPhone", () => {
  it("normalizes common Canadian phone formats to E.164", () => {
    const cases = [
      "(416) 555-0199",
      "416.555.0199",
      "416 555 0199",
      "4165550199",
      "1-416-555-0199",
      "1 (416) 555-0199",
      "+1 (416) 555-0199",
      "+14165550199",
    ];

    for (const input of cases) {
      expect(normalizeCanadianPhone(input)).toEqual({
        ok: true,
        e164: "+14165550199",
      });
    }
  });

  it("supports GTA area codes such as 905, 647, 437, 289", () => {
    expect(normalizeCanadianPhone("905-555-0123")).toEqual({
      ok: true,
      e164: "+19055550123",
    });
    expect(normalizeCanadianPhone("+1 647 555 0142")).toEqual({
      ok: true,
      e164: "+16475550142",
    });
  });

  it("rejects empty strings, extensions, international numbers, and invalid lengths", () => {
    expect(normalizeCanadianPhone("   ").ok).toBe(false);
    expect(normalizeCanadianPhone("416-555-0199 ext 204").ok).toBe(false);
    expect(normalizeCanadianPhone("+44 20 7946 0958").ok).toBe(false);
    expect(normalizeCanadianPhone("555-0199").ok).toBe(false);
    expect(normalizeCanadianPhone("2-416-555-0199").ok).toBe(false);
    expect(normalizeCanadianPhone("111-555-0199").ok).toBe(false);
    expect(normalizeCanadianPhone("011-555-0199").ok).toBe(false);
  });
});
