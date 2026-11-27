export async function saveChallan(element: HTMLElement, filename: string) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
    import("html2canvas"),
    import("jspdf"),
  ]);
  if (!element.isConnected) return;
  const canvas = await html2canvas(element, {
    scale: 2,
    logging: false,
    backgroundColor: null,
    onclone(document) {
      document.documentElement.removeAttribute("data-rd-dark");
      document.documentElement.setAttribute("data-rd-theme", "light");
    },
  });
  if (!element.isConnected) return;
  if (!canvas.width || !canvas.height) throw new Error("The challan is empty");
  const pdf = new jsPDF("portrait", "mm", "a4");
  const margin = 12;
  const { pageSize } = pdf.internal;
  const scale = Math.min(
    (pageSize.getWidth() - margin * 2) / canvas.width,
    (pageSize.getHeight() - margin * 2) / canvas.height,
  );
  pdf.addImage(canvas, "PNG", margin, margin, canvas.width * scale, canvas.height * scale);
  pdf.save(filename);
}
