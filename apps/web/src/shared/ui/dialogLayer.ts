// Drawer e Modal usam a mesma camada visual e portais em document.body.
// A ordem no DOM define qual deles está acima, independentemente da ordem
// dos effects/listeners ou de uma nova renderização do painel pai.
export function isTopDialogLayer(panel: HTMLElement | null): boolean {
  if (typeof document === "undefined" || !panel) return false;
  const layers = document.querySelectorAll<HTMLElement>(
    "[data-dialog-layer='true']",
  );
  return layers.item(layers.length - 1) === panel;
}
