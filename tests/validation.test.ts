import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "@/lib/pagination";
import {
  createLeadSchema,
  listLeadsQuerySchema,
  patchLeadSchema,
} from "@/lib/validation";

describe("validation schemas", () => {
  it("normalizes messy createLead inputs and enforces initial status 'new'", () => {
    const res = createLeadSchema.safeParse({
      name: "  Priya Sharma  ",
      phone: "(905) 555-0144",
      email: "  PRIYA@Example.com ",
      source: "  Website ",
      budget: "850,000",
      looking_for: "  3-bed detached in Brampton  ",
      notes: "",
      status: "closed_won",
    });

    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data).toEqual({
        name: "Priya Sharma",
        phone: "+19055550144",
        email: "priya@example.com",
        source: "website",
        budget: 850000,
        looking_for: "3-bed detached in Brampton",
        notes: null,
        status: "new",
      });
    }
  });

  it("treats empty email string as null while rejecting invalid emails", () => {
    const emptyEmail = createLeadSchema.safeParse({
      name: "Alex Chen",
      phone: "416-555-0188",
      email: "   ",
      source: "instagram",
    });
    expect(emptyEmail.success).toBe(true);
    if (emptyEmail.success) {
      expect(emptyEmail.data.email).toBeNull();
    }

    const badEmail = createLeadSchema.safeParse({
      name: "Alex Chen",
      phone: "416-555-0188",
      email: "not-an-email",
      source: "instagram",
    });
    expect(badEmail.success).toBe(false);
  });

  it("rejects negative budget and unknown sources", () => {
    const res = createLeadSchema.safeParse({
      name: "Alex Chen",
      phone: "416-555-0188",
      source: "tiktok",
      budget: -500,
    });
    expect(res.success).toBe(false);
  });

  it("validates patchLeadSchema rules", () => {
    expect(patchLeadSchema.safeParse({}).success).toBe(false);
    expect(
      patchLeadSchema.safeParse({ note: "a", notes: "b" }).success
    ).toBe(false);
    expect(patchLeadSchema.safeParse({ note: "   " }).success).toBe(false);

    const valid = patchLeadSchema.safeParse({
      status: "Contacted",
      note: " Left voicemail ",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data).toEqual({
        status: "contacted",
        note: "Left voicemail",
      });
    }
  });

  it("validates listLeadsQuerySchema and rejects simultaneous page + cursor", () => {
    expect(listLeadsQuerySchema.safeParse({ limit: "150" }).success).toBe(false);
    expect(
      listLeadsQuerySchema.safeParse({ page: "1", cursor: "abc" }).success
    ).toBe(false);

    const ok = listLeadsQuerySchema.safeParse({
      status: "NEW",
      source: "Referral",
      limit: "25",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data).toEqual({
        status: "new",
        source: "referral",
        limit: 25,
      });
    }
  });

  it("roundtrips pagination cursors and rejects tampered cursors", () => {
    const cursor = {
      created_at: "2026-11-30T10:00:00.000Z",
      id: "550e8400-e29b-41d4-a716-446655440000",
    };
    const encoded = encodeCursor(cursor);
    expect(decodeCursor(encoded)).toEqual(cursor);
    expect(decodeCursor("not-valid-base64!")).toBeNull();
  });
});
