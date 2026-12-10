import { describe, expect, it } from "vitest";

import type { TrackedWorkItem } from "../../../../common/ado/TrackedWorkItem";

import { renderTitleTagPill } from "./TitleTagPill";
import { itemTagKeys, parseTitleTag, titleTagsInUse } from "./titleTag";

function item(title: string, tags: string[] = []): TrackedWorkItem {
  return { id: 1, title, tags, children: [] } as unknown as TrackedWorkItem;
}

describe("parseTitleTag", () => {
  it.each([
    ["(Beta) Checkout redesign", "Checkout redesign", "Beta"],
    ["[Beta] Checkout redesign", "Checkout redesign", "Beta"],
    ["  ( Q3 plan )   Rollout", "Rollout", "Q3 plan"],
    ["[Beta]Checkout", "Checkout", "Beta"],
    ["(a) (b) Title", "(b) Title", "a"],
  ])("splits %j into its title and tag", (title, displayTitle, tag) => {
    expect(parseTitleTag(title)).toEqual({ displayTitle, tag });
  });

  it("keeps a title made only of the prefix, but still tags it", () => {
    expect(parseTitleTag("[Beta]")).toEqual({ displayTitle: "[Beta]", tag: "Beta" });
    expect(parseTitleTag("(Beta)  ")).toEqual({ displayTitle: "(Beta)  ", tag: "Beta" });
  });

  it.each(["Checkout (Beta)", "(Beta] Checkout", "() Checkout", "[  ] Checkout", "Plain", ""])(
    "leaves %j untagged and untouched",
    (title) => {
      expect(parseTitleTag(title)).toEqual({ displayTitle: title, tag: null });
    },
  );
});

describe("title tag vocabulary", () => {
  it("answers a condition with the item's tags plus its bracketed, lower-cased title tag", () => {
    expect(itemTagKeys(item("(Beta) Checkout", ["API"]))).toEqual(["api", "[beta]"]);
    expect(itemTagKeys(item("Checkout", ["API"]))).toEqual(["api"]);
  });

  it("lists each title tag once, first spelling first, sorted ignoring case", () => {
    const items = [item("[zeta] One"), item("(Beta) Two"), item("[beta] Three"), item("Plain")];

    expect(titleTagsInUse(items)).toEqual([
      { value: "[Beta]", label: "Beta" },
      { value: "[zeta]", label: "zeta" },
    ]);
  });
});

describe("renderTitleTagPill", () => {
  it("reads as a bold tag pill whose color ignores the tag's casing", () => {
    const upper = renderTitleTagPill(document, "Beta");
    const lower = renderTitleTagPill(document, "beta");

    expect(upper.classList.contains("awesomeado-tracking__title-tag")).toBe(true);
    expect(upper.textContent).toBe("Beta");
    expect(upper.title).toBe("Title tag: Beta");
    expect(upper.style.fontWeight).toBe("700");
    expect(upper.style.background).toBe(lower.style.background);
  });
});
