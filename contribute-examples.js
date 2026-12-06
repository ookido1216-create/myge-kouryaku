(() => {
  "use strict";
  const images = window.CF3ContributionExampleImages;
  const dialog = document.getElementById("example-dialog");
  const full = document.getElementById("example-dialog-image");
  const title = document.getElementById("example-dialog-title");
  if (!images || !dialog || !full || !title) return;
  document.querySelectorAll("button[data-example]").forEach(button => {
    const src = images[button.dataset.example];
    const thumb = button.querySelector("img");
    if (typeof src !== "string" || !src.startsWith("data:image/webp;base64,") || !thumb) return;
    thumb.src = src;
    button.disabled = false;
    button.addEventListener("click", () => {
      title.textContent = thumb.alt;
      full.alt = thumb.alt;
      full.src = src;
      dialog.showModal();
      dialog.scrollTop = 0;
    });
  });
  document.getElementById("example-dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  dialog.addEventListener("close", () => full.removeAttribute("src"));
})();
