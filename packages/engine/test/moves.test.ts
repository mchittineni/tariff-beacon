import { expect, test } from "vitest";
import { checkMove } from "../src/index.ts";
import { agile, edfVariable, flexible, freePhase, go, goFixed, tracker } from "./tariffs.ts";

const allowed = { isAllowed: true, blockedBy: [] };

test("30 days on an Octopus smart tariff before moving to a different one", () => {
  const history = [{ tariff: go, from: "2026-12-01", to: null }];
  expect(checkMove(history, agile, "2026-12-30")).toMatchObject({
    isAllowed: false,
    allowedFrom: "2026-12-31",
    blockedBy: [{ rule: { id: "octopus-smart-minimum-stay" } }]
  });
  expect(checkMove(history, agile, "2026-12-31")).toMatchObject(allowed);
});

test("a move to a standard tariff is never held back", () => {
  const history = [{ tariff: go, from: "2026-12-01", to: null }];
  expect(checkMove(history, flexible, "2026-12-02")).toMatchObject(allowed);
});

test("30 days away from every Octopus smart tariff after leaving for a standard one", () => {
  const history = [
    { tariff: go, from: "2026-01-01", to: "2026-06-01" },
    { tariff: flexible, from: "2026-06-01", to: null }
  ];
  expect(checkMove(history, agile, "2026-06-10").allowedFrom).toBe("2026-07-01");
  expect(checkMove(history, go, "2026-06-10").allowedFrom).toBe("2026-07-01");
  expect(checkMove(history, agile, "2026-07-01")).toMatchObject(allowed);
});

test("the fixed and variable versions are one tariff", () => {
  const history = [
    { tariff: go, from: "2026-01-01", to: "2026-06-01" },
    { tariff: goFixed, from: "2026-06-01", to: null }
  ];
  expect(checkMove(history, agile, "2026-06-02")).toMatchObject(allowed);
  expect(checkMove(history, go, "2026-06-02")).toMatchObject(allowed);
});

test("nine months away from Tracker after leaving during the term", () => {
  const history = [
    { tariff: tracker, from: "2026-01-01", to: "2026-05-31", termEndsOn: "2027-01-01" },
    { tariff: flexible, from: "2026-05-31", to: null }
  ];
  // There is no 31 February.
  expect(checkMove(history, tracker, "2026-08-01")).toMatchObject({
    allowedFrom: "2027-02-28",
    blockedBy: [{ rule: { id: "octopus-tracker-rejoin-wait" } }]
  });
  expect(checkMove(history, agile, "2026-08-01")).toMatchObject(allowed);
});

test.each([
  ["2026-11-12", "2027-08-12"],
  ["2026-11-13", "2026-12-20"]
])("leaving Tracker on %s allows a return from %s", (to, allowedFrom) => {
  const history = [
    { tariff: tracker, from: "2026-01-01", to, termEndsOn: "2027-01-01" },
    { tariff: flexible, from: to, to: null }
  ];
  expect(checkMove(history, tracker, "2026-12-20").allowedFrom).toBe(allowedFrom);
});

test("assumes the full wait if the end of the term is not known", () => {
  const history = [{ tariff: tracker, from: "2026-01-01", to: "2026-12-20" }];
  expect(checkMove(history, tracker, "2026-12-25").allowedFrom).toBe("2027-09-20");
});

test("nine months away from FreePhase Dynamic, but not from other EDF tariffs", () => {
  const history = [
    { tariff: freePhase, from: "2026-03-01", to: "2026-06-15" },
    { tariff: edfVariable, from: "2026-06-15", to: null }
  ];
  expect(checkMove(history, freePhase, "2026-12-25").allowedFrom).toBe("2027-03-15");
  expect(checkMove(history, agile, "2026-12-25")).toMatchObject(allowed);
});

test("flags a move that relied on a rule past its review date", () => {
  const history = [{ tariff: go, from: "2026-12-01", to: null }];
  expect(checkMove(history, agile, "2099-01-01")).toMatchObject({ ...allowed, isPastReview: true });
  expect(checkMove(history, flexible, "2099-01-01").isPastReview).toBe(false);
});

test("rejects a history that cannot be right", () => {
  const open = { tariff: go, from: "2026-12-01", to: null };
  const later = { tariff: flexible, from: "2026-12-10", to: null };
  expect(() => checkMove([open, later], agile, "2026-12-25")).toThrow(RangeError);
  expect(() => checkMove([open], agile, "2026-11-01")).toThrow(RangeError);
});
