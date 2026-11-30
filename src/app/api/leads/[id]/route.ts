import { NextResponse } from "next/server";
import { requireApiKey } from "@/lib/auth";
import { errorResponse, parseJsonBody } from "@/lib/errors";
import { getLeadById, updateLead } from "@/lib/leads-repository";
import { getSupabaseClient } from "@/lib/supabase";
import {
  formatZodErrors,
  patchLeadSchema,
  uuidParamSchema,
} from "@/lib/validation";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const authError = requireApiKey(request);
  if (authError) return authError;

  const { id } = await context.params;
  const idCheck = uuidParamSchema.safeParse(id);
  if (!idCheck.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "Invalid lead ID format; expected a valid UUID.",
      { id: ["Must be a valid UUID."] }
    );
  }

  try {
    const supabase = getSupabaseClient();
    const lead = await getLeadById(supabase, idCheck.data);
    if (!lead) {
      return errorResponse(404, "NOT_FOUND", "Lead not found.");
    }

    return NextResponse.json({ data: lead }, { status: 200 });
  } catch (err) {
    console.error("[GET /api/leads/:id]", err);
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "An unexpected error occurred while fetching the lead."
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const authError = requireApiKey(request);
  if (authError) return authError;

  const { id } = await context.params;
  const idCheck = uuidParamSchema.safeParse(id);
  if (!idCheck.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "Invalid lead ID format; expected a valid UUID.",
      { id: ["Must be a valid UUID."] }
    );
  }

  const bodyResult = await parseJsonBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = patchLeadSchema.safeParse(bodyResult.data);
  if (!parsed.success) {
    return errorResponse(
      400,
      "VALIDATION_ERROR",
      "Invalid update payload.",
      formatZodErrors(parsed.error)
    );
  }

  try {
    const supabase = getSupabaseClient();
    const result = await updateLead(supabase, idCheck.data, parsed.data);

    if (!result.ok) {
      if (result.kind === "not_found") {
        return errorResponse(404, "NOT_FOUND", "Lead not found.");
      }
      return errorResponse(
        422,
        "INVALID_STATUS_TRANSITION",
        `Cannot transition lead status from '${result.currentStatus}' to '${result.requestedStatus}'.`,
        {
          current_status: result.currentStatus,
          requested_status: result.requestedStatus,
          allowed_transitions: result.allowedTransitions,
        }
      );
    }

    return NextResponse.json({ data: result.lead }, { status: 200 });
  } catch (err) {
    console.error("[PATCH /api/leads/:id]", err);
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "An unexpected error occurred while updating the lead."
    );
  }
}
