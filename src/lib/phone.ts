export type PhoneNormalizationResult =
  | { ok: true; e164: string }
  | { ok: false; reason: string };

/**
 * Normalizes messy Canadian / North American phone inputs into E.164 (+1XXXXXXXXXX).
 * Accepts formats such as:
 * - "(416) 555-0199"
 * - "416.555.0199"
 * - "1-905-555-0123"
 * - "+1 (647) 555-0142"
 */
export function normalizeCanadianPhone(raw: string): PhoneNormalizationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "Phone number is required." };
  }

  // Reject letters (e.g., extensions like "416-555-0199 ext 2") so we don't silently drop digits.
  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      ok: false,
      reason: "Phone number must not contain letters or extensions.",
    };
  }

  // If an explicit international '+' prefix is provided, it must be North America (+1).
  if (trimmed.startsWith("+") && !/^\+\s*1\b|^\+1\d/.test(trimmed)) {
    return {
      ok: false,
      reason: "Only Canadian / North American (+1) phone numbers are supported.",
    };
  }

  const digits = trimmed.replace(/\D/g, "");

  let national10: string;
  if (digits.length === 10) {
    national10 = digits;
  } else if (digits.length === 11 && digits.startsWith("1")) {
    national10 = digits.slice(1);
  } else {
    return {
      ok: false,
      reason:
        "Phone number must be a valid 10-digit Canadian number (with optional +1 country code).",
    };
  }

  // NANP area codes cannot start with 0 or 1.
  if (!/^[2-9][0-9]{9}$/.test(national10)) {
    return {
      ok: false,
      reason: "Invalid Canadian area code; area codes cannot start with 0 or 1.",
    };
  }

  return { ok: true, e164: `+1${national10}` };
}
