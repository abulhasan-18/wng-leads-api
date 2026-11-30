import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeadRow } from "@/lib/types";

interface NoteRecord {
  id: string;
  lead_id: string;
  content: string;
  created_at: string;
}

class InMemorySupabase {
  leads: LeadRow[] = [];
  notes: NoteRecord[] = [];
  private tick = 0;

  private nextIso(): string {
    this.tick += 1;
    return new Date(Date.UTC(2026, 10, 30, 12, 0, this.tick)).toISOString();
  }

  from(table: "leads" | "lead_notes") {
    return new QueryBuilder(this, table);
  }

  _insertLead(payload: Record<string, unknown>) {
    const now = this.nextIso();
    const row: LeadRow = {
      id: crypto.randomUUID(),
      name: payload.name as string,
      phone: payload.phone as string,
      email: (payload.email as string | null) ?? null,
      source: payload.source as LeadRow["source"],
      budget: (payload.budget as number | null) ?? null,
      looking_for: (payload.looking_for as string | null) ?? null,
      status: (payload.status as LeadRow["status"]) ?? "new",
      created_at: now,
      updated_at: now,
    };
    this.leads.push(row);
    return { ...row };
  }

  _insertNote(payload: { lead_id: string; content: string }) {
    const note: NoteRecord = {
      id: crypto.randomUUID(),
      lead_id: payload.lead_id,
      content: payload.content,
      created_at: this.nextIso(),
    };
    this.notes.push(note);
    return { ...note };
  }
}

class QueryBuilder {
  private filters: Array<(row: Record<string, unknown>) => boolean> = [];
  private orClause: string | null = null;
  private orders: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeSlice: [number, number] | null = null;
  private selectClause = "*";
  private wantCount = false;
  private mode: "select" | "insert" | "update" = "select";
  private insertPayload: Record<string, unknown> | null = null;
  private updatePayload: Record<string, unknown> | null = null;

  constructor(
    private db: InMemorySupabase,
    private table: "leads" | "lead_notes"
  ) {}

  select(columns: string, opts?: { count?: "exact" }) {
    this.selectClause = columns;
    if (opts?.count === "exact") this.wantCount = true;
    return this;
  }

  insert(payload: Record<string, unknown>) {
    this.mode = "insert";
    this.insertPayload = payload;
    return this;
  }

  update(payload: Record<string, unknown>) {
    this.mode = "update";
    this.updatePayload = payload;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  or(expr: string) {
    this.orClause = expr;
    return this;
  }

  order(column: string, opts?: { ascending?: boolean }) {
    this.orders.push({ column, ascending: opts?.ascending ?? true });
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeSlice = [from, to];
    return this;
  }

  async single() {
    const res = await this.execute();
    if (res.error) return { data: null, error: res.error };
    const arr = Array.isArray(res.data) ? res.data : [res.data];
    if (arr.length === 0) {
      return { data: null, error: { message: "No rows" } };
    }
    return { data: arr[0], error: null };
  }

  async maybeSingle() {
    const res = await this.execute();
    if (res.error) return { data: null, error: res.error };
    const arr = Array.isArray(res.data) ? res.data : [res.data];
    return { data: arr[0] ?? null, error: null };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: Awaited<ReturnType<QueryBuilder["execute"]>>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ) {
    return this.execute().then(onfulfilled, onrejected);
  }

  private attachNotes(row: LeadRow): LeadRow {
    if (!this.selectClause.includes("lead_notes(")) return { ...row };
    return {
      ...row,
      lead_notes: this.db.notes
        .filter((n) => n.lead_id === row.id)
        .map(({ id, content, created_at }) => ({ id, content, created_at })),
    };
  }

  private matchesCursor(row: LeadRow): boolean {
    if (!this.orClause) return true;
    const match = this.orClause.match(
      /^created_at\.lt\.([^,]+),and\(created_at\.eq\.([^,]+),id\.lt\.([^)]+)\)$/
    );
    if (!match) return true;
    const [, cTime, , cId] = match;
    if (row.created_at < cTime) return true;
    if (row.created_at === cTime && row.id < cId) return true;
    return false;
  }

