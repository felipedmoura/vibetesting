/** Lowercase text without accents, so "Configuração" matches "configuracao". */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** True when every word of `query` appears in at least one of the fields. */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = normalizeText(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fields.map((field) => normalizeText(field ?? '')).join(' ');
  return words.every((word) => haystack.includes(word));
}
