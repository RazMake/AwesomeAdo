/**
 * A matched feature-crew work item. Module-scope type aliases are erased at build time (esbuild
 * strips types), so referencing this from the injected function below does not break its
 * self-contained serialization.
 */
type FeatureCrewRoster = { id: number; rev: number; description: string };
/** The oldest roster linked to the root, plus every newer duplicate linked to the same root. */
type FeatureCrewFind = FeatureCrewRoster & { duplicates: FeatureCrewRoster[] };

/**
 * Find an existing feature-crew work item by matching title, type, state, and the affectedBy link to
 * a given root work item ID.
 *
 * WHY this exists / why it must stay self-contained: In Manifest V3 the extension's content script
 * runs in an isolated world whose origin is `chrome-extension://…`, so its cross-origin fetch to ADO
 * is CORS-blocked; a same-origin fetch from the extension page instead drops ADO's SameSite session
 * cookies and hits a login loop. The only path that is BOTH same-origin AND carries the signed-in
 * session is a fetch running in the ADO tab's MAIN (page) world. This function is therefore injected
 * verbatim via `chrome.scripting.executeScript({ world: "MAIN", func })`, which serializes it with
 * `Function.prototype.toString`. It must not reference any import, module-scoped VALUE, or build
 * helper — only its parameters and page globals (`fetch`, `Promise`, `Array`, `JSON`). Promise
 * chaining (not async/await) avoids any transpiler helper being hoisted out of the function body.
 */
export function findFeatureCrewInPage(
  wiqlUrl: string,
  itemBaseUrl: string,
  rootId: number,
  title: string,
  typeName: string,
  state: string,
  affectedByRel: string,
): Promise<FeatureCrewFind | null> {
  const MAX_CANDIDATES = 20;
  const rootIdString = String(rootId);

  // Escape single quotes by doubling them for WIQL.
  const escapeWiql = (value: string): string => value.replace(/'/g, "''");
  // A one-hop LINK query scoped to this board's root. A flat title/type/state query matched every
  // board's roster in the project; once a project held more than MAX_CANDIDATES of them, this
  // board's roster fell outside the capped list, was never found, and every reconcile created a
  // fresh tag-less roster — so picked tags vanished on the next load.
  const query =
    `SELECT [System.Id] FROM WorkItemLinks WHERE ` +
    `([Source].[System.TeamProject] = @project AND [Source].[System.Title] = '${escapeWiql(title)}' ` +
    `AND [Source].[System.WorkItemType] = '${escapeWiql(typeName)}' ` +
    `AND [Source].[System.State] = '${escapeWiql(state)}') ` +
    `AND ([System.Links.LinkType] = '${escapeWiql(affectedByRel)}') ` +
    `AND ([Target].[System.Id] = ${rootIdString}) MODE (MustContain)`;

  // Shared "read JSON, degrade to null on any non-ok / failure" fetch used for both the WIQL search
  // and each candidate read, so the two paths cannot drift apart. Inline (not imported) because the
  // whole function is serialized into the ADO MAIN world.
  // Never cached: a stale candidate body carries an outdated rev and relations.
  const getJson = (url: string, init: RequestInit): Promise<unknown> =>
    fetch(url, { ...init, credentials: "include", cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);

  // Read the source ids of the link rows pointing at the root, oldest (lowest id) first so the same
  // roster is always chosen even when earlier failures left duplicates behind. Capped so a corrupt or
  // huge result can never fan out into an unbounded number of per-item reads below.
  // The roster id a link row names, or null unless the row is an affectedBy link to this root.
  const linkSourceId = (link: unknown): number | null => {
    const entry = link as { rel?: unknown; source?: unknown; target?: unknown } | null;
    const sourceId = (entry?.source as { id?: unknown } | null | undefined)?.id;
    const targetId = (entry?.target as { id?: unknown } | null | undefined)?.id;
    const linksRoot = entry?.rel === affectedByRel && targetId === rootId;
    return linksRoot && typeof sourceId === "number" ? sourceId : null;
  };
  const collectCandidateIds = (wiqlBody: unknown): number[] => {
    const links = (wiqlBody as { workItemRelations?: unknown } | null)?.workItemRelations;
    const ids = new Set<number>();
    for (const link of Array.isArray(links) ? links : []) {
      const sourceId = linkSourceId(link);
      if (sourceId !== null) ids.add(sourceId);
    }
    return [...ids].sort((a, b) => a - b).slice(0, MAX_CANDIDATES);
  };

  // A candidate is the crew item only if it carries the affectedBy relation pointing at the root; on
  // a match return its id/rev/description, otherwise null so it is dropped.
  const readMatch = (itemBody: unknown, candidateId: number): FeatureCrewRoster | null => {
    const relations = (itemBody as { relations?: unknown } | null)?.relations;
    if (!Array.isArray(relations)) return null;
    const linksRoot = relations.some((relation) => {
      const rel = (relation as { rel?: unknown } | null)?.rel;
      const relUrl = (relation as { url?: unknown } | null)?.url;
      if (rel !== affectedByRel || typeof relUrl !== "string") return false;
      // Compare the relation target's trailing id segment (before any query string) to the root id.
      const lastSegment = (relUrl.split("?")[0] ?? relUrl).split("/").pop();
      return lastSegment === rootIdString;
    });
    if (!linksRoot) return null;
    const id = (itemBody as { id?: unknown }).id;
    const rev = (itemBody as { rev?: unknown }).rev;
    const fields = (itemBody as { fields?: unknown }).fields;
    const description = (fields as { "System.Description"?: unknown } | null)?.[
      "System.Description"
    ];
    return {
      id: typeof id === "number" ? id : candidateId,
      rev: typeof rev === "number" ? rev : 0,
      description: typeof description === "string" ? description : "",
    };
  };

  const readCandidate = (candidateId: number): Promise<FeatureCrewRoster | null> =>
    getJson(`${itemBaseUrl}/${candidateId}?$expand=relations&api-version=7.1`, {
      headers: { Accept: "application/json" },
    }).then((itemBody) => readMatch(itemBody, candidateId));

  // Every verified candidate is read, not just the first: rosters an earlier build duplicated may
  // hold the tags the user picked, so the oldest is adopted and the rest are handed back as
  // duplicates for the caller to fold in and retire.
  const pickRoster = (matches: (FeatureCrewRoster | null)[]): FeatureCrewFind | null => {
    const rosters = matches.filter((match): match is FeatureCrewRoster => match !== null);
    const [primary, ...duplicates] = rosters;
    return primary === undefined ? null : { ...primary, duplicates };
  };

  return getJson(wiqlUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query }),
  })
    .then((wiqlBody) => Promise.all(collectCandidateIds(wiqlBody).map(readCandidate)))
    .then(pickRoster);
}
