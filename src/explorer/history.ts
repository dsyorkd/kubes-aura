import { useRef } from "react";

/** The last `max` values of a reading, newest last; only kept in the page, so nothing is stored anywhere. */
export function pushSample(history: number[], value: number | undefined, max = 30): number[] {
  if (value === undefined || !Number.isFinite(value)) return history;
  return [...history, value].slice(-max);
}

/**
 * Remembers the readings seen while the page is open. A new reading is added once per `stamp` (the query's
 * update time), so a re-render does not add the same reading twice.
 */
export function useSampleHistory(value: number | undefined, stamp: number): number[] {
  const ref = useRef<{ stamp: number; values: number[] }>({ stamp: -1, values: [] });
  if (ref.current.stamp !== stamp) ref.current = { stamp, values: pushSample(ref.current.values, value) };
  return ref.current.values;
}
