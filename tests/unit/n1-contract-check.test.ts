import { describe, expect, it } from "vitest";
import { compareJournals, type JournalEntry } from "../../scripts/deploy/n1-check";

const previous: JournalEntry[] = [
  { idx: 0, tag: "0000_a" },
  { idx: 1, tag: "0001_b" },
];
const phases = new Map<string, "expand" | "contract" | null>([
  ["0002_c", "expand"],
  ["0003_d", "contract"],
]);

describe("N-1 journal comparison modes", () => {
  it("ordinary releases reject any non-expand addition", () => {
    const current = [...previous, { idx: 2, tag: "0002_c" }, { idx: 3, tag: "0003_d" }];
    const result = compareJournals("current", "previous", current, previous, phases);
    expect(result.compatible).toBe(false);
    expect(result.nonExpand).toEqual(["0003_d"]);
  });

  it("contract releases accept only contract additions", () => {
    const current = [...previous, { idx: 2, tag: "0003_d" }];
    const result = compareJournals("current", "previous", current, previous, phases, "contract");
    expect(result.compatible).toBe(true);
    expect(result.contract).toEqual(["0003_d"]);
  });

  it("contract releases still reject an unexpected non-expand addition", () => {
    const current = [...previous, { idx: 2, tag: "0003_d" }, { idx: 3, tag: "0009_x" }];
    const withUnknown = new Map(phases).set("0009_x", null);
    const result = compareJournals(
      "current",
      "previous",
      current,
      previous,
      withUnknown,
      "contract",
    );
    expect(result.compatible).toBe(false);
    expect(result.nonExpand).toEqual(["0003_d", "0009_x"]);
    expect(result.contract).toEqual(["0003_d"]);
  });
});
