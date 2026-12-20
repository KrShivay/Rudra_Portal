export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    // Chromium reads the URL and download name after click(); revoking at once can lose the name.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
