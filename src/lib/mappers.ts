import { Lead, LeadNote, LeadRow } from "./types";

export function mapLeadRow(row: LeadRow): Lead {
  const notes: LeadNote[] = [...(row.lead_notes ?? [])]
    .sort((a, b) => {
      const timeDiff =
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    })
    .map((n) => ({
      id: n.id,
      content: n.content,
      created_at: n.created_at,
    }));

  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    source: row.source,
    budget: row.budget !== null && row.budget !== undefined ? Number(row.budget) : null,
    looking_for: row.looking_for,
    status: row.status,
    notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}
