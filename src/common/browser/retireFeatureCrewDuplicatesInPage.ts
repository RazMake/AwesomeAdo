/** One duplicate roster to rename; mirrors `FeatureCrewRetireRequest` (types are erased at build). */
type RetireRequest = { id: number; url: string; rev: number; title: string };

/** Which duplicates were retired, and why any others were not. */
export interface FeatureCrewRetireResult {
  retired: number[];
  failures: string[];
}

/**
 * Rename duplicate Feature Crew rosters in the ADO page world so the roster lookup stops matching
 * them.
 *
 * Runs in the MAIN world for the same reason as `applyFeatureCrewInPage` (only a page-world fetch is
 * same-origin AND carries the ADO session), so it is serialized with `Function.prototype.toString`
 * and must reference nothing but its parameters and page globals. Each rename is guarded by the
 * revision the lookup read: a duplicate written since then (e.g. by a tab still running an older
 * build) fails the test op and stays matchable, so its newer tag is recovered on the next load
 * instead of being retired unread.
 */
export function retireFeatureCrewDuplicatesInPage(
  requests: RetireRequest[],
): Promise<FeatureCrewRetireResult> {
  const retireOne = (request: RetireRequest): Promise<string | null> =>
    fetch(request.url, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json-patch+json", Accept: "application/json" },
      body: JSON.stringify([
        { op: "test", path: "/rev", value: request.rev },
        { op: "replace", path: "/fields/System.Title", value: request.title },
      ]),
    })
      .then((response) =>
        response.ok ? null : `#${String(request.id)}: HTTP ${String(response.status)}`,
      )
      .catch((error: unknown) => `#${String(request.id)}: ${String(error)}`);

  return Promise.all(requests.map(retireOne)).then((outcomes) => ({
    retired: requests.filter((_, index) => outcomes[index] === null).map((request) => request.id),
    failures: outcomes.filter((outcome): outcome is string => outcome !== null),
  }));
}
