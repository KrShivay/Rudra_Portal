// A synthetic checkerboard PNG, generated solely for the mock viewer.
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAApElEQVR4nO3QQQ2AQBAEwROEJ5xgEgv8MHES9sVmllQy786k1v285Y7zKvfXzko7lNYBBAgQIEDBHUCAAAECFNxZE093dgABAgQIUHAHECBAgAAFdwBVQBNPd3YAAQIECFBwBxAgQIAABXcAVUATT3d2AAECBAhQcAcQIECAAAV3AFVAE093dgABAgQIUHAHECBAgAAFdwBVQBNPd3YAAQL0aWcDJewGlaPTYAMAAAAASUVORK5CYII=";

export function mockImage() {
  return Uint8Array.from(atob(png), (byte) => byte.charCodeAt(0));
}

export function mockPdf() {
  const text = "BT /F1 24 Tf 54 560 Td (Demo KYC document) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 520 620] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  return (
    pdf +
    [
      "xref",
      `0 ${offsets.length + 1}`,
      "0000000000 65535 f ",
      ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
      "trailer",
      `<< /Size ${offsets.length + 1} /Root 1 0 R >>`,
      "startxref",
      String(pdf.length),
      "%%EOF",
    ].join("\n")
  );
}
