import { useMemo, useState } from "react";
import { BudgetSection } from "@/components/BudgetSection";
import { HoldingsChart } from "@/components/HoldingsChart";
import { financeSample } from "@/lib/financeSample";
import { paintColors, type EntityColor } from "@/lib/entityColor";
import { MoneyFlowPanel } from "@/components/MoneyFlowChart";
import { todayIso } from "@/components/FinanceDashboard";
import type { FinanceState } from "@/hooks/useFinance";
import type { FinanceAccount, FinanceBudget, FinanceCategory, FinanceRule, FinanceSnapshot, FinanceTransaction } from "@/lib/api";
import { emptyFinance } from "@/lib/money";
import "@/finance.css";

function iso(offset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function tx(partial: Pick<FinanceTransaction, "id" | "amountMinor" | "direction" | "category" | "date">): FinanceTransaction {
  return {
    currency: "CHF",
    subcategory: "",
    accountId: "bank",
    fromAccountId: "",
    notes: "",
    recurrence: "once",
    ruleId: "",
    createdMs: 1,
    updatedMs: 1,
    ...partial,
  };
}

function rule(partial: Pick<FinanceRule, "id" | "name" | "amountMinor" | "nextDate" | "category"> & { direction?: string }): FinanceRule {
  return {
    currency: "EUR",
    direction: partial.direction || "expense",
    cadence: "monthly",
    weekdays: [],
    accountId: "bank",
    notes: "",
    calendarEventId: "",
    updatedMs: 1,
    fromAccount: false,
    leadDays: 0,
    reminderId: 0,
    purpose: "recurring",
    status: "active",
    startDate: partial.nextDate,
    endKind: "none",
    endCount: 0,
    endDate: "",
    ...partial,
  };
}

const categories: FinanceCategory[] = [
  { name: "Salary", color: "#3caa68", kind: "income" },
  { name: "Dividends", color: "#1a7340", kind: "income" },
  { name: "Interest", color: "#0f5c34", kind: "income" },
  { name: "Side project", color: "#125a36", kind: "income" },
  { name: "Housing", color: "#4C78D8", kind: "expense" },
  { name: "Food", color: "#e07a74", kind: "expense" },
  { name: "Transport", color: "#e0b15a", kind: "expense" },
  { name: "Subscriptions", color: "#6aa8e0", kind: "expense" },
  { name: "Health", color: "#8e332d", kind: "expense" },
  { name: "Dining", color: "#94362f", kind: "expense" },
  { name: "Coffee", color: "#c4a484", kind: "expense" },
  { name: "Tips", color: "#d7a3c4", kind: "expense" },
  { name: "Funds", color: "#6a420c", kind: "investment" },
  { name: "Other income", color: "", kind: "income" },
  { name: "Groceries", color: "", kind: "expense" },
  { name: "Dining", color: "", kind: "expense" },
  { name: "vacuum cleaner", color: "", kind: "expense" },
];

function flowTransactions(empty: boolean): FinanceTransaction[] {
  const month = todayIso().slice(0, 7);
  const asked = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("data") || "";
  if (asked === "d1") return richMonth(month);
  if (asked === "d2") return deficitMonth(month);
  if (asked === "d3") return simpleMonth(month);
  if (asked === "d4") return emptyIncome(month);
  if (asked === "owner") return ownerMonth(month);
  const expenses = [
    tx({ id: "housing", amountMinor: 140000, direction: "expense", category: "Housing", date: `${month}-02` }),
    tx({ id: "food", amountMinor: 62000, direction: "expense", category: "Food", date: `${month}-04` }),
    tx({ id: "transport", amountMinor: 28000, direction: "expense", category: "Transport", date: `${month}-06` }),
    tx({ id: "subs", amountMinor: 19000, direction: "expense", category: "Subscriptions", date: `${month}-08` }),
    tx({ id: "coffee", amountMinor: 2000, direction: "expense", category: "Coffee", date: `${month}-09` }),
    tx({ id: "tips", amountMinor: 1500, direction: "expense", category: "Tips", date: `${month}-10` }),
  ];
  if (empty) return expenses;
  return [
    tx({ id: "salary-1", amountMinor: 420000, direction: "income", category: "Salary", date: `${month}-01` }),
    tx({ id: "salary-2", amountMinor: 180000, direction: "income", category: "Salary", date: `${month}-15` }),
    ...expenses,
  ];
}

/** Surplus month: two salaries, more income, eight expense types, an investment, and savings. */
function richMonth(month: string): FinanceTransaction[] {
  return [
    tx({ id: "salary-1", amountMinor: 420000, direction: "income", category: "Salary", date: `${month}-01` }),
    tx({ id: "salary-2", amountMinor: 180000, direction: "income", category: "Salary", date: `${month}-15` }),
    tx({ id: "div", amountMinor: 45000, direction: "income", category: "Dividends", date: `${month}-03` }),
    tx({ id: "interest", amountMinor: 8000, direction: "income", category: "Interest", date: `${month}-04` }),
    tx({ id: "side", amountMinor: 32000, direction: "income", category: "Side project", date: `${month}-20` }),
    tx({ id: "housing", amountMinor: 140000, direction: "expense", category: "Housing", date: `${month}-02` }),
    tx({ id: "food", amountMinor: 62000, direction: "expense", category: "Food", date: `${month}-05` }),
    tx({ id: "transport", amountMinor: 28000, direction: "expense", category: "Transport", date: `${month}-06` }),
    tx({ id: "subs", amountMinor: 19000, direction: "expense", category: "Subscriptions", date: `${month}-08` }),
    tx({ id: "health", amountMinor: 24000, direction: "expense", category: "Health", date: `${month}-09` }),
    tx({ id: "dining", amountMinor: 15000, direction: "expense", category: "Dining", date: `${month}-11` }),
    tx({ id: "coffee", amountMinor: 2000, direction: "expense", category: "Coffee", date: `${month}-12` }),
    tx({ id: "tips", amountMinor: 1500, direction: "expense", category: "Tips", date: `${month}-13` }),
    tx({ id: "funds", amountMinor: 80000, direction: "expense", category: "Funds", date: `${month}-18` }),
  ];
}

/** Spending and an investment are larger than income, so the chart draws a shortfall and no negative savings. */
function deficitMonth(month: string): FinanceTransaction[] {
  return [
    tx({ id: "salary", amountMinor: 200000, direction: "income", category: "Salary", date: `${month}-01` }),
    tx({ id: "div", amountMinor: 15000, direction: "income", category: "Dividends", date: `${month}-03` }),
    tx({ id: "housing", amountMinor: 140000, direction: "expense", category: "Housing", date: `${month}-02` }),
    tx({ id: "food", amountMinor: 80000, direction: "expense", category: "Food", date: `${month}-05` }),
    tx({ id: "transport", amountMinor: 40000, direction: "expense", category: "Transport", date: `${month}-06` }),
    tx({ id: "health", amountMinor: 30000, direction: "expense", category: "Health", date: `${month}-09` }),
    tx({ id: "dining", amountMinor: 22000, direction: "expense", category: "Dining", date: `${month}-11` }),
    tx({ id: "funds", amountMinor: 25000, direction: "expense", category: "Funds", date: `${month}-18` }),
  ];
}

function simpleMonth(month: string): FinanceTransaction[] {
  return [
    tx({ id: "salary", amountMinor: 420000, direction: "income", category: "Salary", date: `${month}-01` }),
    tx({ id: "housing", amountMinor: 140000, direction: "expense", category: "Housing", date: `${month}-02` }),
    tx({ id: "food", amountMinor: 62000, direction: "expense", category: "Food", date: `${month}-04` }),
    tx({ id: "transport", amountMinor: 28000, direction: "expense", category: "Transport", date: `${month}-06` }),
  ];
}

/** Phone-sized month: a large salary, a tiny other income, savings, debt, and a few small spends. */
function ownerMonth(month: string): FinanceTransaction[] {
  return [
    tx({ id: "salary", amountMinor: 643950, direction: "income", category: "Salary", date: `${month}-01` }),
    tx({ id: "other", amountMinor: 3482, direction: "income", category: "Other income", date: `${month}-03` }),
    tx({ id: "debt", amountMinor: 146650, direction: "payment", category: "Debt payments", date: `${month}-04` }),
    tx({ id: "vacuum", amountMinor: 35800, direction: "expense", category: "vacuum cleaner", date: `${month}-05` }),
    tx({ id: "groceries", amountMinor: 18640, direction: "expense", category: "Groceries", date: `${month}-06` }),
    tx({ id: "transport", amountMinor: 14220, direction: "expense", category: "Transport", date: `${month}-07` }),
    tx({ id: "dining", amountMinor: 7815, direction: "expense", category: "Dining", date: `${month}-08` }),
    tx({ id: "health", amountMinor: 2240, direction: "expense", category: "Health", date: `${month}-09` }),
    tx({ id: "coffee", amountMinor: 1240, direction: "expense", category: "Coffee", date: `${month}-10` }),
    tx({ id: "tips", amountMinor: 480, direction: "expense", category: "Tips", date: `${month}-11` }),
  ];
}

function emptyIncome(month: string): FinanceTransaction[] {
  return [
    tx({ id: "housing", amountMinor: 140000, direction: "expense", category: "Housing", date: `${month}-02` }),
    tx({ id: "food", amountMinor: 62000, direction: "expense", category: "Food", date: `${month}-04` }),
    tx({ id: "transport", amountMinor: 28000, direction: "expense", category: "Transport", date: `${month}-06` }),
    tx({ id: "subs", amountMinor: 19000, direction: "expense", category: "Subscriptions", date: `${month}-08` }),
  ];
}

function FlowShot({ empty }: { empty: boolean }) {
  return (
    <div className="finance min-h-screen bg-[var(--surface-0)] px-4 py-6 text-[var(--text-primary)]">
      <MoneyFlowPanel transactions={flowTransactions(empty)} accounts={[] as FinanceAccount[]} categories={categories} display="CHF" />
    </div>
  );
}

function planFinance(empty: boolean): FinanceState {
  const month = todayIso().slice(0, 7);
  const base = emptyFinance("en-CH");
  const budget: FinanceBudget = {
    id: "b1",
    period: month,
    currency: "CHF",
    copyForward: true,
    notify: false,
    warned: [],
    updatedMs: 1,
    lines: [
      { id: "l0", role: "income", category: "Salary", subcategory: "", label: "", amountMinor: 420000, currency: "CHF" },
      { id: "l1", role: "expense", category: "Housing", subcategory: "", label: "", amountMinor: 150000, currency: "CHF" },
      { id: "l2", role: "expense", category: "Food", subcategory: "", label: "", amountMinor: 80000, currency: "CHF" },
      { id: "l3", role: "expense", category: "Transport", subcategory: "", label: "", amountMinor: 40000, currency: "CHF" },
      { id: "l4", role: "savings", category: "Savings", subcategory: "", label: "", amountMinor: 50000, currency: "CHF" },
    ],
  };
  const snapshot: FinanceSnapshot = {
    ...base,
    defaultCurrency: "CHF",
    period: month,
    categories,
    transactions: empty
      ? []
      : [
          tx({ id: "pay-a", amountMinor: 420000, direction: "income", category: "Salary", date: `${month}-01` }),
          tx({ id: "housing-a", amountMinor: 140000, direction: "expense", category: "Housing", date: `${month}-02` }),
          tx({ id: "food-a", amountMinor: 41000, direction: "expense", category: "Food", date: `${month}-04` }),
        ],
    rules: empty
      ? []
      : [
          rule({ id: "cyber", name: "Cyber payment", amountMinor: 28000, nextDate: iso(0), category: "Subscriptions" }),
          rule({ id: "abanca", name: "Abanca payment", amountMinor: 1035, nextDate: iso(9), category: "Housing" }),
        ],
    budgets: empty ? [] : [budget],
    fx: { asOf: todayIso(), fetchedMs: Date.now(), stale: false, perEur: [{ currency: "EUR", perEur: 1 }, { currency: "CHF", perEur: 0.95 }], manual: [] },
  };
  const noop = () => undefined;
  const saved = async () => true;
  return {
    snapshot,
    error: null,
    busy: false,
    refreshing: false,
    inApp: false,
    load: noop,
    saveAccount: saved,
    saveTransaction: saved,
    saveRule: saved,
    saveBudget: saved,
    removeAccount: saved,
    removeTransaction: saved,
    removeRule: saved,
    setDefaultCurrency: noop,
    renameCategory: saved,
    editCategory: saved,
    markPaid: saved,
    confirmUnpaid: saved,
    scheduleAction: saved,
    refreshRates: noop,
    refreshPrices: async () => "",
    refreshHolding: async () => "",
    setHoldingProvider: noop,
    setManualRate: noop,
    setPriceProvider: noop,
    exportPdf: async () => ({ fileName: "", dataB64: "", shared: false, pages: 0 }),
    setError: noop,
    paintColor: noop,
  } as FinanceState;
}

function PlanShot({ empty }: { empty: boolean }) {
  const finance = useMemo(() => planFinance(empty), [empty]);
  return (
    <div className="finance min-h-screen bg-[var(--surface-0)] px-4 py-6 text-[var(--text-primary)]">
      <div className="plan-board" data-shot="plan">
        <BudgetSection finance={finance} />
      </div>
    </div>
  );
}

function HoldingsShot({ open }: { open: "" | "donut" | "line" }) {
  const sample = financeSample("CHF");
  const [colors, setColors] = useState<EntityColor[]>([
    { kind: "account", id: "quanloop", color: "#009E73" },
    { kind: "account", id: "xmr", color: "#0072B2" },
    { kind: "account", id: "silver", color: "#9A5C00" },
    { kind: "account", id: "zano", color: "#A84B86" },
    { kind: "account", id: "epic", color: "#C44E00" },
    { kind: "account", id: "rolex", color: "#1F7A6E" },
  ]);
  return (
    <div className="finance min-h-screen bg-[var(--surface-0)] px-4 py-6 text-[var(--text-primary)]">
      <HoldingsChart
        accounts={sample.accounts}
        display="CHF"
        fx={sample.fx}
        prices={sample.prices}
        history={sample.history}
        entityColors={colors}
        openSheet={open}
        onRecolor={() => undefined}
        onPaint={(kind, id, color) => setColors((current) => paintColors(current, kind, id, color))}
      />
    </div>
  );
}

export function ShotPage({ kind }: { kind: string }) {
  if (kind === "flow-empty") return <FlowShot empty />;
  if (kind === "plan-full") return <PlanShot empty={false} />;
  if (kind === "plan-empty") return <PlanShot empty />;
  if (kind === "holdings-line") return <HoldingsShot open="" />;
  if (kind === "holdings-donut") return <HoldingsShot open="" />;
  if (kind === "holdings-color") return <HoldingsShot open="donut" />;
  return <FlowShot empty={false} />;
}