  private async execute(): Promise<{
    data: unknown;
    error: { code?: string; message: string } | null;
    count: number | null;
  }> {
    if (this.mode === "insert" && this.insertPayload) {
      if (this.table === "leads") {
        const dup = this.db.leads.find((l) => l.phone === this.insertPayload!.phone);
        if (dup) {
          return {
            data: null,
            error: { code: "23505", message: "duplicate key value violates unique constraint" },
            count: null,
          };
        }
        const inserted = this.db._insertLead(this.insertPayload);
        return { data: inserted, error: null, count: null };
      } else {
        const inserted = this.db._insertNote(
          this.insertPayload as { lead_id: string; content: string }
        );
        return { data: inserted, error: null, count: null };
      }
    }

    if (this.mode === "update" && this.updatePayload) {
      for (const lead of this.db.leads) {
        const rec = lead as unknown as Record<string, unknown>;
        if (this.filters.every((fn) => fn(rec))) {
          Object.assign(lead, this.updatePayload);
        }
      }
      return { data: [], error: null, count: null };
    }

    // Select
    if (this.table === "lead_notes") {
      const rows = this.db.notes.filter((n) =>
        this.filters.every((fn) => fn(n as unknown as Record<string, unknown>))
      );
      return { data: rows, error: null, count: this.wantCount ? rows.length : null };
    }

    // Count before cursor filter (matches Supabase exact count on filtered set)
    let baseRows = this.db.leads.filter((l) =>
      this.filters.every((fn) => fn(l as unknown as Record<string, unknown>))
    );
    const totalCount = baseRows.length;

    baseRows = baseRows.filter((l) => this.matchesCursor(l));

    for (let i = this.orders.length - 1; i >= 0; i--) {
      const { column, ascending } = this.orders[i];
      baseRows.sort((a, b) => {
        const av = String((a as unknown as Record<string, unknown>)[column] ?? "");
        const bv = String((b as unknown as Record<string, unknown>)[column] ?? "");
        const cmp = av.localeCompare(bv);
        return ascending ? cmp : -cmp;
      });
    }

    if (this.rangeSlice) {
      const [from, to] = this.rangeSlice;
      baseRows = baseRows.slice(from, to + 1);
    } else if (this.limitCount !== null) {
      baseRows = baseRows.slice(0, this.limitCount);
    }

    return {
      data: baseRows.map((r) => this.attachNotes(r)),
      error: null,
      count: this.wantCount ? totalCount : null,
    };
  }
}

let mockDb: InMemorySupabase;

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => mockDb,
}));

import { GET as listRoute, POST as createRoute } from "@/app/api/leads/route";
import { GET as getOneRoute, PATCH as patchRoute } from "@/app/api/leads/[id]/route";

const TEST_API_KEY = "test-secret-api-key";

