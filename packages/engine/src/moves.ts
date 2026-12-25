import {
  findTariffId,
  getRules,
  isPastReview,
  ruleFile,
  type Rule,
  type TariffIdentity
} from "@tariff-beacon/rules";

/** Time spent on one tariff. Dates are UK dates, such as 2026-12-25. */
export interface Stay {
  readonly tariff: TariffIdentity;
  /** The first day on the tariff. */
  readonly from: string;
  /** The first day off the tariff, or null if the household is still on it. */
  readonly to: string | null;
  /** When the fixed term ends or ended, if known. Some waits do not apply near the end. */
  readonly termEndsOn?: string;
}

export interface MoveCheck {
  readonly isAllowed: boolean;
  /** The first day on which the recorded rules allow the move. Never before the day asked for. */
  readonly allowedFrom: string;
  /** The rules that prevent the move on the day asked for. */
  readonly blockedBy: readonly { readonly rule: Rule; readonly until: string }[];
  /** True if a rule that was used is past its review date. */
  readonly isPastReview: boolean;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Uses the last day of the month if the date does not exist, so 31 May plus 9 months is 28 Feb. */
function addMonths(date: string, months: number): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10);
}

interface KnownStay {
  readonly id: string | null;
  readonly from: string;
  readonly to: string | null;
  readonly termEndsOn: string | undefined;
}

/** Joins stays on versions of one tariff, because a renewal does not restart the time spent. */
function joinStays(history: readonly Stay[], findId: (stay: Stay) => string | null): KnownStay[] {
  const stays: KnownStay[] = [];
  for (const stay of history.toSorted((a, b) => a.from.localeCompare(b.from))) {
    const id = findId(stay);
    const previous = stays.at(-1);
    if (previous && (previous.to === null || previous.to > stay.from)) {
      throw new RangeError("Only the last stay can be open, and stays cannot overlap");
    }
    const isRenewal = id !== null && previous?.id === id && previous.to === stay.from;
    if (isRenewal) stays.pop();
    stays.push({
      id,
      from: isRenewal ? previous.from : stay.from,
      to: stay.to,
      termEndsOn: stay.termEndsOn
    });
  }
  return stays;
}

/**
 * Checks if the recorded rules let a household move to a tariff on a date. Give the history of one
 * fuel, and leave out export tariffs. Exit fees and joining rules are separate.
 */
export function checkMove(
  history: readonly Stay[],
  target: TariffIdentity,
  date: string,
  file = ruleFile
): MoveCheck {
  const stays = joinStays(history, ({ tariff }) => findTariffId(tariff, file));
  const lastDate = stays.at(-1)?.to ?? stays.at(-1)?.from;
  if (lastDate && lastDate > date) throw new RangeError("The move cannot be before the history");

  const targetId = findTariffId(target, file);
  const current = stays.at(-1)?.to === null ? stays.at(-1) : undefined;
  const limits: { rule: Rule; until: string }[] = [];

  // Staying on the same tariff, or renewing it, is not a move.
  if (targetId && targetId !== current?.id) {
    for (const rule of getRules(targetId, "minimum-stay", file)) {
      if (current?.id && rule.tariffs.includes(current.id)) {
        limits.push({ rule, until: addDays(current.from, rule.days) });
      }
    }
    for (const rule of getRules(targetId, "rejoin-wait", file)) {
      for (const { id, to, termEndsOn } of stays) {
        if (!id || !to || !rule.tariffs.includes(id)) continue;
        if (rule.blocks === "same-tariff" && id !== targetId) continue;
        const { wait, freeDaysBeforeTermEnd: freeDays } = rule;
        if (freeDays !== null && termEndsOn && to >= addDays(termEndsOn, -freeDays)) continue;
        const until = "days" in wait ? addDays(to, wait.days) : addMonths(to, wait.months);
        limits.push({ rule, until });
      }
    }
  }

  const blockedBy = limits.filter(({ until }) => until > date);
  return {
    isAllowed: blockedBy.length === 0,
    allowedFrom: blockedBy.reduce((latest, { until }) => (until > latest ? until : latest), date),
    blockedBy,
    isPastReview: limits.some(({ rule }) => isPastReview(rule, date))
  };
}
