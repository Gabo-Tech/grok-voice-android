import assert from "node:assert/strict";
import { debtProgram } from "./financeMath.ts";
import { overdueBillPrompts, selectDebt } from "./financeDebt.ts";
import type { RateBook } from "./financeMath.ts";

const now = Date.UTC(2026, 10, 21, 12, 0);
const book: RateBook = {
  asOf: "2026-11-21",
  fetchedMs: now,
  perEur: { EUR: 1, CHF: 0.95, USD: 1.08 },
  manual: [],
};
const today = "2026-11-21";
const accounts = [
  { id: "bank", name: "ZKB", kind: "bank", currency: "CHF", shownBalanceMinor: 80_000 },
  { id: "card", name: "Abanca", kind: "credit_card", currency: "EUR", shownBalanceMinor: 10_000 },
  { id: "credit", name: "Swiss", kind: "credit_card", currency: "CHF", shownBalanceMinor: -4_000 },
  { id: "loan", name: "Car", kind: "loan", currency: "CHF", shownBalanceMinor: 25_000 },
  { id: "iou", name: "Ana", kind: "other_debt", currency: "CHF", shownBalanceMinor: 5_000 },
  { id: "fund", name: "Funds", kind: "investment", currency: "CHF", shownBalanceMinor: 40_000 },
];
const bills = [
  { id: "rent-due", name: "Rent", amountMinor: 3_000, currency: "CHF", date: "2026-11-01", direction: "expense", accountId: "bank", confirmed: true },
  { id: "rent-open", name: "Power", amountMinor: 800, currency: "CHF", date: today, direction: "expense", accountId: "bank" },
  { id: "future", name: "Internet", amountMinor: 9_000, currency: "CHF", date: "2026-12-01", direction: "expense", accountId: "bank", confirmed: true },
  { id: "card-bill", name: "Card bill", amountMinor: 10_000, currency: "EUR", date: "2026-11-10", direction: "expense", accountId: "card", confirmed: true },
  { id: "pay", name: "Loan payment", amountMinor: 2_000, currency: "CHF", date: "2026-11-02", direction: "payment", accountId: "loan", confirmed: true },
  { id: "income", name: "Salary", amountMinor: 50_000, currency: "CHF", date: "2026-11-01", direction: "income", accountId: "bank", confirmed: true },
];

const debt = selectDebt(accounts, bills, "CHF", book, now, today);
const cards = debt.slices.find((slice) => slice.id === "cards");
const loans = debt.slices.find((slice) => slice.id === "loans");
const people = debt.slices.find((slice) => slice.id === "people");
const overdue = debt.slices.find((slice) => slice.id === "bills");

assert.ok(cards && loans && people && overdue);
assert.equal(cards.items.length, 1);
assert.equal(cards.items[0].label, "Abanca");
assert.equal(loans.amountMinor, 25_000);
assert.equal(people.amountMinor, 5_000);
assert.equal(overdue.amountMinor, 3_000);
assert.equal(overdue.items.length, 1);
assert.equal(overdue.items[0].label, "Rent");
assert.equal(overdue.items.some((item) => item.label === "Power"), false);
assert.equal(overdue.items.some((item) => item.label === "Internet"), false);
assert.equal(overdue.items.some((item) => item.label === "Card bill"), false);
assert.equal(debt.slices.some((slice) => slice.items.some((item) => item.label === "Swiss")), false);
assert.equal(debt.amountMinor, cards.amountMinor + 25_000 + 5_000 + 3_000);
assert.ok(cards.amountMinor > 0);
assert.notEqual(cards.amountMinor, 10_000);
assert.equal(debt.natives.find((row) => row.currency === "EUR")?.amountMinor, 10_000);
assert.equal(debt.natives.some((row) => row.currency === "CHF"), false);

const unconfirmed = selectDebt(
  accounts,
  bills.map((bill) => ({ ...bill, confirmed: false })),
  "CHF",
  book,
  now,
  today,
);
assert.equal(unconfirmed.slices.some((slice) => slice.id === "bills"), false);
assert.equal(unconfirmed.amountMinor, cards.amountMinor + 25_000 + 5_000);

