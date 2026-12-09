import { convertMinor, type RateBook } from "./financeMath.ts";
import { compactLabeled, flowPercent, minorExponent } from "./money.ts";
import { inBounds } from "./chartPeriod.ts";
import type { CategoryRecord } from "./financeCategories.ts";

export interface FlowTx {
  amountMinor: number;
  currency: string;
  direction: string;
  category: string;
  subcategory?: string;
  /** Free-text description. It never becomes a sankey node on its own. */
  notes?: string;
  date: string;
  accountKind?: string;
  fromKind?: string;
  /** Kept for callers. Unlinked payments are not drawn as a source named Spending. */
  accountName?: string;
}

export interface FlowLabels {
  income: string;
  totalIncome: string;
  totalSpending: string;
  shortfall: string;
  drawn: string;
  total: string;
  surplus: string;
  other: string;
  otherIncome: string;
  uncategorized: string;
  debt: string;
  savings: string;
  investments: string;
  card: string;
  cash: string;
  bank: string;
  spending: string;
}

export interface FlowOriginal {
  amountMinor: number;
  currency: string;
}

export interface FlowNode {
  id: string;
  label: string;
  role: "source" | "pool" | "hub" | "sink" | "child";
  kind: string;
  amountMinor: number;
  /** Share of the column this node belongs to. Income sources share the inflow. Expenses share spending. */
  share: number;
  color: string;
  /** Rest, the grouped tail, is set in italic. */
  italic?: boolean;
  originals: FlowOriginal[];
  members: Array<{ id: string; label: string; amountMinor: number; originals: FlowOriginal[] }>;
  /** Subcategories. Empty when this category has no split. */
  children: Array<{ id: string; label: string; amountMinor: number; originals: FlowOriginal[] }>;
  /** Portrait hub only. A gray line under the amount, such as "Spending CHF 2.5k · 42%". */
  caption?: string;
}

export interface FlowLink {
  source: string;
  target: string;
  amountMinor: number;
}

export type FlowGroup = "category" | "entry";

export type MoneyFlow =
  | { state: "empty" }
  | { state: "needs-rate"; missing: string[] }
  | {
      state: "ready";
      currency: string;
      incomeMinor: number;
      spendingMinor: number;
      investmentMinor: number;
      /** Card and loan payments. Not part of spendingMinor, so spending matches Activity expenses. */
      debtMinor: number;
      /** Negative when spending, debt payments, and investments exceed income. */
      savingsMinor: number;
      /** Unpaid card and loan balances, in the display currency. Not a flow. */
      owed: Array<{ name: string; amountMinor: number }>;
      noIncome: boolean;
      nodes: FlowNode[];
      links: FlowLink[];
      uncategorizedMinor: number;
    };

const DEFAULT_LABELS: FlowLabels = {
  income: "Income",
  totalIncome: "Total income",
  totalSpending: "Total spending",
  shortfall: "Shortfall / From savings",
  drawn: "From savings",
  total: "Total",
  surplus: "Surplus",
  other: "Rest",
  otherIncome: "Other income",
  uncategorized: "Uncategorized",
  debt: "Debt payments",
  savings: "Savings",
  investments: "Investments",
  card: "Card",
  cash: "Cash",
  bank: "Bank",
  spending: "Spending",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const INCOME_COLORS = ["var(--flow-in-1)", "var(--flow-in-2)", "var(--flow-in-3)", "var(--flow-in-4)", "var(--flow-in-5)", "var(--flow-in-6)", "var(--flow-in-7)", "var(--flow-in-8)"];
const SPEND_COLORS = ["var(--flow-out-1)", "var(--flow-out-2)", "var(--flow-out-3)", "var(--flow-out-4)", "var(--flow-out-5)", "var(--flow-out-6)", "var(--flow-out-7)", "var(--flow-out-8)"];

function fold(value: string): string {
  return value.trim().toLowerCase();
}

function categoryOf(categories: CategoryRecord[], name: string): CategoryRecord | undefined {
  return categories.find((row) => fold(row.name) === fold(name));
}

interface Bucket {
  id: string;
  label: string;
  kind: string;
  amount: number;
  originals: Map<string, number>;
  order: number;
  children: Map<string, Bucket>;
  members?: Bucket[];
  italic?: boolean;
  /** Category name, so two "Salary 1 Nov" entries share Salary until one is painted. */
  colorKey?: string;
}

function remember(bucket: Bucket, converted: number, original: number, currency: string, display: string) {
  bucket.amount += converted;
  const code = currency.toUpperCase();
  if (!code || code === display) return;
  bucket.originals.set(code, (bucket.originals.get(code) || 0) + original);
}

function originalsOf(bucket: Bucket): FlowOriginal[] {
  return [...bucket.originals.entries()]
    .map(([currency, amountMinor]) => ({ currency, amountMinor }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

function paint(map: Map<string, Bucket>, id: string, label: string, kind: string, order: number) {
  const found = map.get(id);
  if (found) return found;
  const bucket: Bucket = { id, label, kind, amount: 0, originals: new Map(), order, children: new Map() };
  map.set(id, bucket);
  return bucket;
}

/**
 * Income sources flow into Total income, then out to Total spending, Investments, and Savings.
 * Total income is actual income only. A shortfall joins on the spending side. It is never
 * drawn as income. When income is zero there is no Total income node: shortfall flows
 * straight into Total spending. It is never a fake income source named Spending.
 * A card charge is an expense. Paying that card is spending, not a second expense category named Spending.
 * Amounts are converted into `display`. A missing rate stops the chart instead of assuming 1:1.
 */
export function buildMoneyFlow(
  txs: FlowTx[],
  opts: {
    categories?: CategoryRecord[];
    display: string;
    book: RateBook | null;
    nowMs: number;
    start?: string;
    end?: string;
    threshold?: number;
    expandedOther?: boolean;
    nodeColors?: Record<string, string>;
    labels?: Partial<FlowLabels>;
    /** Category groups by type. Entry gives each transaction its own node. */
    group?: FlowGroup | "source";
    /** Current balances. Shown beside the chart, not drawn as income or spending. */
    owed?: Array<{ name: string; amountMinor: number; currency: string }>;
    /** Twelve short month names, January first. Entry labels use these. */
    months?: string[];
  },
): MoneyFlow {
  const display = opts.display.trim().toUpperCase();
  const labels = { ...DEFAULT_LABELS, ...opts.labels };
  const categories = opts.categories || [];
  const threshold = opts.threshold ?? 0.03;
  const months = opts.months && opts.months.length === 12 ? opts.months : MONTHS;
  const missing = new Set<string>();
  const sources = new Map<string, Bucket>();
  const spends = new Map<string, Bucket>();
  const debts = new Map<string, Bucket>();
  const invests = new Map<string, Bucket>();
  const group: FlowGroup = opts.group === "entry" || opts.group === "source" ? "entry" : "category";
  let seq = 0;

  const paintChild = (parent: Bucket, label: string) => {
    const id = `sub:${parent.id}:${fold(label)}`;
    const found = parent.children.get(id);
    if (found) return found;
    const bucket: Bucket = { id, label, kind: "child", amount: 0, originals: new Map(), order: parent.children.size, children: new Map() };
    parent.children.set(id, bucket);
    return bucket;
  };

  for (const tx of txs) {
    if (!tx.currency || !tx.amountMinor || tx.amountMinor <= 0) continue;
    if (!inBounds(tx.date, opts.start || "", opts.end || "")) continue;
    const saved = categoryOf(categories, tx.category);
    const kind = sinkKind(tx, saved?.kind || "");
    if (kind === "ignore" || kind === "savings") continue;
    const converted = convertMinor(tx.amountMinor, tx.currency, display, opts.book, opts.nowMs);
    if (!converted) {
      missing.add(tx.currency.toUpperCase());
      continue;
    }
    const placed = placeCategory(tx, categories, labels);
    if (kind === "income") {
      const name = group === "entry" ? entryLabel(placed.source, tx.date, months) : placed.source;
      const id = group === "entry" ? `in:${fold(name)}:${tx.date}:${seq++}` : `in:${fold(placed.source)}`;
      const bucket = paint(sources, id, name, "income", saved?.order ?? 100);
      bucket.colorKey = placed.source;
      remember(bucket, converted.amountMinor, tx.amountMinor, tx.currency, display);
      continue;
    }
    const map = kind === "investment" ? invests : kind === "debt" ? debts : spends;
    const fallback = kind === "debt" ? labels.debt : kind === "investment" ? labels.investments : placed.parent;
    const named = group === "entry"
      ? entryLabel(placed.parent || fallback, tx.date, months)
      : kind === "debt" && !tx.category.trim() && !tx.subcategory?.trim()
        ? labels.debt
        : kind === "investment" && !tx.category.trim()
          ? labels.investments
          : placed.parent || fallback;
    const id = group === "entry" ? `out:${kind}:${fold(named)}:${tx.date}:${seq++}` : `out:${kind}:${fold(named)}`;
    const bucket = paint(map, id, named, kind, saved?.order ?? 100);
    bucket.colorKey = placed.parent || fallback;
    remember(bucket, converted.amountMinor, tx.amountMinor, tx.currency, display);
    if (group !== "entry" && placed.child && kind !== "investment") {
      const child = paintChild(bucket, placed.child);
      remember(child, converted.amountMinor, tx.amountMinor, tx.currency, display);
    }
  }

  if (missing.size > 0 && sources.size === 0 && spends.size === 0 && debts.size === 0 && invests.size === 0) {
    return { state: "needs-rate", missing: [...missing].sort() };
  }
  if (missing.size > 0) return { state: "needs-rate", missing: [...missing].sort() };

  const incomeMinor = sumMap(sources);
  const spendingMinor = sumMap(spends);
  const debtMinor = sumMap(debts);
  const investmentMinor = sumMap(invests);
  if (incomeMinor === 0 && spendingMinor === 0 && debtMinor === 0 && investmentMinor === 0) return { state: "empty" };

  const savingsMinor = incomeMinor - spendingMinor - debtMinor - investmentMinor;
  const shortfall = savingsMinor < 0 ? -savingsMinor : 0;
  const inflow = incomeMinor + shortfall;

  const base = incomeMinor || 1;
  let sourceList = groupRest([...sources.values()], base, threshold, Boolean(opts.expandedOther), "in:rest", labels.otherIncome || labels.other, "income");
  if (shortfall > 0) {
    sourceList.push({ id: "in:shortfall", label: labels.shortfall, kind: "drawn", amount: shortfall, originals: new Map(), order: -1, children: new Map() });
  }
  let spendList = groupRest([...spends.values()], spendingMinor || 1, threshold, Boolean(opts.expandedOther), "out:rest", labels.other, "expense");
  let debtList = groupRest([...debts.values()], debtMinor || 1, threshold, Boolean(opts.expandedOther), "debt:rest", labels.other, "debt");
  const fanInvest = group === "entry" || invests.size > 1;
  let investList = fanInvest ? groupRest([...invests.values()], investmentMinor || 1, threshold, Boolean(opts.expandedOther), "inv:rest", labels.other, "investment") : [];
  spendList = foldUncategorized(spendList, labels, spendingMinor || 1);

  const rampIndex = new Map<string, number>();
  const colorFor = (bucket: Bucket, family: "in" | "out" | "save" | "invest" | "pool" | "spend" | "short", index: number) => {
    const catalog = categories.find((row) => fold(row.name) === fold(bucket.colorKey || "") || fold(row.name) === fold(bucket.label))?.color || "";
    const painted = [bucket.id, bucket.label, bucket.colorKey]
      .map((key) => (key ? opts.nodeColors?.[key] : ""))
      .find((color) => color && isFlowColor(color));
    const custom = painted || (isFlowColor(catalog) ? catalog : "");
    if (custom) return custom;
    if (family === "pool") return "var(--flow-in)";
    if (family === "spend") return "var(--flow-out)";
    if (family === "save") return "var(--flow-save)";
    if (family === "invest") return "var(--flow-invest)";
    if (family === "short") return "var(--flow-short)";
    const ramp = family === "in" ? INCOME_COLORS : SPEND_COLORS;
    const key = `${family}:${fold(bucket.colorKey || bucket.id)}`;
    const known = rampIndex.get(key);
    const slot = known == null ? index : known;
    if (known == null) rampIndex.set(key, slot);
    return ramp[slot % ramp.length];
  };
  const plain = (id: string, label: string, kind: string, amount: number): Bucket => ({
    id,
    label,
    kind,
    amount,
    originals: new Map(),
    order: 0,
    children: new Map(),
    colorKey: id,
  });

  const toNode = (bucket: Bucket, role: FlowNode["role"], shareBase: number, color: string): FlowNode => ({
    id: bucket.id,
    label: bucket.label,
    role,
    kind: bucket.kind,
    amountMinor: bucket.amount,
    share: shareBase > 0 ? bucket.amount / shareBase : 0,
    color,
    italic: Boolean(bucket.italic),
    originals: originalsOf(bucket),
    members: (bucket.members || []).map((row) => ({ id: row.id, label: row.label, amountMinor: row.amount, originals: originalsOf(row) })),
    children: childRows(bucket),
  });
  const childRows = (bucket: Bucket) => {
    const kids = [...bucket.children.values()].filter((row) => row.amount > 0);
    const covered = kids.reduce((sum, row) => sum + row.amount, 0);
    if (kids.length === 0 || covered !== bucket.amount) return [];
    return kids.map((row) => ({ id: row.id, label: row.label, amountMinor: row.amount, originals: originalsOf(row) }));
  };

  sourceList = sourceList.filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  spendList = spendList.filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  debtList = debtList.filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  investList = investList.filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));

  let inPaint = 0;
  let outPaint = 0;
  const incomeBase = incomeMinor > 0 ? incomeMinor : inflow || 1;
  const sourceNodes = sourceList.map((row) => toNode(row, "source", incomeBase, row.kind === "drawn" ? colorFor(row, "short", 0) : colorFor(row, "in", inPaint++)));
  const spendNodes = spendList.map((row) => toNode(row, "sink", incomeBase, colorFor(row, "out", outPaint++)));
  const debtNodes = debtList.map((row) => toNode(row, "sink", incomeBase, colorFor(row, "out", outPaint++)));
  const investNodes = investList.map((row) => toNode(row, "sink", incomeBase, colorFor(row, "invest", 0)));
  const poolNode = incomeMinor > 0
    ? toNode(
        plain("pool", labels.totalIncome, "pool", incomeMinor),
        "pool",
        incomeMinor,
        colorFor(plain("pool", labels.totalIncome, "pool", incomeMinor), "pool", 0),
      )
    : null;
  const hubs: FlowNode[] = [];
  if (spendingMinor > 0) {
    hubs.push(toNode(
      plain("spend", labels.totalSpending, "spending", spendingMinor),
      "hub",
      incomeBase,
      colorFor(plain("spend", labels.totalSpending, "spending", spendingMinor), "spend", 0),
    ));
  }
  if (debtMinor > 0) {
    hubs.push(toNode(
      plain("debt", labels.debt, "debts", debtMinor),
      "hub",
      incomeBase,
      colorFor(plain("debt", labels.debt, "debts", debtMinor), "spend", 0),
    ));
  }
  if (investmentMinor > 0) {
    hubs.push(toNode(
      plain("invest", labels.investments, "investment", investmentMinor),
      "hub",
      incomeBase,
      colorFor(plain("invest", labels.investments, "investment", investmentMinor), "invest", 0),
    ));
  }
  if (savingsMinor > 0) {
    hubs.push(toNode(
      plain("save", labels.savings, "savings", savingsMinor),
      "hub",
      incomeBase,
      colorFor(plain("save", labels.savings, "savings", savingsMinor), "save", 0),
    ));
  }
  const childNodes: FlowNode[] = spendNodes.flatMap((node) =>
    node.children.map((child, index) => ({
      id: child.id,
      label: child.label,
      role: "child" as const,
      kind: "child",
      amountMinor: child.amountMinor,
      share: incomeBase > 0 ? child.amountMinor / incomeBase : 0,
      color: SPEND_COLORS[(outPaint + index) % SPEND_COLORS.length],
      originals: child.originals,
      members: [],
      children: [],
    })),
  );
  const nodes = [...sourceNodes, ...(poolNode ? [poolNode] : []), ...hubs, ...spendNodes, ...debtNodes, ...investNodes, ...childNodes];
  const links: FlowLink[] = [
    ...sourceNodes.filter((row) => row.kind !== "drawn").map((row) => ({ source: row.id, target: "pool", amountMinor: row.amountMinor })),
    ...fundedLinks(incomeMinor, shortfall, spendingMinor, debtMinor, investmentMinor, savingsMinor),
    ...spendNodes.map((row) => ({ source: "spend", target: row.id, amountMinor: row.amountMinor })),
    ...debtNodes.map((row) => ({ source: "debt", target: row.id, amountMinor: row.amountMinor })),
    ...investNodes.map((row) => ({ source: "invest", target: row.id, amountMinor: row.amountMinor })),
    ...spendNodes.flatMap((node) => node.children.map((child) => ({ source: node.id, target: child.id, amountMinor: child.amountMinor }))),
  ].filter((link) => link.amountMinor > 0 && (link.source !== "pool" || incomeMinor > 0));
  const uncategorizedMinor = spendNodes.filter((row) => fold(row.label) === fold(labels.uncategorized)).reduce((sum, row) => sum + row.amountMinor, 0);
  return {
    state: "ready",
    currency: display,
    incomeMinor,
      spendingMinor,
      investmentMinor,
      debtMinor,
      savingsMinor,
      owed: owedInDisplay(opts.owed || [], display, opts.book, opts.nowMs),
      noIncome: incomeMinor === 0,
    nodes,
    links,
    uncategorizedMinor,
  };
}

function sumMap(map: Map<string, Bucket>): number {
  return [...map.values()].reduce((sum, row) => sum + row.amount, 0);
}

function isFlowColor(color: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(color) || color.startsWith("var(");
}

function owedInDisplay(
  rows: Array<{ name: string; amountMinor: number; currency: string }>,
  display: string,
  book: RateBook | null,
  nowMs: number,
): Array<{ name: string; amountMinor: number }> {
  const owed: Array<{ name: string; amountMinor: number }> = [];
  for (const row of rows) {
    if (!row.name.trim() || row.amountMinor <= 0) continue;
    const converted = convertMinor(row.amountMinor, row.currency || display, display, book, nowMs);
    if (!converted || converted.amountMinor <= 0) continue;
    owed.push({ name: row.name.trim(), amountMinor: converted.amountMinor });
  }
  return owed.sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name));
}

