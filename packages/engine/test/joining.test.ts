import { expect, test } from "vitest";
import { checkJoining, getPriceCeiling } from "../src/index.ts";
import { agile, cosy, flexible, freePhase, tracker } from "./tariffs.ts";

const today = "2026-12-25";
const smartHome = { "smart-meter": true, "half-hourly-readings": true };

test("says yes only when every requirement is met", () => {
  expect(checkJoining(agile, smartHome, today)).toMatchObject({ result: "yes", missing: [] });
  expect(checkJoining(agile, { ...smartHome, "smart-meter": false }, today)).toMatchObject({
    result: "no",
    missing: [["smart-meter"]]
  });
});

test("asks when an answer is missing", () => {
  expect(checkJoining(agile, { "smart-meter": true }, today)).toMatchObject({
    result: "check",
    unanswered: [["half-hourly-readings"]]
  });
});

test("one of several kinds of heating is enough", () => {
  const none = {
    ...smartHome,
    "heat-pump": false,
    "electric-boiler": false,
    "electric-radiators": false,
    "storage-heaters": false
  };
  expect(checkJoining(cosy, none, today).result).toBe("no");
  // Being the main heating is a condition that only the household can confirm.
  expect(checkJoining(cosy, { ...none, "storage-heaters": true }, today)).toMatchObject({
    result: "check",
    missing: [],
    unanswered: []
  });
  expect(checkJoining(cosy, { ...smartHome, "heat-pump": false }, today).missing).toEqual([]);
});

test("uses the price data when no rule is recorded", () => {
  const solar = { ...flexible, eligibility: { requires: ["solar" as const], notes: null } };
  expect(checkJoining(solar, { solar: false }, today)).toMatchObject({ result: "no", rule: null });
  expect(checkJoining(solar, { solar: true }, today).result).toBe("yes");
});

test("does not treat a tariff without any information as open to all", () => {
  expect(checkJoining(flexible, smartHome, today).result).toBe("check");
});

test("a recorded rule replaces the price data", () => {
  const wrong = { ...agile, eligibility: { requires: ["battery" as const], notes: null } };
  expect(checkJoining(wrong, { ...smartHome, battery: false }, today).result).toBe("yes");
});

test("flags a rule that is past review", () => {
  expect(checkJoining(agile, smartHome, today).isPastReview).toBe(false);
  expect(checkJoining(agile, smartHome, "2099-01-01").isPastReview).toBe(true);
});

test("gives the ceiling for each fuel", () => {
  expect(getPriceCeiling(tracker, "electricity", today)).toMatchObject({ pencePerKwh: 100 });
  expect(getPriceCeiling(tracker, "gas", today)).toMatchObject({ pencePerKwh: 30 });
  expect(getPriceCeiling(freePhase, "electricity", today)).toMatchObject({
    pencePerKwh: 75,
    vat: "included"
  });
  expect(getPriceCeiling(agile, "gas", today)).toBeNull();
  expect(getPriceCeiling(flexible, "electricity", today)).toBeNull();
});