const assets = 80_000 + 40_000 + 4_000;
const net = assets - debt.amountMinor;
assert.equal(net, assets - debt.amountMinor);
assert.notEqual(net, assets + debt.amountMinor);

const same = selectDebt(accounts, bills, "CHF", book, now, today);
assert.equal(same.amountMinor, debt.amountMinor);
assert.deepEqual(same.slices.map((slice) => slice.id), debt.slices.map((slice) => slice.id));

const rentRule = {
  id: "rent",
  name: "Rent",
  direction: "expense",
  amountMinor: 300_000,
  currency: "chf",
  cadence: "monthly",
  startDate: "2026-09-01",
  nextDate: "2026-09-01",
  endKind: "none",
  status: "active",
  accountId: "bank",
  skippedDates: [] as string[],
  confirmedUnpaidDates: [] as string[],
};
const prompts = overdueBillPrompts([rentRule], [], accounts, today);
assert.deepEqual(prompts.map((row) => row.date), ["2026-09-01", "2026-10-01", "2026-11-01"]);
assert.equal(prompts[0].ruleId, "rent");
assert.equal(prompts[0].amountMinor, 300_000);
assert.equal(prompts[0].currency, "CHF");
assert.equal(prompts[0].key, "rent|2026-09-01");
assert.deepEqual(
  overdueBillPrompts([{ ...rentRule, confirmedUnpaidDates: ["2026-10-01"] }], [], accounts, today).map((row) => row.date),
  ["2026-09-01", "2026-11-01"],
);
const settledTx = [{ ruleId: "rent", occurrenceDate: "2026-09-01", date: "2026-09-01", amountMinor: 300_000, currency: "CHF", direction: "expense" }];
assert.deepEqual(
  overdueBillPrompts([rentRule], settledTx, accounts, today).map((row) => row.date),
  ["2026-10-01", "2026-11-01"],
);
assert.deepEqual(
  overdueBillPrompts([{ ...rentRule, skippedDates: ["2026-11-01"] }], [], accounts, today).map((row) => row.date),
  ["2026-09-01", "2026-10-01"],
);
assert.deepEqual(overdueBillPrompts([{ ...rentRule, accountId: "card" }], [], accounts, today), []);
assert.deepEqual(overdueBillPrompts([{ ...rentRule, direction: "income" }], [], accounts, today), []);
assert.deepEqual(overdueBillPrompts([{ ...rentRule, status: "paused" }], [], accounts, today), []);
assert.deepEqual(overdueBillPrompts([{ ...rentRule, startDate: "2026-12-01", nextDate: "2026-12-01" }], [], accounts, today), []);
assert.deepEqual(
  overdueBillPrompts([{ ...rentRule, nextDate: "2026-11-01" }], [], accounts, today).map((row) => row.date),
  ["2026-11-01"],
);
const longRun = overdueBillPrompts([{ ...rentRule, startDate: "2026-01-01", nextDate: "2026-01-01" }], [], accounts, today);
assert.equal(longRun.length, 11);
assert.equal(longRun[0].date, "2026-01-01");
assert.equal(longRun[10].date, "2026-11-01");

const car = debtProgram({ startDate: "2024-01-01", cadence: "monthly", endKind: "after_count", endCount: 48, paidCount: 1 }, "2026-11-21");
assert.equal(car.endKind, "after_count");
assert.equal(car.total, 48);
assert.equal(car.remaining, 47);
assert.equal(car.finished, false);
assert.equal(car.endDate, "2027-12-01");
const open = debtProgram({ startDate: "2024-01-01", cadence: "monthly", dueDate: "2026-12-01" }, "2026-11-21");
assert.equal(open.endKind, "none");
assert.equal(open.remaining, null);
assert.equal(open.finished, false);
const ended = debtProgram({ startDate: "2024-01-01", cadence: "monthly", endKind: "on_date", endDate: "2026-06-01" }, "2026-11-21");
assert.equal(ended.finished, true);
assert.equal(ended.endDate, "2026-06-01");
const kept = debtProgram({ dueDate: "2026-12-01", cadence: "monthly" }, "2026-11-21");
assert.equal(kept.endKind, "none");