/** Income covers spending, then debt payments, then investments, then savings. Shortfall covers whatever income did not. */
function fundedLinks(income: number, shortfall: number, spending: number, debt: number, investment: number, savings: number): FlowLink[] {
  let incomeLeft = Math.max(0, income);
  let shortLeft = Math.max(0, shortfall);
  const links: FlowLink[] = [];
  const fund = (id: string, need: number) => {
    const wanted = Math.max(0, need);
    const fromIncome = Math.min(incomeLeft, wanted);
    incomeLeft -= fromIncome;
    const fromShort = Math.min(shortLeft, wanted - fromIncome);
    shortLeft -= fromShort;
    if (fromIncome > 0) links.push({ source: "pool", target: id, amountMinor: fromIncome });
    if (fromShort > 0) links.push({ source: "in:shortfall", target: id, amountMinor: fromShort });
  };
  fund("spend", spending);
  fund("debt", debt);
  fund("invest", investment);
  fund("save", savings);
  return links;
}

function groupRest(rows: Bucket[], base: number, threshold: number, expanded: boolean, id: string, label: string, kind: string): Bucket[] {
  const live = rows.filter((row) => row.amount > 0);
  if (expanded) return live;
  const small = live.filter((row) => row.kind !== "drawn" && row.amount / (base || 1) < threshold);
  const large = live.filter((row) => !small.includes(row));
  if (small.length === 0 || large.length === 0) return live;
  const other: Bucket = { id, label, kind, amount: 0, originals: new Map(), order: 9_000, children: new Map(), members: small, italic: true };
  for (const row of small) {
    other.amount += row.amount;
    for (const [code, amount] of row.originals) other.originals.set(code, (other.originals.get(code) || 0) + amount);
  }
  return [...large, other];
}

function foldUncategorized(rows: Bucket[], labels: FlowLabels, base: number): Bucket[] {
  const other = rows.find((row) => row.id === "out:rest");
  const unc = rows.find((row) => fold(row.label) === fold(labels.uncategorized));
  if (!other || !unc || unc.amount / (base || 1) >= 0.08) return rows;
  other.amount += unc.amount;
  for (const [code, amount] of unc.originals) other.originals.set(code, (other.originals.get(code) || 0) + amount);
  other.members = [...(other.members || []), unc];
  return rows.filter((row) => row !== unc);
}

function entryLabel(name: string, date: string, months: string[]): string {
  const day = Number(date.slice(8, 10));
  const month = months[Number(date.slice(5, 7)) - 1] || "";
  const when = Number.isFinite(day) && day > 0 ? `${day} ${month}`.trim() : month;
  return [name.trim(), when].filter(Boolean).join(" ");
}

const SUGGESTED = new Set([
  "salary",
  "freelance",
  "dividends",
  "interest",
  "gifts",
  "refunds",
  "other income",
  "housing",
  "food",
  "groceries",
  "transport",
  "subscriptions",
  "health",
  "savings",
  "investing",
  "investments",
  "debt payments",
  "uncategorized",
]);

const HINTS: Array<{ re: RegExp; name: string }> = [
  { re: /vacuum|cleaner|purifier|\bair\b|rent|alquiler|miete|lloguer|renda|housing|habitatge|vivienda/, name: "Housing" },
  { re: /groc|supermerc|mercad/, name: "Groceries" },
  { re: /food|comida|essen|restaurant|coffee|cafe|café/, name: "Food" },
  { re: /uber|taxi|transport|transit|\bbus\b/, name: "Transport" },
  { re: /salary|sueldo|gehalt|nomina|nòmina/, name: "Salary" },
];

/** A product phrase such as "vacuum cleaner" is a description, not a category. A one-word category such as Coffee stays. */
function looksDescribed(name: string): boolean {
  const folded = fold(name);
  if (!folded || SUGGESTED.has(folded)) return false;
  const words = folded.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return true;
  return /^(vacuum|cleaner|purifier)$/.test(folded);
}

function hintedName(text: string): string {
  const folded = fold(text);
  if (!folded) return "";
  return HINTS.find((row) => row.re.test(folded))?.name || "";
}

