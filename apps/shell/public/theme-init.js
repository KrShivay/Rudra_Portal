// Runs in the document head before the shell bundle can load.
(() => {
  let preference;
  try {
    preference = localStorage.getItem("rd-theme-mode");
  } catch {
    // Fall back to the system when storage is blocked.
  }
  document.documentElement.dataset.rdTheme =
    preference === "light" || preference === "dark"
      ? preference
      : matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
})();
