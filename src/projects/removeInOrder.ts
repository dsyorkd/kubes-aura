/**
 * Runs the jobs one after another, in the order given, and stops at the first that fails. Removing the parts of a
 * project is ordered (the front door first, the database last), and a database must not be deleted while the part in
 * front of it is still there. Calls that run at once report only the last result, so a failure could look like success.
 */
export async function removeInOrder<T>(jobs: T[], run: (job: T) => Promise<unknown>): Promise<{ failed: T; error: unknown; notRun: T[] } | null> {
  for (let i = 0; i < jobs.length; i++) {
    try {
      await run(jobs[i]);
    } catch (error) {
      return { failed: jobs[i], error, notRun: jobs.slice(i + 1) };
    }
  }
  return null;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
