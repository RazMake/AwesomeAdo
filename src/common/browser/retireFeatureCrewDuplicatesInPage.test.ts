import { afterEach, describe, expect, it, vi } from "vitest";

import { retireFeatureCrewDuplicatesInPage } from "./retireFeatureCrewDuplicatesInPage";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const request = (id: number) => ({
  id,
  url: `https://ado.example/_apis/wit/workitems/${id}?api-version=7.1`,
  rev: 4,
  title: "Feature Crew (merged into #1)",
});

describe("retireFeatureCrewDuplicatesInPage", () => {
  it("renames each duplicate behind a rev guard and reports which ones failed", async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>((url) => {
      if (url.includes("/30?")) return Promise.reject(new Error("offline"));
      return Promise.resolve({ ok: !url.includes("/20?"), status: 412 } as Response);
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await retireFeatureCrewDuplicatesInPage([request(10), request(20), request(30)]);

    expect(result).toEqual({
      retired: [10],
      failures: ["#20: HTTP 412", "#30: Error: offline"],
    });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("PATCH");
    // The guard keeps a duplicate written since the lookup matchable, so its newer tag is not lost.
    expect(JSON.parse(init.body as string)).toEqual([
      { op: "test", path: "/rev", value: 4 },
      { op: "replace", path: "/fields/System.Title", value: "Feature Crew (merged into #1)" },
    ]);
  });
});