/**
 * By-category nodes are catalog categories and their subcategories.
 * A description stored in the category field is mapped onto a real category, or Uncategorized.
 */
function placeCategory(tx: FlowTx, categories: CategoryRecord[], labels: FlowLabels): { source: string; parent: string; child: string } {
  const named = tx.category.trim();
  const sub = (tx.subcategory || "").trim();
  const notes = (tx.notes || "").trim();
  const record = named ? categoryOf(categories, named) : undefined;
  let parent = "";
  let child = "";
  if (record?.parent) {
    const owner = categoryOf(categories, record.parent);
    parent = owner?.name || record.parent;
    child = record.name;
  } else if (record && !record.parent) {
    parent = record.name;
  } else if (named) {
    if (looksDescribed(named)) {
      const hint = hintedName(`${named} ${sub} ${notes}`);
      parent = hint ? categoryOf(categories, hint)?.name || hint : named;
    } else {
      parent = record?.name || named;
    }
  } else {
    const hint = hintedName(`${sub} ${notes}`);
    parent = hint ? categoryOf(categories, hint)?.name || hint : labels.uncategorized;
  }
  if (!parent.trim()) parent = labels.uncategorized;
  if (!child && sub && !looksDescribed(sub)) {
    const subRecord = categoryOf(categories, sub);
    if (!subRecord?.parent || fold(subRecord.parent) === fold(parent)) child = subRecord?.name || sub;
  }
  if (child && fold(child) === fold(parent)) child = "";
  const source = child && !record?.parent && fold(named) === fold(parent) ? child : parent;
  return { source: kindIncomeLabel(tx, source, labels), parent, child };
}

function kindIncomeLabel(tx: FlowTx, source: string, labels: FlowLabels): string {
  if (tx.direction !== "income") return source;
  const sub = (tx.subcategory || "").trim();
  return sub || source || labels.uncategorized;
}

function sinkKind(tx: FlowTx, categoryKind: string): "income" | "expense" | "savings" | "investment" | "debt" | "ignore" {
  if (tx.direction === "income") return "income";
  if (tx.direction === "payment") return "debt";
  if (tx.direction === "transfer") {
    if (tx.accountKind === "investment" || categoryKind === "investment") return "investment";
    if (categoryKind === "savings") return "savings";
    return "ignore";
  }
  if (tx.direction !== "expense") return "ignore";
  if (categoryKind === "savings") return "savings";
  if (categoryKind === "investment") return "investment";
  return "expense";
}

export interface SankeyFrame {
  width: number;
  height: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  plot: number;
  seriesTop: number;
  seriesBottom: number;
  nodeWidth: number;
  nodeGap: number;
  floorShare: number;
  layoutIterations: number;
  linkOpacity: number;
  columnFill: number;
  flowPx: number;
  portrait: boolean;
  /** Narrow portrait draws top to bottom so labels use the full width. */
  vertical: boolean;
  /** Narrow portrait, left to right, with even rows and labels beside each bar. */
  reference: boolean;
  fontSize: number;
  lineHeight: number;
  compact: boolean;
  /** Landscape drops the amount line when a row cannot hold the name and the figure. */
  amounts: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Landscape keeps the da7d786 proportions: a short plot and a ribbon about
 * a third of that plot. A wide portrait does the same. A narrow portrait
 * turns the chart upright so each row can use the full width for labels.
 */
export function sankeyFrame(chartWidth: number, columnCounts: number[], labels = true, chartHeight = 0, layout: "vertical" | "horizontal" = "vertical"): SankeyFrame {
  const width = Math.max(280, Math.round(chartWidth || 0));
  const reported = chartHeight >= 160 ? Math.round(chartHeight) : Math.round(clamp(width * 0.85, 300, 560));
  const portrait = reported > width;
  const narrow = portrait && width < 520;
  const vertical = narrow && layout !== "horizontal";
  const reference = narrow && layout === "horizontal";
  const phone = width < 700;
  const nodeWidth = reference || vertical ? 4 : Math.round(clamp(width * 0.011, 3, 8));
  const counts = columnCounts.filter((count) => count > 0);
  const columns = Math.max(1, counts.length);
  const busiest = Math.max(1, ...counts, 1);
  const fontSize = Math.round(clamp(width * 0.034, 13, 15));
  const lineHeight = fontSize + 3;
  const compact = width < 640 || (!portrait && reported < 480);
  const flowPx = Math.round(clamp(width * 0.055, 16, 48));

  let top = labels ? (reference ? 16 : portrait ? (vertical ? 28 : 96) : 16) : 8;
  let bottom = labels ? (reference ? 12 : portrait ? (vertical ? 12 : 88) : 8) : 8;
  let plot = reference
    ? Math.max(64, busiest * 64)
    : vertical
    ? Math.max(280, reported - top - bottom)
    : portrait
    ? Math.round(clamp(busiest * (lineHeight * 2 + 18), 260, 440))
    : Math.max(140, reported - top - bottom);
  const height = top + plot + bottom;
  const columnFill = vertical ? 0.32 : portrait ? flowPx / plot : 1;
  const seriesH = Math.round(plot * (vertical ? 1 : columnFill));
  const seriesTop = portrait ? top : top + 2;
  const seriesBottom = portrait ? bottom : height - seriesTop - seriesH;
  const gaps = Math.max(0, busiest - 1);
  let nodeGap = 10;
  if (gaps > 0) {
    const room = vertical ? Math.round((width - 24) * 0.68) : portrait ? plot - flowPx : Math.round(seriesH * 0.68) - busiest * 2;
    nodeGap = Math.max(8, Math.min(vertical ? 72 : phone ? 22 : 28, Math.floor(Math.max(0, room) / gaps)));
  }

  let left = labels ? Math.round(clamp(width * 0.24, 84, 188)) : 8;
  let right = labels ? Math.round(clamp(width * 0.28, 96, 210)) : 8;
  if (vertical) {
    const minPlot = 88;
    let leftG = labels ? Math.round(clamp(width * 0.32, 112, 156)) : 8;
    let rightG = labels ? Math.round(clamp(width * 0.34, 120, 168)) : 8;
    if (leftG + rightG + minPlot > width) {
      const gutters = Math.max(0, width - minPlot);
      leftG = Math.round(gutters * 0.46);
      rightG = Math.max(8, gutters - leftG);
    }
    left = leftG;
    right = rightG;
  } else if (reference) {
    let leftG = labels ? 132 : 8;
    let rightG = labels ? 148 : 8;
    const minPlot = 56;
    if (leftG + rightG + minPlot > width) {
      const gutters = Math.max(0, width - minPlot);
      leftG = Math.round(gutters * 0.48);
      rightG = Math.max(48, gutters - leftG);
    }
    left = leftG;
    right = rightG;
  }
  const minPlotW = nodeWidth * columns + 12 * Math.max(0, columns - 1);
  if (!vertical && !reference && left + right + minPlotW > width - 4) {
    const gutters = Math.max(0, width - 4 - minPlotW);
    right = Math.max(48, Math.round(gutters * 0.56));
    left = Math.max(40, gutters - right);
  }

  return {
    width,
    height,
    top,
    bottom,
    left,
    right,
    plot,
    seriesTop,
    seriesBottom,
    nodeWidth,
    nodeGap,
    floorShare: 2 / Math.max(40, seriesH),
    layoutIterations: 0,
    linkOpacity: 0.45,
    columnFill,
    flowPx,
    portrait,
    vertical,
    reference,
    fontSize,
    lineHeight,
    compact,
    amounts: vertical || reference || portrait || busiest * (lineHeight * 2 + 6) <= plot,
  };
}

export interface SpreadBox {
  y: number;
  h: number;
}

/** Bar heights stay proportional and sum to flowH. Several nodes share equal slots, in order. A single node stays at the top. */
export function spreadColumn(values: number[], plotTop: number, plotH: number, flowH: number): SpreadBox[] {
  const count = values.length;
  if (!count || plotH <= 0) return [];
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0) || 1;
  const budget = Math.max(count * 4, Math.min(flowH, plotH));
  const bars = values.map((value) => Math.max(4, (Math.max(0, value) / total) * budget));
  if (count === 1) return [{ y: plotTop, h: Math.min(bars[0], plotH) }];
  if (count === 2) {
    const topBar = Math.min(bars[0], plotH * 0.22);
    const bottomBar = Math.min(bars[1], plotH * 0.22);
    return [
      { y: plotTop, h: topBar },
      { y: plotTop + plotH * 0.58, h: bottomBar },
    ];
  }
  const slot = plotH / count;
  return bars.map((bar, index) => {
    const h = Math.min(bar, Math.max(4, slot - 12));
    return { y: plotTop + index * slot + Math.max(0, (slot - h) / 2), h };
  });
}

export interface LevelBox {
  x: number;
  w: number;
}

/**
 * One upright row. The bars together stay within `budget` (about a third of the width).
 * A single bar sits on the right when `side` is set, so its label can use the left.
 * Two bars sit at the ends. Several bars share equal slots.
 */
export function spreadLevel(weights: number[], plotWidth: number, budget: number, mode: "center" | "right" | "ends" | "slots"): LevelBox[] {
  const count = weights.length;
  if (!count || plotWidth <= 0) return [];
  const total = weights.reduce((sum, value) => sum + Math.max(0, value), 0) || 1;
  const room = Math.max(count * 4, Math.min(budget, plotWidth));
  const bars = weights.map((value) => Math.max(4, (Math.max(0, value) / total) * room));
  if (count === 1 || mode === "center" || mode === "right") {
    const w = Math.min(bars[0], room);
    const x = mode === "right" ? Math.max(0, plotWidth - w) : Math.max(0, (plotWidth - w) / 2);
    return [{ x, w }];
  }
  if (mode === "ends") {
    const leftW = Math.min(bars[0], plotWidth * 0.2);
    const rightW = Math.min(bars[bars.length - 1], plotWidth * 0.2);
    const gap = Math.max(8, plotWidth - leftW - rightW);
    return weights.map((_, index) => {
      if (index === 0) return { x: 0, w: leftW };
      if (index === count - 1) return { x: leftW + gap, w: rightW };
      const mid = plotWidth / 2 - bars[index] / 2;
      return { x: Math.max(leftW + 4, Math.min(mid, plotWidth - rightW - bars[index] - 4)), w: Math.min(bars[index], plotWidth * 0.2) };
    });
  }
  const slot = plotWidth / count;
  return bars.map((bar, index) => {
    const w = Math.min(bar, Math.max(4, slot - 8));
    return { x: index * slot + Math.max(0, (slot - w) / 2), w };
  });
}

/** Phone: "CHF 1.4k · 56%". Wider screens: "CHF 6,000.00 · 100%". The code is the caller's currency. */
export function flowAmountLabel(amountMinor: number, currency: string, share: number, compact = false): string {
  const code = currency.trim().toUpperCase();
  const exp = minorExponent(code);
  const value = amountMinor / 10 ** (exp < 0 ? 0 : exp);
  const raw = (Number.isFinite(share) ? share : 0) * 100;
  const pct = Math.round(raw);
  const pctText = pct === 0 && raw > 0 ? "<1" : String(Math.max(0, pct));
  const body = compact ? compactAmount(value) : groupedAmount(value, exp <= 0 ? 0 : Math.min(exp, 2));
  return code ? `${code} ${body} · ${pctText}%` : `${body} · ${pctText}%`;
}

