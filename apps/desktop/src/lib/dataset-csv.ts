export interface DatasetTable {
  columns: string[];
  rows: string[][];
}

export type CsvResult = { ok: true; table: DatasetTable } | { ok: false; errorKey: string };

/** Splits CSV text into records; quotes may hold separators, line breaks and doubled quotes. */
function records(text: string): string[][] {
  const result: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === '') {
      quoted = true;
    } else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell);
      result.push(row);
      row = [];
      cell = '';
    } else {
      cell += char;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    result.push(row);
  }
  // Blank lines are not rows.
  return result.filter((record) => !(record.length === 1 && record[0]?.trim() === ''));
}

/** First line holds the variable names, every following line one run. */
export function parseCsv(text: string): CsvResult {
  const [header, ...rows] = records(text.replace(/^\uFEFF/, ''));
  if (!header) return { ok: true, table: { columns: [], rows: [] } };
  const columns = header.map((name) => name.trim());
  if (rows.some((row) => row.length !== columns.length)) {
    return { ok: false, errorKey: 'dataset.errors.ragged' };
  }
  return { ok: true, table: { columns, rows } };
}

function quote(cell: string): string {
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

export function toCsv({ columns, rows }: DatasetTable): string {
  if (columns.length === 0) return '';
  return [columns, ...rows].map((row) => row.map(quote).join(',')).join('\n');
}
