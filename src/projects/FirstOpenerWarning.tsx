/**
 * A new WordPress site has no administrator until someone finishes its setup page, and the first person to open it
 * becomes the administrator. Shown beside the link until the setup is done.
 */
export function FirstOpenerWarning() {
  return (
    <p role="note" className="rounded border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
      Finish the WordPress setup yourself, right away. Until you do, anyone on your network who opens this address first can finish it and become the site&apos;s administrator.
    </p>
  );
}