function groupedAmount(value: number, digits: number): string {
  return new Intl.NumberFormat("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

function compactAmount(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  if (abs >= 1000) {
    const shown = abs / 1000;
    const digits = shown >= 10 || Math.abs(shown - Math.round(shown)) < 0.05 ? 0 : 1;
    return `${sign}${shown.toFixed(digits)}k`;
  }
  if (abs >= 100) return `${sign}${groupedAmount(Math.round(abs), 0)}`;
  return `${sign}${groupedAmount(abs, abs >= 10 ? 0 : 2)}`;
}

export interface FlowLabelInput {
  id: string;
  role: FlowNode["role"];
  kind: string;
  text: string;
  rect: { x: number; y: number; w: number; h: number };
}

export interface LabelBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
}

const LABEL_CHAR = 6.7;

export function labelBoxSize(text: string, maxWidth: number): { w: number; h: number } {
  const maxChars = Math.max(6, Math.floor(maxWidth / LABEL_CHAR));
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let rest = para;
    if (!rest) {
      lines.push("");
      continue;
    }
    while (rest.length > maxChars) {
      lines.push(rest.slice(0, maxChars));
      rest = rest.slice(maxChars);
    }
    lines.push(rest);
  }
  const w = Math.min(maxWidth, Math.max(1, ...lines.map((line) => Math.ceil(line.length * LABEL_CHAR))));
  return { w, h: Math.max(16, lines.length * 16) };
}

function boxesHit(a: LabelBox, b: LabelBox): boolean {
  return a.x < b.x + b.w - 1 && a.x + a.w > b.x + 1 && a.y < b.y + b.h - 1 && a.y + a.h > b.y + 1;
}

export interface PlannedLabel {
  id: string;
  x: number;
  y: number;
}

/**
 * Labels sit in the side gutters, stacked so they cannot touch.
 * A right-hand label under 7% of that column, once there are several, is left for the legend.
 */
export function sankeyLabelPlan(
  nodes: FlowNode[],
  frame: { width: number; height: number; left: number; right: number; lineHeight: number },
): { boxes: PlannedLabel[]; left: FlowNode[]; right: FlowNode[]; quiet: FlowNode[] } {
  const slot = Math.max(frame.lineHeight * 2 + 8, 36);
  const capacity = Math.max(1, Math.floor((frame.height - 8) / slot));
  const quiet: FlowNode[] = [];
  const boxes: PlannedLabel[] = [];
  const kept: { left: FlowNode[]; right: FlowNode[] } = { left: [], right: [] };
  const place = (column: FlowNode[], x: number, side: "left" | "right") => {
    const live = column.filter((node) => node.amountMinor > 0);
    const total = live.reduce((sum, node) => sum + node.amountMinor, 0) || 1;
    const small = new Set(
      live.filter((node) => node.role === "sink" && live.length > 2 && node.amountMinor / total < 0.07).map((node) => node.id),
    );
    const keep: FlowNode[] = [];
    for (const node of live) {
      if (small.has(node.id)) quiet.push(node);
      else keep.push(node);
    }
    kept[side] = keep;
    keep.slice(0, capacity).forEach((node, index) => {
      boxes.push({ id: node.id, x, y: 6 + index * slot });
    });
  };
  place(
    nodes.filter((node) => node.role === "source" || node.role === "pool" || node.role === "hub"),
    4,
    "left",
  );
  place(
    nodes.filter((node) => node.role === "sink"),
    Math.max(4, frame.width - frame.right + 6),
    "right",
  );
  return { boxes, left: kept.left, right: kept.right, quiet };
}

/** Place two-line labels in the gutters or above a node, then shift any that still touch. */
export function placeFlowLabels(items: FlowLabelInput[], canvas: { width: number; height: number }, maxWidth: number): LabelBox[] {
  const placed: LabelBox[] = [];
  for (const item of items) {
    if (!item.text.trim()) continue;
    const size = labelBoxSize(item.text, maxWidth);
    let x = item.rect.x + item.rect.w + 8;
    let y = item.rect.y + (item.rect.h - size.h) / 2;
    if (item.role === "source") {
      x = item.rect.x - size.w - 8;
      y = item.rect.y + (item.rect.h - size.h) / 2;
    } else if (item.role === "pool") {
      x = item.rect.x;
      y = 4;
    } else if (item.role === "hub" && item.kind === "spending") {
      x = Math.max(2, item.rect.x - 8);
      y = 42;
    } else if (item.role === "hub") {
      x = item.rect.x + item.rect.w / 2 - size.w / 2;
      y = item.rect.y + item.rect.h + 6;
    }
    x = Math.max(2, Math.min(x, canvas.width - size.w - 2));
    y = Math.max(2, Math.min(y, canvas.height - size.h - 2));
    const box: LabelBox = { id: item.id, x, y, w: size.w, h: size.h, text: item.text };
    for (let step = 0; step < 48 && placed.some((row) => boxesHit(box, row)); step += 1) {
      if (step % 2 === 0) box.y = Math.min(canvas.height - box.h - 2, box.y + 6);
      else box.x = Math.min(canvas.width - box.w - 2, Math.max(2, box.x + (item.role === "source" ? -8 : 8)));
      if (box.y + box.h >= canvas.height - 2) box.y = 2 + (step % 5) * 4;
    }
    if (box.y < 2) box.y = 2;
    placed.push(box);
  }
  return placed;
}

export function labelsOverlap(boxes: LabelBox[]): boolean {
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      if (boxesHit(boxes[i], boxes[j])) return true;
    }
  }
  return false;
}

export function labelsInside(boxes: LabelBox[], canvas: { width: number; height: number }): boolean {
  return boxes.every((box) => box.x >= -1 && box.y >= -1 && box.x + box.w <= canvas.width + 1 && box.y + box.h <= canvas.height + 1);
}

function leafRank(node: FlowNode): number {
  if (node.italic) return 1;
  return 0;
}

/** Portrait only. Three levels: sources, one hub, then savings, investments, and each spending category. */
export function portraitLevels(nodes: FlowNode[], currency: string, spendingLabel: string): { nodes: FlowNode[]; links: FlowLink[] } {
  const live = nodes.filter((node) => node.amountMinor > 0 && node.role !== "child");
  const income = live.filter((node) => node.role === "source" && node.kind !== "drawn");
  const shortfall = live.find((node) => node.kind === "drawn");
  const pool = live.find((node) => node.role === "pool");
  const spending = live.find((node) => node.kind === "spending");
  const savings = live.find((node) => node.kind === "savings");
  const investment = live.find((node) => node.kind === "investment" && node.role === "hub");
  const categories = live.filter((node) => node.role === "sink" && node.kind !== "investment");
  const order = (rows: FlowNode[]) => [...rows].sort((a, b) => leafRank(a) - leafRank(b) || b.amountMinor - a.amountMinor || a.label.localeCompare(b.label));
  if (!pool) {
    const hubBase = spending || live.find((node) => node.role === "hub");
    const source = shortfall;
    const leaves = order(categories);
    if (!hubBase || !source) return { nodes: live, links: [] };
    const hub = { ...hubBase, role: "pool" as const, label: spendingLabel || hubBase.label, amountMinor: source.amountMinor };
    return {
      nodes: [source, hub, ...leaves],
      links: [
        { source: source.id, target: hub.id, amountMinor: source.amountMinor },
        ...leaves.map((leaf) => ({ source: hub.id, target: leaf.id, amountMinor: leaf.amountMinor })),
      ],
    };
  }
  const sources = order([...income, ...(shortfall ? [shortfall] : [])]);
  const leaves = order([...categories, ...(savings ? [savings] : []), ...(investment ? [investment] : [])]);
  const spendShare = pool.amountMinor > 0 ? (spending?.amountMinor || 0) / pool.amountMinor : 0;
  const caption = spending && spending.amountMinor > 0 ? `${spendingLabel} ${flowAmountLabel(spending.amountMinor, currency, spendShare, true)}` : "";
  const hub = { ...pool, amountMinor: pool.amountMinor + (shortfall?.amountMinor || 0), caption };
  return {
    nodes: [...sources, hub, ...leaves],
    links: [
      ...sources.map((source) => ({ source: source.id, target: hub.id, amountMinor: source.amountMinor })),
      ...leaves.map((leaf) => ({ source: hub.id, target: leaf.id, amountMinor: leaf.amountMinor })),
    ],
  };
}

export function flowDepth(role: FlowNode["role"], present: { pool: boolean; hub: boolean; sink: boolean }): number {
  if (role === "source") return 0;
  if (role === "pool") return 1;
  if (role === "hub") return present.pool ? 2 : 1;
  if (role === "child") return 1 + Number(present.pool) + Number(present.hub) + Number(present.sink);
  return 1 + Number(present.pool) + Number(present.hub);
}

export interface SankeyOptionInput {
  nodes: FlowNode[];
  links: FlowLink[];
  currency: string;
  width: number;
  height?: number;
  labels: boolean;
  values: boolean;
  colors: Record<string, string>;
  ink: string;
  muted: string;
  brand: string;
  paper: string;
  line: string;
  mono: boolean;
  portraitLayout?: "vertical" | "horizontal";
  spendingLabel?: string;
}

