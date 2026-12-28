/** Semikolon og BOM, slik norsk Excel ventar. Celler som liknar formlar blir gjort ufarlege. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
}
type Saver = { save: (f: { filename: string; data: Blob }) => Promise<unknown> };
export function download(name: string, text: string, type = 'text/csv;charset=utf-8') {
  if (import.meta.env.MODE === 'demo') { (window as unknown as { claude?: { use?: (n: string) => Promise<Saver | null> } }).claude?.use?.('downloads').then((d) => d?.save({ filename: name, data: new Blob([text], { type }) })).catch(() => {}); return; }
  const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
