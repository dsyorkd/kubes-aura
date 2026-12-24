/** Makes a clickable part of the map reachable with the keyboard: Tab to it, Enter or Space to select it. */
export const keyPick = (pick: () => void, label: string) => ({
  role: "button" as const,
  tabIndex: 0,
  "aria-label": label,
  onKeyDown: (e: { key: string; preventDefault: () => void }) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } },
});

