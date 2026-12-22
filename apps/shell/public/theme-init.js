// Runs in the document head before the shell bundle can load.
(() => {
  let preference;
  let brandRaw;
  let devPalette;
  try {
    preference = localStorage.getItem("rd-theme-mode");
    brandRaw = localStorage.getItem("rd-brand-cache");
    devPalette = localStorage.getItem("rd-dev-palette");
  } catch {
    // Fall back to the system when storage is blocked.
  }
  const resolvedTheme =
    preference === "light" || preference === "dark"
      ? preference
      : matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
  const root = document.documentElement;
  root.dataset.rdTheme = resolvedTheme;
  if (resolvedTheme === "dark") {
    root.setAttribute("data-rd-dark", "");
  }
  if (devPalette) {
    root.dataset.rdPalette = devPalette;
    return;
  }
  if (brandRaw) {
    try {
      const brand = JSON.parse(brandRaw);
      if (brand && typeof brand === "object") {
        if (typeof brand.palette === "string" && brand.palette !== "custom") {
          root.dataset.rdPalette = brand.palette;
        }
        const modeColors = brand.colors?.[resolvedTheme];
        if (modeColors && typeof modeColors === "object") {
          for (const [key, value] of Object.entries(modeColors)) {
            if (typeof value === "string") {
              root.style.setProperty(`--rd-p-${key}`, value);
            }
          }
        }
      }
    } catch {
      // Ignore malformed cached brand.
    }
  }
})();