function makeRequest(
  url: string,
  opts: { method?: string; apiKey?: string | null; body?: unknown; rawBody?: string } = {}
) {
  const headers = new Headers();
  if (opts.apiKey !== null) {
    headers.set("x-api-key", opts.apiKey ?? TEST_API_KEY);
  }
  if (opts.body !== undefined || opts.rawBody !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(url, {
    method: opts.method ?? "GET",
    headers,
    body:
      opts.rawBody !== undefined
        ? opts.rawBody
        : opts.body !== undefined
          ? JSON.stringify(opts.body)
          : undefined,
  });
}

describe("Leads API route handlers", () => {
  beforeEach(() => {
    process.env.API_KEY = TEST_API_KEY;
    mockDb = new InMemorySupabase();
  });

  it("rejects missing or invalid x-api-key across all endpoints with 401", async () => {
    const idCtx = { params: Promise.resolve({ id: crypto.randomUUID() }) };

    const r1 = await createRoute(
      makeRequest("http://localhost/api/leads", { method: "POST", apiKey: null, body: {} })
    );
    const r2 = await listRoute(
      makeRequest("http://localhost/api/leads", { apiKey: "wrong-key" })
    );
    const r3 = await getOneRoute(
      makeRequest("http://localhost/api/leads/1", { apiKey: null }),
      idCtx
    );
    const r4 = await patchRoute(
      makeRequest("http://localhost/api/leads/1", { method: "PATCH", apiKey: "bad", body: {} }),
      idCtx
    );

    for (const res of [r1, r2, r3, r4]) {
      expect(res.status).toBe(401);
      const json = await res.json();
      expect(json.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("creates a lead, normalizes Canadian phone, and blocks duplicates with 409", async () => {
    const createRes = await createRoute(
      makeRequest("http://localhost/api/leads", {
        method: "POST",
        body: {
          name: "Sarah Jenkins",
          phone: "(416) 555-0199",
          email: "SARAH@Example.COM",
          source: "website",
          budget: 950000,
          looking_for: "3-bed detached in Brampton",
          notes: "Asked for Saturday showing",
        },
      })
    );

    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    expect(created.data.phone).toBe("+14165550199");
    expect(created.data.email).toBe("sarah@example.com");
    expect(created.data.status).toBe("new");
    expect(created.data.notes).toHaveLength(1);
    expect(created.data.notes[0].content).toBe("Asked for Saturday showing");

    // Duplicate by different phone formatting
    const dupPhoneRes = await createRoute(
      makeRequest("http://localhost/api/leads", {
        method: "POST",
        body: {
          name: "Sarah J.",
          phone: "1-416-555-0199",
          source: "facebook",
        },
      })
    );
    expect(dupPhoneRes.status).toBe(409);
    const dupPhoneJson = await dupPhoneRes.json();
    expect(dupPhoneJson.error.code).toBe("DUPLICATE_LEAD");
    expect(dupPhoneJson.error.details.existing_lead.id).toBe(created.data.id);

    // Duplicate by email with different phone
    const dupEmailRes = await createRoute(
      makeRequest("http://localhost/api/leads", {
        method: "POST",
        body: {
          name: "Sarah Jenkins",
          phone: "647-555-0199",
          email: "sarah@example.com",
          source: "referral",
        },
      })
    );
    expect(dupEmailRes.status).toBe(409);
  });

  it("returns 400 on malformed JSON and validation errors", async () => {
    const badJson = await createRoute(
      makeRequest("http://localhost/api/leads", {
        method: "POST",
        rawBody: "{bad json",
      })
    );
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error.code).toBe("INVALID_JSON");

    const badFields = await createRoute(
      makeRequest("http://localhost/api/leads", {
        method: "POST",
        body: { name: "", phone: "123", source: "unknown" },
      })
    );
    expect(badFields.status).toBe(400);
    const errJson = await badFields.json();
    expect(errJson.error.code).toBe("VALIDATION_ERROR");
    expect(errJson.error.details.phone).toBeDefined();
    expect(errJson.error.details.source).toBeDefined();
  });

  it("lists leads with status/source filters and both cursor and page pagination", async () => {
    const inputs = [
      { name: "Lead 1", phone: "416-555-0101", source: "website" },
      { name: "Lead 2", phone: "416-555-0102", source: "instagram" },
      { name: "Lead 3", phone: "416-555-0103", source: "website" },
      { name: "Lead 4", phone: "416-555-0104", source: "website" },
    ];
    for (const body of inputs) {
      await createRoute(
        makeRequest("http://localhost/api/leads", { method: "POST", body })
      );
    }

    // Cursor page 1 (limit=2, source=website -> 3 total)
    const page1 = await listRoute(
      makeRequest("http://localhost/api/leads?source=website&limit=2")
    );
    expect(page1.status).toBe(200);
    const p1Json = await page1.json();
    expect(p1Json.data).toHaveLength(2);
    expect(p1Json.data[0].name).toBe("Lead 4");
    expect(p1Json.data[1].name).toBe("Lead 3");
    expect(p1Json.pagination.mode).toBe("cursor");
    expect(p1Json.pagination.total).toBe(3);
    expect(p1Json.pagination.has_more).toBe(true);
    expect(typeof p1Json.pagination.next_cursor).toBe("string");

    // Cursor page 2
    const page2 = await listRoute(
      makeRequest(
        `http://localhost/api/leads?source=website&limit=2&cursor=${encodeURIComponent(p1Json.pagination.next_cursor)}`
      )
    );
    const p2Json = await page2.json();
    expect(p2Json.data).toHaveLength(1);
    expect(p2Json.data[0].name).toBe("Lead 1");
    expect(p2Json.pagination.has_more).toBe(false);
    expect(p2Json.pagination.next_cursor).toBeNull();

    // Offset pagination
    const offsetRes = await listRoute(
      makeRequest("http://localhost/api/leads?page=2&limit=2")
    );
    const offsetJson = await offsetRes.json();
    expect(offsetJson.pagination).toEqual({
      mode: "offset",
      page: 2,
      limit: 2,
      total: 4,
      total_pages: 2,
      has_more: false,
    });
    expect(offsetJson.data).toHaveLength(2);
  });

  it("handles GET /api/leads/:id and PATCH status transitions + note appending", async () => {
    const createRes = await createRoute(
      makeRequest("http://localhost/api/leads", {
        method: "POST",
        body: { name: "Marcus Bell", phone: "905-555-0177", source: "phone" },
      })
    );
    const { data: lead } = await createRes.json();

    // Invalid UUID -> 400
    const badId = await getOneRoute(
      makeRequest("http://localhost/api/leads/not-a-uuid"),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badId.status).toBe(400);

    // Non-existent UUID -> 404
    const missingId = crypto.randomUUID();
    const notFound = await getOneRoute(
      makeRequest(`http://localhost/api/leads/${missingId}`),
      { params: Promise.resolve({ id: missingId }) }
    );
    expect(notFound.status).toBe(404);

    // Disallowed shortcut new -> closed_won => 422
    const invalidTransition = await patchRoute(
      makeRequest(`http://localhost/api/leads/${lead.id}`, {
        method: "PATCH",
        body: { status: "closed_won" },
      }),
      { params: Promise.resolve({ id: lead.id }) }
    );
    expect(invalidTransition.status).toBe(422);
    const invalidJson = await invalidTransition.json();
    expect(invalidJson.error.code).toBe("INVALID_STATUS_TRANSITION");
    expect(invalidJson.error.details.allowed_transitions).toEqual([
      "contacted",
      "qualified",
      "closed_lost",
    ]);

    // Valid transition + note 1
    const patch1 = await patchRoute(
      makeRequest(`http://localhost/api/leads/${lead.id}`, {
        method: "PATCH",
        body: { status: "contacted", note: "Spoke on phone, pre-approved." },
      }),
      { params: Promise.resolve({ id: lead.id }) }
    );
    expect(patch1.status).toBe(200);
    const p1Json = await patch1.json();
    expect(p1Json.data.status).toBe("contacted");
    expect(p1Json.data.notes).toHaveLength(1);

    // Note 2 only (preserves Note 1)
    const patch2 = await patchRoute(
      makeRequest(`http://localhost/api/leads/${lead.id}`, {
        method: "PATCH",
        body: { note: "Booked Sunday showing at 2pm." },
      }),
      { params: Promise.resolve({ id: lead.id }) }
    );
    expect(patch2.status).toBe(200);
    const p2Json = await patch2.json();
    expect(p2Json.data.status).toBe("contacted");
    expect(p2Json.data.notes.map((n: { content: string }) => n.content)).toEqual([
      "Spoke on phone, pre-approved.",
      "Booked Sunday showing at 2pm.",
    ]);

    // GET single lead reflects all updates
    const getRes = await getOneRoute(
      makeRequest(`http://localhost/api/leads/${lead.id}`),
      { params: Promise.resolve({ id: lead.id }) }
    );
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.data.notes).toHaveLength(2);
  });
});
