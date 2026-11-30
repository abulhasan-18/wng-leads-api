import { SupabaseClient } from "@supabase/supabase-js";
import { mapLeadRow } from "./mappers";
import { decodeCursor, encodeCursor } from "./pagination";
import { validateStatusTransition } from "./status";
import { Lead, LeadRow, LeadSource, LeadStatus } from "./types";

const LEAD_SELECT =
  "id, name, phone, email, source, budget, looking_for, status, created_at, updated_at, lead_notes(id, content, created_at)";

export interface CreateLeadInput {
  name: string;
  phone: string;
  email: string | null;
  source: LeadSource;
  budget: number | null;
  looking_for: string | null;
  notes: string | null;
}

export interface ListLeadsInput {
  status?: LeadStatus;
  source?: LeadSource;
  limit: number;
  page?: number;
  cursor?: string;
}

export interface PatchLeadInput {
  status?: LeadStatus;
  note?: string;
}

export type CreateLeadResult =
  | { ok: true; lead: Lead }
  | {
      ok: false;
      kind: "duplicate";
      existingLead: { id: string; status: LeadStatus; created_at: string };
    };

export type ListLeadsResult =
  | {
      ok: true;
      leads: Lead[];
      pagination:
        | {
            mode: "cursor";
            limit: number;
            total: number;
            has_more: boolean;
            next_cursor: string | null;
          }
        | {
            mode: "offset";
            page: number;
            limit: number;
            total: number;
            total_pages: number;
            has_more: boolean;
          };
    }
  | { ok: false; kind: "invalid_cursor" };

export type PatchLeadResult =
  | { ok: true; lead: Lead }
  | { ok: false; kind: "not_found" }
  | {
      ok: false;
      kind: "invalid_transition";
      currentStatus: LeadStatus;
      requestedStatus: LeadStatus;
      allowedTransitions: readonly LeadStatus[];
    };

async function findExistingLead(
  supabase: SupabaseClient,
  phone: string,
  email: string | null
): Promise<{ id: string; status: LeadStatus; created_at: string } | null> {
  const { data: byPhone, error: phoneErr } = await supabase
    .from("leads")
    .select("id, status, created_at")
    .eq("phone", phone)
    .maybeSingle();

  if (phoneErr) throw phoneErr;
  if (byPhone) return byPhone as { id: string; status: LeadStatus; created_at: string };

  if (email) {
    const { data: byEmail, error: emailErr } = await supabase
      .from("leads")
      .select("id, status, created_at")
      .eq("email", email)
      .limit(1)
      .maybeSingle();

    if (emailErr) throw emailErr;
    if (byEmail) return byEmail as { id: string; status: LeadStatus; created_at: string };
  }

  return null;
}

export async function createLead(
  supabase: SupabaseClient,
  input: CreateLeadInput
): Promise<CreateLeadResult> {
  const existing = await findExistingLead(supabase, input.phone, input.email);
  if (existing) {
    return { ok: false, kind: "duplicate", existingLead: existing };
  }

  const { data: inserted, error: insertErr } = await supabase
    .from("leads")
    .insert({
      name: input.name,
      phone: input.phone,
      email: input.email,
      source: input.source,
      budget: input.budget,
      looking_for: input.looking_for,
      status: "new",
    })
    .select("id, name, phone, email, source, budget, looking_for, status, created_at, updated_at")
    .single();

  if (insertErr) {
    // Handle concurrent race condition hitting unique phone constraint
    if (insertErr.code === "23505") {
      const raced = await findExistingLead(supabase, input.phone, input.email);
      if (raced) {
        return { ok: false, kind: "duplicate", existingLead: raced };
      }
    }
    throw insertErr;
  }

  const createdRow = inserted as LeadRow;

  if (input.notes) {
    const { data: noteRow, error: noteErr } = await supabase
      .from("lead_notes")
      .insert({
        lead_id: createdRow.id,
        content: input.notes,
      })
      .select("id, content, created_at")
      .single();

    if (noteErr) throw noteErr;
    createdRow.lead_notes = [
      noteRow as { id: string; content: string; created_at: string },
    ];
  } else {
    createdRow.lead_notes = [];
  }

  return { ok: true, lead: mapLeadRow(createdRow) };
}

