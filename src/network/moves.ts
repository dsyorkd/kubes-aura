/** One update to send, with a name for the message if it fails. */
export interface MoveStep<T> {
  label: string;
  update: T;
}

/**
 * Sends the updates one after another and reports every failure, not only the last. Sending them all at once through
 * one mutation observer shows only the last call's result, so a failed move could look like a success.
 */
export async function sendInOrder<T>(steps: MoveStep<T>[], send: (update: T) => Promise<unknown>): Promise<string[]> {
  const failed: string[] = [];
  for (const s of steps) {
    try {
      await send(s.update);
    } catch (e) {
      failed.push(`${s.label} (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  return failed;
}

/** What to tell the person when some of a group move's updates failed, or null when all worked. */
export function moveFailureMessage(total: number, failed: string[]): string | null {
  if (failed.length === 0) return null;
  const head = failed.length === total ? "Could not move that" : `Moved ${total - failed.length} of ${total}; could not move`;
  return `${head}: ${failed.join("; ")}. Look at the map again before moving anything else.`;
}
