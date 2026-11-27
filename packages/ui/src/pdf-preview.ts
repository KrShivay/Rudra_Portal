export async function createPdfPreviewBlob(blob: Blob): Promise<Blob | undefined> {
  const signature = "%PDF-";
  if ((await blob.slice(0, signature.length).text()) !== signature) return undefined;
  return new Blob([blob], { type: "application/pdf" });
}

export function pdfPreviewUrl(url: string): string {
  return `${url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`;
}
