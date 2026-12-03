import { describe, expect, it } from 'vitest';
import { parseCsv, toCsv } from '../src/lib/dataset-csv.ts';

describe('dataset CSV', () => {
  it('reads the header as columns and each line as a row', () => {
    expect(parseCsv('EMAIL,NAME\r\na@x.com,Ana\n\nb@x.com,Bia\n')).toEqual({
      ok: true,
      table: {
        columns: ['EMAIL', 'NAME'],
        rows: [
          ['a@x.com', 'Ana'],
          ['b@x.com', 'Bia'],
        ],
      },
    });
  });

  it('keeps separators, quotes and line breaks inside quoted cells', () => {
    const table = {
      columns: ['A', 'B'],
      rows: [
        ['x,"y"', 'two\nlines'],
        ['', 'z'],
      ],
    };
    const parsed = parseCsv(toCsv(table));
    expect(parsed).toEqual({ ok: true, table });
  });

  it('treats empty text as no data and rejects uneven lines', () => {
    expect(parseCsv('  \n')).toEqual({ ok: true, table: { columns: [], rows: [] } });
    expect(parseCsv('A,B\n1')).toEqual({ ok: false, errorKey: 'dataset.errors.ragged' });
  });
});