/** ECharts option. Width is the container. Labels keep a line break between the name and the amount. */
export function buildSankeyOption(input: SankeyOptionInput): { option: Record<string, unknown>; frame: SankeyFrame; ids: string[]; nodes: FlowNode[]; links: FlowLink[]; quiet: FlowNode[]; legend: { left: FlowNode[]; right: FlowNode[] } | null } {
  const narrow = (input.height || 0) > input.width && input.width < 520;
  const graph = narrow ? portraitLevels(input.nodes, input.currency, input.spendingLabel || "Spending") : { nodes: input.nodes, links: input.links };
  const present = {
    pool: graph.nodes.some((node) => node.role === "pool"),
    hub: graph.nodes.some((node) => node.role === "hub"),
    sink: graph.nodes.some((node) => node.role === "sink" || node.role === "child"),
  };
  const depthOf = (node: FlowNode) => (narrow ? (node.role === "source" ? 0 : node.role === "pool" ? 1 : 2) : flowDepth(node.role, present));
  const counts = [0, 1, 2, 3, 4].map((depth) => graph.nodes.filter((node) => depthOf(node) === depth).length);
  const frame = sankeyFrame(input.width, counts, input.labels, input.height || 0, input.portraitLayout || "vertical");
  const safe = new Map(graph.nodes.map((node, index) => [node.id, `n${index}`]));
  const compact = frame.compact;
  const labelWidth = Math.max(108, Math.max(frame.left, frame.right) - 8);
  const seen = new Map<number, { x: number; y: number; width: number; height: number }>();
  const planned = frame.vertical || frame.width < 900 ? sankeyLabelPlan(graph.nodes, frame) : null;
  const plannedAt = new Map((planned?.boxes || []).map((box) => [box.id, box]));
  const data = graph.nodes.map((node) => {
    const depth = depthOf(node);
    const rawName = node.label.replace(/[{}|]/g, " ");
    const dated = rawName.match(/^(.*?) (\d{1,2} \S+)$/);
    const baseName = dated ? dated[1] : rawName;
    const name = baseName.includes(" / ") ? baseName.replace(" / ", " /\n") : baseName;
    const meta = flowAmountLabel(node.amountMinor, input.currency, node.share, compact);
    const valueLine = dated ? `${meta}\n${dated[2]}` : meta;
    const showValue = input.values && frame.amounts;
    return {
      name: safe.get(node.id),
      depth,
      raw: node.amountMinor,
      role: node.role,
      kind: node.kind,
      value: node.amountMinor,
      label: {
        show: input.labels,
        color: input.ink,
        position: frame.reference
          ? node.role === "source"
            ? "left"
            : node.role === "sink" || node.role === "child"
              ? "right"
              : "top"
          : frame.vertical
          ? node.role === "source"
            ? "top"
            : node.role === "sink" || node.role === "child"
              ? "bottom"
              : "left"
          : node.role === "source"
            ? "left"
            : node.role === "sink" || node.role === "child"
              ? "right"
              : node.role === "hub" && node.kind !== "spending"
                ? "bottom"
                : "top",
        distance: 8,
        offset: !frame.vertical && !frame.reference && node.role === "pool" ? [0, -40] : [0, 0],
        overflow: "none",
        fontSize: frame.fontSize,
        lineHeight: frame.lineHeight,
        backgroundColor: input.paper,
        padding: [2, 4],
        formatter: !input.labels ? "" : [showValue ? `${name}\n${valueLine}` : name, node.caption || ""].filter(Boolean).join("\n"),
      },
      itemStyle: { color: input.mono ? input.brand : input.colors[node.id] || input.brand, borderWidth: 0 },
    };
  });
  return {
    frame,
    ids: graph.nodes.map((node) => node.id),
    nodes: graph.nodes,
    links: graph.links,
    quiet: planned?.quiet || [],
    legend: planned ? { left: planned.left, right: planned.right } : null,
    option: {
      backgroundColor: input.paper,
      series: [
        {
          type: "sankey",
          orient: frame.vertical ? "vertical" : "horizontal",
          nodeAlign: "justify",
          layoutIterations: frame.layoutIterations,
          draggable: false,
          nodeWidth: frame.nodeWidth,
          nodeGap: frame.nodeGap,
          left: frame.left,
          right: frame.right,
          top: frame.seriesTop,
          bottom: frame.seriesBottom,
          emphasis: { focus: "adjacency" },
          lineStyle: { curveness: 0.5, opacity: frame.linkOpacity },
          label: { show: input.labels },
          labelLayout: (params: { dataType?: string; dataIndex?: number; rect?: { x: number; y: number; width: number; height: number } }) => {
            if (params.dataType !== "node" || params.dataIndex == null || !params.rect) return {};
            const current = params.dataIndex;
            try {
            if (planned) {
              const box = plannedAt.get(graph.nodes[current]?.id || "");
              return box ? { x: box.x, y: box.y, align: "left" as const, verticalAlign: "top" as const } : { x: -200, y: -200, fontSize: 0 };
            }
            if (current === 0) seen.clear();
            seen.set(current, params.rect);
            const items = [...seen.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([index, rect]) => {
                const node = graph.nodes[index];
                const row = data[index];
                const text = row?.label.show ? String(row.label.formatter) : "";
                return {
                  id: node?.id || String(index),
                  role: node?.role || "sink",
                  kind: node?.kind || "",
                  text,
                  rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
                };
              });
            const box = placeFlowLabels(items, { width: frame.width, height: frame.height }, labelWidth).find((row) => row.id === graph.nodes[current]?.id);
            return box ? { x: box.x, y: box.y, align: "left" as const, verticalAlign: "top" as const } : { hideOverlap: true };
            } catch (error) {
              (globalThis as { __labelError?: string }).__labelError = error instanceof Error ? error.message : "label";
              return {};
            }
          },
          data,
          links: graph.links.map((link) => {
            const sourceNode = graph.nodes.find((node) => node.id === link.source);
            const targetNode = graph.nodes.find((node) => node.id === link.target);
            const colored = targetNode && (targetNode.role === "sink" || targetNode.role === "child" || targetNode.role === "hub") ? targetNode : sourceNode;
            const color = input.mono ? input.brand : input.colors[colored?.id || ""] || input.brand;
            return {
              source: safe.get(link.source),
              target: safe.get(link.target),
              raw: link.amountMinor,
              value: link.amountMinor,
              lineStyle: { color, opacity: frame.linkOpacity },
            };
          }),
        },
      ],
    },
  };
}

/**
 * One px-per-value for every row. The row with the most gaps sets the scale so
 * node lengths plus the gaps between them fit in `avail`. Nodes are never
 * shrunk on their own.
 */
export function fitValueScale(rows: number[][], gap: number, avail: number): number {
  let scale = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const sum = row.reduce((total, value) => total + Math.max(0, value), 0);
    if (sum <= 0) continue;
    const gaps = gap * Math.max(0, row.length - 1);
    scale = Math.min(scale, Math.max(0, avail - gaps) / sum);
  }
  return Number.isFinite(scale) ? scale : 0;
}

/** Each link takes its own slice of a bar. Slices tile the span and do not overlap. */
export function flowSlices(amounts: number[], span: number): { start: number; extent: number }[] {
  const total = amounts.reduce((sum, amount) => sum + Math.max(0, amount), 0) || 1;
  let cursor = 0;
  return amounts.map((amount, index) => {
    const start = cursor;
    const extent = index === amounts.length - 1 ? span - cursor : (span * Math.max(0, amount)) / total;
    cursor += extent;
    return { start, extent };
  });
}

/** Leaf bars step down so each label can sit under its own node. */
export function leafOffsets(count: number, start: number, step: number, plot: number, bar: number): number[] {
  const cap = Math.max(start, plot - bar);
  return Array.from({ length: count }, (_, index) => Math.min(cap, start + index * step));
}

/** Keep a tiny flow visible without letting it dominate the column. */
export function sankeyValue(amount: number, total: number, floorShare: number): number {
  if (amount <= 0 || total <= 0) return 0;
  const floor = total * floorShare;
  return amount < floor ? floor : amount;
}

/** Inflow equals outflow on every node that both receives and sends. Sources only send. Terminal nodes only receive. */
export function flowConserved(flow: MoneyFlow): boolean {
  if (flow.state !== "ready") return false;
  for (const node of flow.nodes) {
    const inn = flow.links.filter((link) => link.target === node.id).reduce((sum, link) => sum + link.amountMinor, 0);
    const out = flow.links.filter((link) => link.source === node.id).reduce((sum, link) => sum + link.amountMinor, 0);
    if (node.role === "source" && (inn !== 0 || out !== node.amountMinor)) return false;
    if (node.role === "pool" && (inn !== node.amountMinor || out !== node.amountMinor)) return false;
    if (node.role === "hub" && inn !== node.amountMinor) return false;
    if (node.role === "hub" && out !== 0 && out !== node.amountMinor) return false;
    if (node.role === "sink" && inn !== node.amountMinor) return false;
    if (node.role === "sink" && out !== 0 && out !== node.amountMinor) return false;
    if (node.role === "child" && (inn !== node.amountMinor || out !== 0)) return false;
  }
  return true;
}

/** One sentence for Talk: income, spending, savings or shortfall, and the largest categories. */
export function describeFlow(flow: MoneyFlow): string {
  if (flow.state === "empty") return "Nothing recorded in this period.";
  if (flow.state === "needs-rate") return `Needs a rate for ${flow.missing.join(", ")}.`;
  const money = (amount: number) => compactLabeled(amount, flow.currency);
  const tops = flow.nodes
    .filter((node) => node.role === "sink" && node.kind !== "investment")
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .slice(0, 3)
    .map((node) => `${node.label} ${money(node.amountMinor)} (${flowPercent(node.share)})`);
  const topText = tops.length ? ` Largest categories: ${tops.join(", ")}.` : "";
  if (flow.noIncome) return `No income this month. Spending ${money(flow.spendingMinor)}.${topText}`;
  const saved = flow.savingsMinor < 0 ? `Shortfall ${money(-flow.savingsMinor)}.` : `Savings ${money(flow.savingsMinor)}.`;
  return `Income ${money(flow.incomeMinor)}. Spending ${money(flow.spendingMinor)}. ${saved} Investments ${money(flow.investmentMinor)}.${topText}`;
}

export interface SankeyBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  barY: number;
  barH: number;
}

export interface SankeyRibbon {
  source: string;
  target: string;
  amountMinor: number;
  d: string;
}

export interface FlowDiagramNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  label: string;
  lines: string[];
  labelX: number;
  labelY: number;
  labelW: number;
  labelH: number;
  /** start draws from the left of the box. end draws toward the bar. */
  labelAnchor: "start" | "end";
  /** stack is a name line plus a value line. inline is one line when height is short. */
  labelMode: "stack" | "inline";
  /** A surface behind the words when they sit on a ribbon. */
  labelBackdrop: boolean;
  /** A small swatch before the name. */
  labelDot: boolean;
  italic: boolean;
}

export interface FlowDiagram {
  width: number;
  height: number;
  orient: "vertical" | "horizontal";
  nodes: FlowDiagramNode[];
  ribbons: { d: string; color: string }[];
  /** A hairline from a nudged label back to its bar. */
  leaders: { d: string }[];
  order: string[];
}

/** One row per visible name. An aggregate hub loses to the category that already uses that name. */
export function uniqueFlowLabels(nodes: FlowNode[]): FlowNode[] {
  const rank = (node: FlowNode) => (node.role === "hub" ? 2 : node.role === "pool" ? 1 : 0);
  const ranked = [...nodes].sort((a, b) => rank(a) - rank(b) || b.amountMinor - a.amountMinor || a.label.localeCompare(b.label));
  const seen = new Set<string>();
  const kept = new Set<string>();
  for (const node of ranked) {
    const key = node.label.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.add(node.id);
  }
  return nodes.filter((node) => kept.has(node.id));
}

const CHAR_PX = 8;
const LINE_PX = 17;
const INLINE_PX = 20;
const BAR_PX = 10;
const EDGE_PX = 8;
/** A tiny flow stays at least this share of its column, so the ribbon never disappears. */
const MIN_SHARE = 0.02;
/** Gap between nodes, as a share of the value axis. The same share at every canvas size. */
const GAP_SHARE = 0.034;

