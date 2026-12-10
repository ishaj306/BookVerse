// @ts-check
/**
 * Minimal RFC 4180 CSV parser: quoted fields, escaped quotes, newlines inside
 * quotes, CRLF, and a leading BOM. Returns rows as objects keyed by header.
 */
/**
 * @param {string} text
 * @returns {Record<string, string>[]}
 */
export function parseCsv(text) {
  const src = String(text).replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) return [];

  const [header, ...body] = nonEmpty;
  const keys = header.map((h) => h.trim());
  return body.map((cells) => {
    /** @type {Record<string, string>} */
    const obj = {};
    keys.forEach((key, i) => {
      obj[key] = (cells[i] ?? '').trim();
    });
    return obj;
  });
}
