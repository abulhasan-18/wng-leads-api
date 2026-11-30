import { NextResponse } from "next/server";
import { requireApiKey } from "@/lib/auth";
import { errorResponse, parseJsonBody } from "@/lib/errors";
import { createLead, listLeads } from "@/lib/leads-repository";
import { getSupabaseClient } from "@/lib/supabase";
import {
  createLeadSchema,
  formatZodErrors,
  listLeadsQuerySchema,
} from "@/lib/validation";

export async function POST(request: Request) {
  const authError = requireApiKey(request);
  if (authError) return authError;

  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = createLeadSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "Invalid lead payload.",
      formatZodErrors(parsed.error)
    );
  }

  try {
    const supabase = getSupabaseClient();
    const result = await createLead(supabase, parsed.data);

    if (!result.ok) {
      return errorResponse(
        409,
        "DUPLICATE_LEAD",
        "A lead with this phone number or email already exists.",
        { existing_lead: result.existingLead }
      );
    }

    return NextResponse.json({ data: result.lead }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/leads]", err);
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "An unexpected error occurred while creating the lead."
    );
  }
}

export async function GET(request: Request) {
  const authError = requireApiKey(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  for (const key of ["status", "source", "limit", "page", "cursor"] as const) {
    const value = searchParams.get(key);
    if (value !== null) {
      rawQuery[key] = value;
    }
  }

  const parsed = listLeadsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "Invalid query parameters.",
      formatZodErrors(parsed.error)
    );
  }

  try {
    const supabase = getSupabaseClient();
    const result = await listLeads(supabase, parsed.data);

    if (!result.ok) {
      return errorResponse(400, "VALIDATION_ERROR", "Invalid pagination cursor.", {
        cursor: ["Cursor is malformed or expired."],
      });
    }

    return NextResponse.json(
      {
        data: result.leads,
        pagination: result.pagination,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[GET /api/leads]", err);
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "An unexpected error occurred while listing leads."
    );
  }
}
