/** One server-sent event: its name (default "message") and its data lines joined with newlines. */
export interface SseEvent { event: string; data: string }

/**
 * Splits as many complete events as the text holds and returns the unfinished remainder.
 * Comment lines (": ping") are keep-alives and produce no event. Carriage returns are dropped.
 */
export function takeEvents(text: string): { events: SseEvent[]; rest: string } {
  const events: SseEvent[] = [];
  let rest = text.replace(/\r/g, "");
  for (let end = rest.indexOf("\n\n"); end !== -1; end = rest.indexOf("\n\n")) {
    const block = rest.slice(0, end);
    rest = rest.slice(end + 2);
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
    if (data.length > 0 || event !== "message") events.push({ event, data: data.join("\n") });
  }
  return { events, rest };
}