function diagramRank(a: FlowNode, b: FlowNode): number {
  const rank = (node: FlowNode) => (node.italic ? 1 : 0);
  return rank(a) - rank(b) || b.amountMinor - a.amountMinor || a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function liftedWeights(amounts: number[]): number[] {
  const total = amounts.reduce((sum, value) => sum + Math.max(0, value), 0);
  if (total <= 0) return amounts.map(() => 0);
  const floor = total * MIN_SHARE;
  return amounts.map((amount) => (amount <= 0 ? 0 : Math.max(amount, floor)));
}

function textWidth(text: string): number {
  return Math.ceil(Math.max(1, text.length) * CHAR_PX);
}

function neededStack(count: number, block: number): number {
  if (count <= 0) return EDGE_PX * 2;
  return EDGE_PX * 2 + count * block + Math.max(0, count - 1) * 2;
}

interface MeasuredNode {
  node: FlowNode;
  lines: string[];
  labelW: number;
  labelH: number;
  mode: "stack" | "inline";
}

function measureNode(node: FlowNode, labels: boolean, values: boolean, currency: string, mode: "stack" | "inline"): MeasuredNode {
  if (!labels) return { node, lines: [], labelW: 0, labelH: 0, mode };
  const name = node.label.trim() || node.id;
  const amount = values ? flowAmountLabel(node.amountMinor, currency, node.share, true) : "";
  const lines = amount ? [name, amount] : [name];
  if (mode === "inline") {
    return { node, lines, labelW: textWidth(lines.join(" ")) + 4, labelH: INLINE_PX, mode };
  }
  const labelW = Math.max(...lines.map((line) => textWidth(line))) + 4;
  return { node, lines, labelW, labelH: lines.length * LINE_PX, mode };
}

function pickLabelMode(width: number, requested: number, rows: number, widestInline: number, values: boolean): "stack" | "inline" {
  const stacked = neededStack(rows, values ? LINE_PX * 2 : LINE_PX);
  const inlineFits = width - (widestInline + 24) * 2 >= 140;
  if (requested > 0 && stacked > requested && inlineFits) return "inline";
  return "stack";
}

function columnGeometry(span: number, busiest: number): { room: number; gap: number } {
  const gap = busiest > 1 ? span * GAP_SHARE : 0;
  const gaps = gap * Math.max(0, busiest - 1);
  return { room: Math.max(24, span - gaps), gap };
}

function placeColumn(amounts: number[], span: number, room: number, gap: number): { start: number; size: number }[] {
  const count = amounts.length;
  if (!count || span <= 0) return [];
  const weights = liftedWeights(amounts);
  const total = weights.reduce((sum, value) => sum + value, 0) || 1;
  const sizes = weights.map((weight) => (weight / total) * room);
  const used = sizes.reduce((sum, value) => sum + value, 0) + gap * Math.max(0, count - 1);
  let cursor = Math.max(0, (span - used) / 2);
  return sizes.map((size) => {
    const start = cursor;
    cursor += size + gap;
    return { start, size: Math.max(0, size) };
  });
}

function packSlices(origin: number, size: number, amounts: number[]): { start: number; size: number }[] {
  const weights = liftedWeights(amounts);
  const total = weights.reduce((sum, value) => sum + value, 0) || 1;
  let cursor = origin;
  return weights.map((weight) => {
    const slice = size * (weight / total);
    const start = cursor;
    cursor += slice;
    return { start, size: slice };
  });
}

function bandHorizontal(x0: number, y0: number, w0: number, x1: number, y1: number, w1: number): string {
  const bend = round2((x0 + x1) / 2);
  return `M ${round2(x0)} ${round2(y0)} C ${bend} ${round2(y0)}, ${bend} ${round2(y1)}, ${round2(x1)} ${round2(y1)} L ${round2(x1)} ${round2(y1 + w1)} C ${bend} ${round2(y1 + w1)}, ${bend} ${round2(y0 + w0)}, ${round2(x0)} ${round2(y0 + w0)} Z`;
}

function bandVertical(x0: number, y0: number, w0: number, x1: number, y1: number, w1: number): string {
  const bend = round2((y0 + y1) / 2);
  return `M ${round2(x0)} ${round2(y0)} C ${round2(x0)} ${bend}, ${round2(x1)} ${bend}, ${round2(x1)} ${round2(y1)} L ${round2(x1 + w1)} ${round2(y1)} C ${round2(x1 + w1)} ${bend}, ${round2(x0 + w0)} ${bend}, ${round2(x0 + w0)} ${round2(y0)} Z`;
}

function ribbonColor(source: FlowNode, target: FlowNode, mono?: boolean): string {
  if (mono) return "var(--brand)";
  const end = target.role === "pool" || target.role === "hub" ? source : target;
  return end.color || source.color || "var(--brand)";
}

function linkAmount(links: FlowLink[], source?: string, target?: string): number {
  if (!source || !target) return 0;
  return links.find((link) => link.source === source && link.target === target)?.amountMinor || 0;
}

function clampLabelX(x: number, labelW: number, width: number): number {
  const limit = Math.max(EDGE_PX, width - EDGE_PX - labelW);
  return Math.min(Math.max(EDGE_PX, x), limit);
}

function toDiagramNode(
  measured: MeasuredNode,
  x: number,
  y: number,
  w: number,
  h: number,
  labelX: number,
  labelY: number,
  anchor: "start" | "end",
  mono?: boolean,
  backdrop = false,
  dot = false,
): FlowDiagramNode {
  return {
    id: measured.node.id,
    x: round2(x),
    y: round2(y),
    w: round2(w),
    h: round2(h),
    color: mono ? "var(--brand)" : measured.node.color || "var(--brand)",
    label: measured.node.label,
    lines: measured.lines,
    labelX: round2(labelX),
    labelY: round2(labelY),
    labelW: round2(measured.lines.length ? measured.labelW : 0),
    labelH: round2(measured.lines.length ? measured.labelH : 0),
    labelAnchor: anchor,
    labelMode: measured.mode,
    labelBackdrop: backdrop,
    labelDot: dot && measured.lines.length > 0,
    italic: Boolean(measured.node.italic),
  };
}

interface PlacedBar {
  node: FlowNode;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface FlowLayoutInput {
  sources: FlowNode[];
  hub: FlowNode | null;
  leaves: FlowNode[];
  links: FlowLink[];
  width: number;
  requested: number;
  labels: boolean;
  values: boolean;
  currency: string;
  mono?: boolean;
}

function measureColumn(input: FlowLayoutInput, rows: number): { mode: "stack" | "inline"; measured: Map<string, MeasuredNode> } {
  const everyone = [...input.sources, ...(input.hub ? [input.hub] : []), ...input.leaves];
  const widestInline = Math.max(
    1,
    ...everyone.map((node) => {
      const amount = input.values ? flowAmountLabel(node.amountMinor, input.currency, node.share, true) : "";
      return textWidth(amount ? `${node.label} ${amount}` : node.label);
    }),
  );
  const mode = input.labels ? pickLabelMode(input.width, input.requested, rows, widestInline, input.values) : "stack";
  const measured = new Map<string, MeasuredNode>();
  for (const node of everyone) measured.set(node.id, measureNode(node, input.labels, input.values, input.currency, mode));
  return { mode, measured };
}

/** Keep each label on its bar, and only slide it when it would touch the next one. */
function relaxVertical(items: { id: string; ideal: number; h: number }[], minY: number, maxY: number): Map<string, number> {
  const gap = 2;
  const sorted = [...items].sort((a, b) => a.ideal - b.ideal || a.id.localeCompare(b.id));
  if (!sorted.length) return new Map();
  const ys = sorted.map((item) => item.ideal);
  const clamp = () => {
    for (let index = 0; index < ys.length; index += 1) {
      const limit = Math.max(minY, maxY - sorted[index].h);
      ys[index] = Math.min(Math.max(ys[index], minY), limit);
    }
  };
  for (let pass = 0; pass < 8; pass += 1) {
    clamp();
    for (let index = 1; index < ys.length; index += 1) {
      const min = ys[index - 1] + sorted[index - 1].h + gap;
      if (ys[index] < min) ys[index] = min;
    }
    const last = ys.length - 1;
    if (ys[last] + sorted[last].h > maxY) {
      ys[last] = Math.max(minY, maxY - sorted[last].h);
      for (let index = last - 1; index >= 0; index -= 1) {
        const max = ys[index + 1] - gap - sorted[index].h;
        if (ys[index] > max) ys[index] = max;
      }
    }
    if (ys[0] < minY) {
      ys[0] = minY;
      for (let index = 1; index < ys.length; index += 1) {
        const min = ys[index - 1] + sorted[index - 1].h + gap;
        if (ys[index] < min) ys[index] = min;
      }
    }
  }
  clamp();
  return new Map(sorted.map((item, index) => [item.id, ys[index]]));
}

function besideY(placed: PlacedBar[], measured: Map<string, MeasuredNode>, minY: number, maxY: number): Map<string, number> {
  const items = placed.flatMap((bar) => {
    const item = measured.get(bar.node.id);
    if (!item?.lines.length) return [];
    return [{ id: bar.node.id, ideal: bar.y + bar.h / 2 - item.labelH / 2, h: item.labelH }];
  });
  return relaxVertical(items, minY, maxY);
}

function addLeader(leaders: { d: string }[], x1: number, y1: number, x2: number, y2: number, minGap: number) {
  if (Math.hypot(x1 - x2, y1 - y2) < minGap) return;
  leaders.push({ d: `M ${round2(x1)} ${round2(y1)} L ${round2(x2)} ${round2(y2)}` });
}

function layoutAcross(input: FlowLayoutInput): FlowDiagram {
  const { sources, hub, leaves, links, width, requested, labels, mono } = input;
  const rows = Math.max(sources.length, leaves.length, 1);
  const { measured } = measureColumn(input, rows);
  const preferred = requested || Math.round(Math.min(640, Math.max(220, width * 0.62)));
  const height = Math.max(requested, preferred, 220);
  const leftNeed = labels ? Math.max(0, ...sources.map((node) => measured.get(node.id)?.labelW || 0)) : 0;
  const rightNeed = labels ? Math.max(0, ...leaves.map((node) => measured.get(node.id)?.labelW || 0)) : 0;
  let left = labels ? leftNeed + 18 : EDGE_PX;
  let right = labels ? rightNeed + 18 : EDGE_PX;
  const minPlot = BAR_PX * 3 + 64;
  if (left + right + minPlot > width) {
    const gutters = Math.max(EDGE_PX, width - minPlot);
    const sum = left + right || 1;
    left = (gutters * left) / sum;
    right = gutters - left;
  }
  const plotX = left;
  const plotW = Math.max(48, width - left - right);
  const plotY = EDGE_PX;
  const plotH = Math.max(48, height - EDGE_PX * 2);
  const busiest = Math.max(sources.length, leaves.length, 1);
  const { room, gap } = columnGeometry(plotH, busiest);
  const sourceAmounts = sources.map((node) => linkAmount(links, node.id, hub?.id) || node.amountMinor);
  const leafAmounts = leaves.map((node) => linkAmount(links, hub?.id, node.id) || node.amountMinor);
  const sourceBoxes = placeColumn(sourceAmounts, plotH, room, gap);
  const leafBoxes = placeColumn(leafAmounts, plotH, room, gap);
  const hubBox = hub ? placeColumn([Math.max(hub.amountMinor, 1)], plotH, room, gap)[0] : undefined;
  const gapX = (plotW - BAR_PX * 3) / 2;
  const xSource = plotX;
  const xHub = plotX + BAR_PX + gapX;
  const xLeaf = plotX + (BAR_PX + gapX) * 2;
  const sourcePlaced: PlacedBar[] = sources.map((node, index) => {
    const box = sourceBoxes[index] || { start: 0, size: Math.min(plotH, room) };
    return { node, x: xSource, y: plotY + box.start, w: BAR_PX, h: box.size };
  });
  const hubPlaced: PlacedBar | null = hub && hubBox ? { node: hub, x: xHub, y: plotY + hubBox.start, w: BAR_PX, h: hubBox.size } : null;
  const leafPlaced: PlacedBar[] = leaves.map((node, index) => {
    const box = leafBoxes[index] || { start: 0, size: Math.min(plotH, room) };
    return { node, x: xLeaf, y: plotY + box.start, w: BAR_PX, h: box.size };
  });
  const ribbons: FlowDiagram["ribbons"] = [];
  if (hubPlaced) {
    const incoming = packSlices(hubPlaced.y, hubPlaced.h, sourceAmounts);
    sourcePlaced.forEach((placed, index) => {
      const slice = incoming[index];
      if (!slice || placed.h <= 0 || slice.size <= 0) return;
      ribbons.push({
        d: bandHorizontal(placed.x + placed.w, placed.y, placed.h, hubPlaced.x, slice.start, slice.size),
        color: ribbonColor(placed.node, hubPlaced.node, mono),
      });
    });
    const outgoing = packSlices(hubPlaced.y, hubPlaced.h, leafAmounts);
    leafPlaced.forEach((placed, index) => {
      const slice = outgoing[index];
      if (!slice || placed.h <= 0 || slice.size <= 0) return;
      ribbons.push({
        d: bandHorizontal(hubPlaced.x + hubPlaced.w, slice.start, slice.size, placed.x, placed.y, placed.h),
        color: ribbonColor(hubPlaced.node, placed.node, mono),
      });
    });
  }
  const leftY = besideY(sourcePlaced, measured, EDGE_PX, height - EDGE_PX);
  const rightY = besideY(leafPlaced, measured, EDGE_PX, height - EDGE_PX);
  const nodes: FlowDiagramNode[] = [];
  const leaders: { d: string }[] = [];
  const pushSource = (placed: PlacedBar) => {
    const item = measured.get(placed.node.id);
    if (!item) return;
    const labelY = leftY.get(placed.node.id) ?? placed.y + (placed.h - item.labelH) / 2;
    const labelX = clampLabelX(placed.x - 10 - item.labelW, item.labelW, width);
    if (item.lines.length) addLeader(leaders, placed.x, placed.y + placed.h / 2, labelX + item.labelW, labelY + item.labelH / 2, 10);
    nodes.push(toDiagramNode(item, placed.x, placed.y, placed.w, placed.h, labelX, labelY, "end", mono));
  };
  const pushHub = (placed: PlacedBar) => {
    const item = measureNode(placed.node, input.labels, input.values, input.currency, "stack");
    if (!item.lines.length) {
      nodes.push(toDiagramNode(item, placed.x, placed.y, placed.w, placed.h, EDGE_PX, EDGE_PX, "end", mono));
      return;
    }
    const minX = plotX + BAR_PX + 8;
    let labelX = placed.x - 12 - item.labelW;
    if (labelX < minX) labelX = minX;
    if (labelX + item.labelW > placed.x - 6) labelX = Math.max(minX, placed.x - 6 - item.labelW);
    labelX = clampLabelX(labelX, item.labelW, width);
    const labelY = Math.max(EDGE_PX, Math.min(placed.y + (placed.h - item.labelH) / 2, height - EDGE_PX - item.labelH));
    nodes.push(toDiagramNode(item, placed.x, placed.y, placed.w, placed.h, labelX, labelY, "end", mono, true));
  };
  const pushLeaf = (placed: PlacedBar) => {
    const item = measured.get(placed.node.id);
    if (!item) return;
    const labelY = rightY.get(placed.node.id) ?? placed.y + (placed.h - item.labelH) / 2;
    const labelX = clampLabelX(placed.x + placed.w + 10, item.labelW, width);
    if (item.lines.length) addLeader(leaders, placed.x + placed.w, placed.y + placed.h / 2, labelX - 10, labelY + item.labelH / 2, 8);
    nodes.push(toDiagramNode(item, placed.x, placed.y, placed.w, placed.h, labelX, labelY, "start", mono, false, true));
  };
  for (const placed of sourcePlaced) pushSource(placed);
  if (hubPlaced) pushHub(hubPlaced);
  for (const placed of leafPlaced) pushLeaf(placed);
  return { width, height, orient: "horizontal", nodes, ribbons, leaders, order: nodes.map((node) => node.id) };
}

function layoutDown(input: FlowLayoutInput): FlowDiagram {
  const { sources, hub, leaves, links, width, requested, labels, values, mono } = input;
  const rows = Math.max(sources.length, leaves.length, 1);
  const { mode, measured } = measureColumn(input, rows);
  const block = labels ? (mode === "inline" ? INLINE_PX : values ? LINE_PX * 2 : LINE_PX) : 0;
  const hubItem = hub ? measured.get(hub.id) : undefined;
  const plotX = EDGE_PX;
  const plotW = Math.max(48, width - EDGE_PX * 2);
  const busiest = Math.max(sources.length, leaves.length, 1);
  const { room, gap } = columnGeometry(plotW, busiest);
  const sourceAmounts = sources.map((node) => linkAmount(links, node.id, hub?.id) || node.amountMinor);
  const leafAmounts = leaves.map((node) => linkAmount(links, hub?.id, node.id) || node.amountMinor);
  const sourceBoxes = placeColumn(sourceAmounts, plotW, room, gap);
  const leafBoxes = placeColumn(leafAmounts, plotW, room, gap);
  const hubBox = hub ? placeColumn([Math.max(hub.amountMinor, 1)], plotW, room, gap)[0] : undefined;
  const sourceMarks = sources.map((node, index) => {
    const item = measured.get(node.id);
    const box = sourceBoxes[index] || { start: 0, size: Math.min(plotW, room) };
    const labelW = item?.labelW || 0;
    const x = item?.lines.length ? clampLabelX(plotX + box.start + box.size / 2 - labelW / 2, labelW, width) : EDGE_PX;
    return { node, box, x, labelW };
  });
  const leafMarks = leaves.map((node, index) => {
    const item = measured.get(node.id);
    const box = leafBoxes[index] || { start: 0, size: Math.min(plotW, room) };
    const labelW = item?.labelW || 0;
    const x = item?.lines.length ? clampLabelX(plotX + box.start + box.size / 2 - labelW / 2, labelW, width) : EDGE_PX;
    return { node, box, x, labelW };
  });
  const sourceBand = labels ? (sources.length > 1 ? block * 2 + 8 : block + 8) : 0;
  const leafBand = labels ? 12 + Math.max(1, leaves.length) * (block + 6) : 0;
  const top = EDGE_PX + sourceBand;
  const bottom = EDGE_PX + leafBand;
  const minPlotH = BAR_PX * 3 + 88;
  const preferred = requested || Math.round(Math.min(780, Math.max(460, width * 1.2)));
  const height = Math.max(requested, preferred, top + bottom + minPlotH);
  const plotY = top;
  const plotH = Math.max(minPlotH, height - top - bottom);
  const gapY = (plotH - BAR_PX * 3) / 2;
  const ySource = plotY;
  const yHub = plotY + BAR_PX + gapY;
  const yLeaf = plotY + (BAR_PX + gapY) * 2;
  const sourcePlaced: PlacedBar[] = sourceMarks.map((mark) => ({
    node: mark.node,
    x: plotX + mark.box.start,
    y: ySource,
    w: mark.box.size,
    h: BAR_PX,
  }));
  const hubPlaced: PlacedBar | null = hub && hubBox ? { node: hub, x: plotX + hubBox.start, y: yHub, w: hubBox.size, h: BAR_PX } : null;
  const leafPlaced: PlacedBar[] = leafMarks.map((mark) => ({
    node: mark.node,
    x: plotX + mark.box.start,
    y: yLeaf,
    w: mark.box.size,
    h: BAR_PX,
  }));
  const ribbons: FlowDiagram["ribbons"] = [];
  if (hubPlaced) {
    const incoming = packSlices(hubPlaced.x, hubPlaced.w, sourceAmounts);
    sourcePlaced.forEach((placed, index) => {
      const slice = incoming[index];
      if (!slice || placed.w <= 0 || slice.size <= 0) return;
      ribbons.push({
        d: bandVertical(placed.x, placed.y + placed.h, placed.w, slice.start, hubPlaced.y, slice.size),
        color: ribbonColor(placed.node, hubPlaced.node, mono),
      });
    });
    const outgoing = packSlices(hubPlaced.x, hubPlaced.w, leafAmounts);
    leafPlaced.forEach((placed, index) => {
      const slice = outgoing[index];
      if (!slice || placed.w <= 0 || slice.size <= 0) return;
      ribbons.push({
        d: bandVertical(slice.start, hubPlaced.y + hubPlaced.h, slice.size, placed.x, placed.y, placed.w),
        color: ribbonColor(hubPlaced.node, placed.node, mono),
      });
    });
  }
  const sourceAt = arrangeEdge(sourcePlaced, measured, ySource - 8, width, "above");
  const spend = portraitSpendColumn(leafPlaced, measured, yLeaf + BAR_PX + 10, width, height - EDGE_PX);
  const nodes: FlowDiagramNode[] = [];
  const leaders: { d: string }[] = [...spend.leaders];
  const pushSource = (placed: PlacedBar) => {
    const item = measured.get(placed.node.id);
    if (!item) return;
    const spot = sourceAt.get(placed.node.id);
    const labelX = spot?.x ?? EDGE_PX;
    const labelY = spot?.y ?? EDGE_PX;
    nodes.push(toDiagramNode(item, placed.x, placed.y, placed.w, placed.h, labelX, labelY, "start", mono));
  };
  for (const placed of sourcePlaced) pushSource(placed);
  if (hubPlaced && hubItem) {
    const labelX = hubItem.lines.length ? clampLabelX(hubPlaced.x + hubPlaced.w / 2 - hubItem.labelW / 2, hubItem.labelW, width) : EDGE_PX;
    const labelY = hubItem.lines.length ? Math.max(EDGE_PX, hubPlaced.y - hubItem.labelH - 6) : EDGE_PX;
    nodes.push(toDiagramNode(hubItem, hubPlaced.x, hubPlaced.y, hubPlaced.w, hubPlaced.h, labelX, labelY, "start", mono, hubItem.lines.length > 0));
  }
  for (const placed of leafPlaced) {
    const item = measured.get(placed.node.id);
    if (!item) continue;
    const spot = spend.spots.get(placed.node.id);
    nodes.push(toDiagramNode(item, placed.x, placed.y, placed.w, placed.h, spot?.x ?? EDGE_PX, spot?.y ?? EDGE_PX, "start", mono, false, spend.dotted.has(placed.node.id)));
  }
  return { width, height, orient: "vertical", nodes, ribbons, leaders, order: nodes.map((node) => node.id) };
}

/** Portrait spend labels: wide bars keep a label underneath. The rest form one right-aligned column, top to bottom in bar order. */
function portraitSpendColumn(
  placed: PlacedBar[],
  measured: Map<string, MeasuredNode>,
  baseY: number,
  width: number,
  maxY: number,
): { spots: Map<string, { x: number; y: number }>; leaders: { d: string }[]; dotted: Set<string> } {
  const gap = 6;
  const marks = placed
    .flatMap((bar) => {
      const item = measured.get(bar.node.id);
      if (!item?.lines.length) return [];
      return [{ id: bar.node.id, nodeX: bar.x, nodeW: bar.w, barBottom: bar.y + bar.h, w: item.labelW, h: item.labelH }];
    })
    .sort((a, b) => a.nodeX - b.nodeX || a.id.localeCompare(b.id));
  const spots = new Map<string, { x: number; y: number }>();
  const leaders: { d: string }[] = [];
  const anchored: typeof marks = [];
  const column: typeof marks = [];
  let columnOn = false;
  for (const mark of marks) {
    if (!columnOn && mark.nodeW >= mark.w + 8) anchored.push(mark);
    else {
      columnOn = true;
      column.push(mark);
    }
  }
  let cursor = EDGE_PX;
  for (const mark of anchored) {
    const x = clampLabelX(Math.max(cursor, mark.nodeX + mark.nodeW / 2 - mark.w / 2), mark.w, width);
    spots.set(mark.id, { x, y: baseY });
    cursor = x + mark.w + gap;
  }
  if (column.length) {
    const right = width - EDGE_PX;
    const columnLeft = right - Math.max(...column.map((mark) => mark.w));
    const anchoredBottom = anchored.length ? baseY + Math.max(...anchored.map((mark) => mark.h)) : baseY;
    const anchoredHitsColumn = anchored.some((mark) => {
      const spot = spots.get(mark.id);
      if (!spot) return false;
      return spot.x < right && columnLeft < spot.x + mark.w + gap;
    });
    let y = anchoredHitsColumn ? anchoredBottom + gap : baseY;
    const maxW = Math.max(...column.map((mark) => mark.w));
    const textX = Math.max(EDGE_PX + 16, right - maxW);
    for (const mark of column) {
      spots.set(mark.id, { x: textX, y });
      y += mark.h + gap;
    }
    if (y - gap > maxY) {
      const shift = y - gap - maxY;
      for (const mark of column) {
        const spot = spots.get(mark.id);
        if (spot) spot.y = Math.max(baseY, spot.y - shift);
      }
    }
    const boxes = [...spots.entries()].map(([id, spot]) => {
      const mark = marks.find((row) => row.id === id);
      return { id, x: spot.x, y: spot.y, w: mark?.w || 0, h: mark?.h || 0 };
    });
    const gutter = Math.min(...column.map((mark) => spots.get(mark.id)?.x ?? right)) - 16;
    for (const mark of column) {
      const spot = spots.get(mark.id);
      if (!spot) continue;
      const cx = mark.nodeX + mark.nodeW / 2;
      const midY = spot.y + mark.h / 2;
      const others = boxes.filter((box) => box.id !== mark.id);
      const railY = mark.barBottom + 2;
      const straightClear = cx < gutter && !segmentHitsAny(cx, mark.barBottom, gutter, midY, others);
      if (straightClear) {
        leaders.push({ d: `M ${round2(cx)} ${round2(mark.barBottom)} L ${round2(gutter)} ${round2(midY)}` });
        continue;
      }
      leaders.push({ d: `M ${round2(cx)} ${round2(mark.barBottom)} L ${round2(gutter)} ${round2(railY)} L ${round2(gutter)} ${round2(midY)}` });
    }
  }
  return { spots, leaders, dotted: new Set(column.map((mark) => mark.id)) };
}

function segmentHitsAny(x1: number, y1: number, x2: number, y2: number, boxes: { x: number; y: number; w: number; h: number }[]): boolean {
  return boxes.some((box) => segmentHitsRect(x1, y1, x2, y2, box.x - 1, box.y - 1, box.x + box.w + 1, box.y + box.h + 1));
}

function segmentHitsRect(x1: number, y1: number, x2: number, y2: number, left: number, top: number, right: number, bottom: number): boolean {
  if (x1 >= left && x1 <= right && y1 >= top && y1 <= bottom) return true;
  if (x2 >= left && x2 <= right && y2 >= top && y2 <= bottom) return true;
  return (
    segmentsCross(x1, y1, x2, y2, left, top, right, top) ||
    segmentsCross(x1, y1, x2, y2, right, top, right, bottom) ||
    segmentsCross(x1, y1, x2, y2, right, bottom, left, bottom) ||
    segmentsCross(x1, y1, x2, y2, left, bottom, left, top)
  );
}

function segmentsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const cross = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px);
  const ab = cross(ax, ay, bx, by, cx, cy) * cross(ax, ay, bx, by, dx, dy);
  const cd = cross(cx, cy, dx, dy, ax, ay) * cross(cx, cy, dx, dy, bx, by);
  return ab < 0 && cd < 0;
}

