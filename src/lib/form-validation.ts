export type FieldErrors<K extends string = string> = Partial<Record<K, string>>;

export type ValidationRule<K extends string = string> = {
  field: K;
  check: () => string | null;
};

/**
 * Evaluates a list of field validation rules and collects the first error per field.
 */
export function validateRules<K extends string>(
  rules: ValidationRule<K>[]
): { ok: true } | { ok: false; errors: FieldErrors<K>; firstError: string } {
  const errors: FieldErrors<K> = {};
  let firstError = "";

  for (const rule of rules) {
    if (errors[rule.field]) continue;
    const msg = rule.check();
    if (msg) {
      errors[rule.field] = msg;
      if (!firstError) firstError = msg;
    }
  }

  if (firstError) {
    return { ok: false, errors, firstError };
  }
  return { ok: true };
}

export const isValidEmail = (value: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export const isValidHttpUrl = (value: string) =>
  /^https?:\/\//i.test(value.trim());
