import { z } from "zod";
import { normalizeCanadianPhone } from "./phone";
import { LEAD_SOURCES, LEAD_STATUSES } from "./types";

const optionalTrimmedString = (max: number) =>
  z.preprocess(
    (val) => {
      if (val === undefined || val === null) return null;
      if (typeof val !== "string") return val;
      const trimmed = val.trim();
      return trimmed === "" ? null : trimmed;
    },
    z.string().max(max).nullable()
  );

const optionalEmail = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return null;
    if (typeof val !== "string") return val;
    const trimmed = val.trim().toLowerCase();
    return trimmed === "" ? null : trimmed;
  },
  z.string().email("Invalid email address.").max(254).nullable()
);

const optionalBudget = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === "") return null;
    if (typeof val === "string") {
      const cleaned = val.trim().replace(/,/g, "");
      if (!cleaned) return null;
      const parsed = Number(cleaned);
      return Number.isFinite(parsed) ? parsed : val;
    }
    return val;
  },
  z
    .number({ invalid_type_error: "Budget must be a positive number in CAD." })
    .finite("Budget must be a finite number.")
    .positive("Budget must be greater than 0.")
    .max(1_000_000_000, "Budget exceeds maximum allowed value.")
    .nullable()
);

const normalizedSource = z.preprocess(
  (val) => (typeof val === "string" ? val.trim().toLowerCase() : val),
  z.enum(LEAD_SOURCES, {
    errorMap: () => ({
      message: `Source must be one of: ${LEAD_SOURCES.join(", ")}.`,
    }),
  })
);

const normalizedStatus = z.preprocess(
  (val) => (typeof val === "string" ? val.trim().toLowerCase() : val),
  z.enum(LEAD_STATUSES, {
    errorMap: () => ({
      message: `Status must be one of: ${LEAD_STATUSES.join(", ")}.`,
    }),
  })
);

export const uuidParamSchema = z
  .string()
  .uuid("Invalid lead ID format; expected a valid UUID.");

export const createLeadSchema = z
  .object({
    name: z
      .string({ required_error: "Name is required." })
      .trim()
      .min(1, "Name cannot be empty.")
      .max(150, "Name cannot exceed 150 characters."),
    phone: z
      .string({ required_error: "Phone number is required." })
      .trim()
      .min(1, "Phone number cannot be empty.")
      .transform((val, ctx) => {
        const res = normalizeCanadianPhone(val);
        if (!res.ok) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: res.reason,
          });
          return z.NEVER;
        }
        return res.e164;
      }),
    email: optionalEmail.optional().default(null),
    source: normalizedSource,
    budget: optionalBudget.optional().default(null),
    looking_for: optionalTrimmedString(1000).optional().default(null),
    notes: optionalTrimmedString(2000).optional().default(null),
  })
  .transform((data) => ({
    ...data,
    status: "new" as const,
  }));

export const patchLeadSchema = z
  .object({
    status: normalizedStatus.optional(),
    note: z
      .string()
      .trim()
      .min(1, "Note cannot be empty.")
      .max(2000, "Note cannot exceed 2000 characters.")
      .optional(),
    notes: z
      .string()
      .trim()
      .min(1, "Notes cannot be empty.")
      .max(2000, "Notes cannot exceed 2000 characters.")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.note !== undefined && data.notes !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide either 'note' or 'notes', not both.",
        path: ["note"],
      });
    }
    const noteText = data.note ?? data.notes;
    if (data.status === undefined && noteText === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Provide at least 'status' or 'note' to update.",
      });
    }
  })
  .transform((data) => ({
    status: data.status,
    note: data.note ?? data.notes,
  }));

export const listLeadsQuerySchema = z
  .object({
    status: normalizedStatus.optional(),
    source: normalizedSource.optional(),
    limit: z.coerce
      .number()
      .int("Limit must be an integer.")
      .min(1, "Limit must be at least 1.")
      .max(100, "Limit cannot exceed 100.")
      .optional()
      .default(20),
    page: z.coerce
      .number()
      .int("Page must be an integer.")
      .min(1, "Page must be at least 1.")
      .optional(),
    cursor: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.page !== undefined && data.cursor !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Use either 'cursor' or 'page' for pagination, not both.",
        path: ["cursor"],
      });
    }
  });

export function formatZodErrors(error: z.ZodError): Record<string, string[]> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
    if (!fieldErrors[key]) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(issue.message);
  }
  return fieldErrors;
}