function arrangeEdge(
  placed: PlacedBar[],
  measured: Map<string, MeasuredNode>,
  baseY: number,
  width: number,
  direction: "above" | "below",
): Map<string, { x: number; y: number }> {
  const gap = 4;
  const marks = placed
    .flatMap((bar) => {
      const item = measured.get(bar.node.id);
      if (!item?.lines.length) return [];
      return [{ id: bar.node.id, nodeX: bar.x, nodeW: bar.w, w: item.labelW, h: item.labelH }];
    })
    .sort((a, b) => a.nodeX - b.nodeX || a.id.localeCompare(b.id));
  const rows: { id: string; x: number; y: number; w: number; h: number; nodeX: number; nodeW: number; row: number }[] = [];
  for (const mark of marks) {
    const x = clampLabelX(mark.nodeX + mark.nodeW / 2 - mark.w / 2, mark.w, width);
    let row = 0;
    while (rows.some((other) => other.row === row && other.x < x + mark.w + 6 && x < other.x + other.w + 6)) row += 1;
    const y = direction === "below" ? baseY + row * (mark.h + gap) : baseY - mark.h - row * (mark.h + gap);
    rows.push({ id: mark.id, x, y, w: mark.w, h: mark.h, nodeX: mark.nodeX, nodeW: mark.nodeW, row });
  }
  const narrow = rows.filter((item) => item.nodeW < item.w * 0.75);
  if (narrow.length >= 2) {
    const maxW = Math.max(...narrow.map((item) => item.w));
    const clusterRight = Math.max(...narrow.map((item) => item.nodeX + item.nodeW));
    const columnX = clampLabelX(clusterRight - maxW, maxW, width);
    narrow.sort((a, b) => a.nodeX - b.nodeX || a.id.localeCompare(b.id));
    const row0 = rows.filter((item) => !narrow.includes(item));
    narrow.forEach((item, index) => {
      item.x = columnX;
      item.row = index + 1;
      item.y = direction === "below" ? baseY + index * (item.h + gap) : baseY - item.h - index * (item.h + gap);
    });
    let guard = 0;
    while (
      guard < 6 &&
      narrow.some((item) => row0.some((other) => other.x < item.x + item.w + 4 && item.x < other.x + other.w + 4 && other.y < item.y + item.h + 2 && item.y < other.y + other.h + 2))
    ) {
      for (const item of narrow) item.y += direction === "below" ? item.h + gap : -(item.h + gap);
      guard += 1;
    }
  }
  return new Map(rows.map((item) => [item.id, { x: item.x, y: item.y }]));
}

