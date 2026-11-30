/**
 * Deterministic one-page PDF fixture with a valid cross-reference table.
 * Contains no personal data, scripts, forms, attachments or embedded files.
 */
export function createSyntheticPdf({ catalogExtra = '' } = {}) {
  let source = '%PDF-1.4\n';
  const offsets = [0];
  const objects = [
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R${catalogExtra} >>\nendobj\n`,
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>\nendobj\n',
    '4 0 obj\n<< /Length 0 >>\nstream\n\nendstream\nendobj\n',
  ];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(source, 'binary'));
    source += object;
  }
  const xrefOffset = Buffer.byteLength(source, 'binary');
  source += 'xref\n0 5\n0000000000 65535 f \n';
  for (const offset of offsets.slice(1)) {
    source += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  source += `trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(source, 'binary');
}
