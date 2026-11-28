/**
 * PDF file name as downloaded: `<client> <NNN-MM-GG>.pdf`. The slash in the invoice
 * number becomes a dash; characters that are unsafe in file names are removed.
 */
const UNSAFE = /[\\:*?"<>|\u0000-\u001f]/g;

function clean(text: string): string {
  return text.replace(/\//g, "-").replace(UNSAFE, "").replace(/\s+/g, " ").trim();
}

export function invoicePdfFileName(clientName: string, number: string): string {
  return `${clean(clientName)} ${clean(number)}.pdf`;
}
