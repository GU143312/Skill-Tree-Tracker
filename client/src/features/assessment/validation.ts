export function duplicateChoices(options: string[]) {
  const normalized = options.map((o) => o.trim().normalize('NFC'));
  return normalized.flatMap((opt, i) =>
    opt && normalized.indexOf(opt) !== normalized.lastIndexOf(opt) ? [i] : [],
  );
}