/**
 * One Sankey for every container. Node order and value shares stay put.
 * Width and height only change the scale. Ribbons are cubic bands whose
 * thickness follows the amount, with a floor so a tiny flow stays visible.
 */
export function layoutFlowDiagram(input: {
  nodes: FlowNode[];
  links: FlowLink[];
  orient: "vertical" | "horizontal";
  labels: boolean;
  values: boolean;
  currency: string;
  spendingLabel?: string;
  mono?: boolean;
  width?: number;
  height?: number;
}): FlowDiagram {
  const graph = portraitLevels(input.nodes.filter((node) => node.amountMinor > 0), input.currency, input.spendingLabel || "Spending");
  const live = graph.nodes.filter((node) => node.amountMinor > 0);
  const sources = live.filter((node) => node.role === "source").sort(diagramRank);
  const hub = live.find((node) => node.role === "pool") || live.find((node) => node.role === "hub") || null;
  const leaves = live.filter((node) => node !== hub && node.role !== "source").sort(diagramRank);
  const width = Math.max(280, Math.round(input.width || (input.orient === "horizontal" ? 880 : 400)));
  const requested = input.height && input.height >= 160 ? Math.round(input.height) : 0;
  const laid = {
    sources,
    hub,
    leaves,
    links: graph.links,
    width,
    requested,
    labels: input.labels,
    values: input.values,
    currency: input.currency,
    mono: input.mono,
  };
  return input.orient === "horizontal" ? layoutAcross(laid) : layoutDown(laid);
}

/** Same nodes in the same order, with the same value shares. Display scale is not part of the key. */
export function flowDiagramKey(diagram: FlowDiagram): string {
  const horizontal = diagram.orient === "horizontal";
  const crosses = diagram.nodes.map((node) => (horizontal ? node.h : node.w));
  const max = Math.max(...crosses, 1);
  const bars = diagram.nodes.map((node, index) => `${node.id}:${Math.round((crosses[index] / max) * 1000)}`).join("|");
  return `${diagram.orient}:${bars}`;
}

/**
 * Vertical bands. Bar width is the value. A ribbon's two ends are the same width and sit on the bar edges.
 * `columns` lists node ids from top to bottom.
 */
export function layoutSankey(columns: string[][], amounts: Record<string, number>, links: FlowLink[], width: number): { height: number; nodes: SankeyBox[]; ribbons: SankeyRibbon[] } {
  const max = Math.max(...Object.values(amounts), 1);
  const scale = (Math.max(width, 160) * 0.46) / max;
  const nodeH = 44;
  const barH = 14;
  const rowGap = 4;
  const bandGap = 28;
  const nodes: SankeyBox[] = [];
  let y = 0;
  columns.forEach((column, index) => {
    for (const id of column) {
      const amount = amounts[id] || 0;
      const w = amount <= 0 ? 0 : Math.max(8, amount * scale);
      nodes.push({ id, x: 0, y, w, h: nodeH, barY: y + (nodeH - barH) / 2, barH });
      y += nodeH + rowGap;
    }
    if (index < columns.length - 1) y += bandGap;
  });
  const box = new Map(nodes.map((node) => [node.id, node]));
  const ribbons: SankeyRibbon[] = [];
  for (let index = 0; index < columns.length - 1; index += 1) {
    const from = new Set(columns[index]);
    const to = new Set(columns[index + 1]);
    const band = links.filter((link) => from.has(link.source) && to.has(link.target) && link.amountMinor > 0);
    const outCursor = new Map<string, number>();
    const inCursor = new Map<string, number>();
    const ordered = [...band].sort((a, b) => (box.get(a.source)?.y || 0) - (box.get(b.source)?.y || 0) || (box.get(a.target)?.y || 0) - (box.get(b.target)?.y || 0));
    for (const link of ordered) {
      const source = box.get(link.source);
      const target = box.get(link.target);
      if (!source || !target) continue;
      const w = Math.max(1, link.amountMinor * scale);
      const x0 = source.x + (outCursor.get(link.source) || 0);
      const x1 = target.x + (inCursor.get(link.target) || 0);
      outCursor.set(link.source, (outCursor.get(link.source) || 0) + w);
      inCursor.set(link.target, (inCursor.get(link.target) || 0) + w);
      const y0 = source.barY + source.barH;
      const y1 = target.barY;
      ribbons.push({ source: link.source, target: link.target, amountMinor: link.amountMinor, d: ribbonPath(x0, y0, w, x1, y1, w) });
    }
  }
  return { height: Math.max(y, nodeH), nodes, ribbons };
}

function ribbonPath(x0: number, y0: number, w0: number, x1: number, y1: number, w1: number): string {
  const mid = y0 + (y1 - y0) / 2;
  return `M ${x0} ${y0} L ${x0 + w0} ${y0} C ${x0 + w0} ${mid}, ${x1 + w1} ${mid}, ${x1 + w1} ${y1} L ${x1} ${y1} C ${x1} ${mid}, ${x0} ${mid}, ${x0} ${y0} Z`;
}

export function linkedIds(flow: Extract<MoneyFlow, { state: "ready" }>, id: string): Set<string> {
  const keep = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const link of flow.links) {
      if (keep.has(link.source) || keep.has(link.target)) {
        if (!keep.has(link.source)) {
          keep.add(link.source);
          grew = true;
        }
        if (!keep.has(link.target)) {
          keep.add(link.target);
          grew = true;
        }
      }
    }
  }
  return keep;
}