export async function listLeads(
  supabase: SupabaseClient,
  input: ListLeadsInput
): Promise<ListLeadsResult> {
  let decodedCursor: { created_at: string; id: string } | null = null;
  if (input.cursor !== undefined) {
    decodedCursor = decodeCursor(input.cursor);
    if (!decodedCursor) {
      return { ok: false, kind: "invalid_cursor" };
    }
  }

  let query = supabase.from("leads").select(LEAD_SELECT, { count: "exact" });

  if (input.status) {
    query = query.eq("status", input.status);
  }
  if (input.source) {
    query = query.eq("source", input.source);
  }

  query = query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (input.page !== undefined) {
    const from = (input.page - 1) * input.limit;
    const to = from + input.limit - 1;
    const { data, error, count } = await query.range(from, to);
    if (error) throw error;

    const rows = (data ?? []) as LeadRow[];
    const total = count ?? rows.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / input.limit);

    return {
      ok: true,
      leads: rows.map(mapLeadRow),
      pagination: {
        mode: "offset",
        page: input.page,
        limit: input.limit,
        total,
        total_pages: totalPages,
        has_more: from + rows.length < total,
      },
    };
  }

  if (decodedCursor) {
    query = query.or(
      `created_at.lt.${decodedCursor.created_at},and(created_at.eq.${decodedCursor.created_at},id.lt.${decodedCursor.id})`
    );
  }

  const { data, error, count } = await query.limit(input.limit + 1);
  if (error) throw error;

  const rows = (data ?? []) as LeadRow[];
  const hasMore = rows.length > input.limit;
  const pageRows = hasMore ? rows.slice(0, input.limit) : rows;
  const lastRow = pageRows.at(-1);

  return {
    ok: true,
    leads: pageRows.map(mapLeadRow),
    pagination: {
      mode: "cursor",
      limit: input.limit,
      total: count ?? pageRows.length,
      has_more: hasMore,
      next_cursor:
        hasMore && lastRow
          ? encodeCursor({ created_at: lastRow.created_at, id: lastRow.id })
          : null,
    },
  };
}

export async function getLeadById(
  supabase: SupabaseClient,
  id: string
): Promise<Lead | null> {
  const { data, error } = await supabase
    .from("leads")
    .select(LEAD_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return mapLeadRow(data as LeadRow);
}

export async function updateLead(
  supabase: SupabaseClient,
  id: string,
  input: PatchLeadInput
): Promise<PatchLeadResult> {
  const existing = await getLeadById(supabase, id);
  if (!existing) {
    return { ok: false, kind: "not_found" };
  }

  if (input.status !== undefined) {
    const check = validateStatusTransition(existing.status, input.status);
    if (!check.allowed) {
      return {
        ok: false,
        kind: "invalid_transition",
        currentStatus: existing.status,
        requestedStatus: input.status,
        allowedTransitions: check.allowedTargets,
      };
    }
  }

  const shouldUpdateStatus =
    input.status !== undefined && input.status !== existing.status;

  if (input.note !== undefined) {
    const { error: noteErr } = await supabase.from("lead_notes").insert({
      lead_id: id,
      content: input.note,
    });
    if (noteErr) throw noteErr;
  }

  if (shouldUpdateStatus || input.note !== undefined) {
    const updatePayload: { status?: LeadStatus; updated_at: string } = {
      updated_at: new Date().toISOString(),
    };
    if (shouldUpdateStatus && input.status) {
      updatePayload.status = input.status;
    }

    const { error: updateErr } = await supabase
      .from("leads")
      .update(updatePayload)
      .eq("id", id);

    if (updateErr) throw updateErr;
  }

  const updated = await getLeadById(supabase, id);
  if (!updated) {
    return { ok: false, kind: "not_found" };
  }

  return { ok: true, lead: updated };
}
