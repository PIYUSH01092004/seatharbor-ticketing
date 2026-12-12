/**
 * Neutralizes spreadsheet formula injection (CSV injection) and applies RFC-4180 quoting.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return '""';
  }
  let text = String(value);
  if (/^(?:[\t\r\n]|[=+\-@]|\s+[=+\-@])/.test(text)) {
    text = `'${text}`;
  }
  const escaped = text.replace(/"/g, '""');
  return `"${escaped}"`;
}
