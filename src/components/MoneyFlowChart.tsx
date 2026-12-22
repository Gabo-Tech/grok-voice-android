import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal } from "lucide-react";
import type { FinanceAccount, FinanceCategory, FinanceFx, FinanceTransaction } from "@/lib/api";
import { ChartCard } from "@/components/ChartKit";
import { ColorSheet } from "@/components/ColorSheet";
import { ChartPeriodBar, useChartPeriod } from "@/components/ChartPeriodBar";
import { InfoTip } from "@/components/ds/InfoTip";
import { bookFromStatus } from "@/lib/financeMath";
import { boundsOf, type ChartPeriod } from "@/lib/chartPeriod";
import { buildMoneyFlow, flowDiagramKey, layoutFlowDiagram, uniqueFlowLabels, type FlowNode, type MoneyFlow } from "@/lib/moneyFlow";
import { budgetAsFlow, resolveBudget, shiftMonth, type BudgetRecord } from "@/lib/budget";
import { resolveColor } from "@/lib/entityColor";
import { formatMoney } from "@/lib/money";
import { pushOverlay } from "@/lib/history";
import { activeLocale, fill, useT } from "@/lib/i18n";

const COLOR_KEY = "grok-flow-colors";
const OPTION_KEY = "grok-flow-options";

type FlowGroupMode = "category" | "entry";

type PortraitLayout = "vertical" | "horizontal";

interface FlowOptions {
  labels: boolean;
  values: boolean;
  group: FlowGroupMode;
  mono: boolean;
  planned: boolean;
  portraitLayout: PortraitLayout;
}

function readOptions(): FlowOptions {
  try {
    const raw = localStorage.getItem(OPTION_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<FlowOptions> & { mode?: string }) : {};
    const legacy = parsed.mode;
    const group: FlowGroupMode = parsed.group === "entry" || legacy === "entry" || legacy === "source" ? "entry" : "category";
    return {
      labels: parsed.labels !== false,
      values: parsed.values !== false,
      group,
      mono: parsed.mono === true || legacy === "mono",
      planned: parsed.planned === true,
      portraitLayout: parsed.portraitLayout === "horizontal" ? "horizontal" : "vertical",
    };
  } catch {
    return { labels: true, values: true, group: "category", mono: false, planned: false, portraitLayout: "vertical" };
  }
}

export function MoneyFlowPanel({
  transactions,
  accounts,
  categories,
  display,
  fx,
  onPaintCategory,
  onReassign,
  externalPeriod = null,
  detached = false,
  onDetach,
  onFollow,
  budgets = [],
  flowColors = [],
  entityColors = [],
  flowLayout = "",
  onPaintNode,
  onLayout,
}: {
  transactions: FinanceTransaction[];
  accounts: FinanceAccount[];
  categories: FinanceCategory[];
  display: string;
  fx?: FinanceFx | null;
  onPaintCategory?: (name: string, color: string) => void;
  onReassign?: () => void;
  externalPeriod?: ChartPeriod | null;
  detached?: boolean;
  onDetach?: (period: ChartPeriod) => void;
  onFollow?: () => void;
  budgets?: BudgetRecord[];
  flowColors?: { id: string; color: string }[];
  entityColors?: { kind: string; id: string; color: string }[];
  flowLayout?: string;
  onPaintNode?: (id: string, color: string) => void;
  onLayout?: (layout: PortraitLayout) => void;
}) {
  const t = useT();
  const own = useChartPeriod("flow");
  const period = externalPeriod && !detached ? externalPeriod : own.period;
  const setPeriod = (next: ChartPeriod) => {
    onDetach?.(next);
    own.setPeriod(next);
  };
  const bounds = useMemo(() => boundsOf(period), [period]);
  const [colors, setColors] = useState<Record<string, string>>(() => Object.fromEntries((flowColors || []).filter((row) => row.id && row.color).map((row) => [row.id, row.color])));
  const [openOther, setOpenOther] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("small") === "1");
  const [colorsOpen, setColorsOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("colors") === "open");
  const [optionsOpen, setOptionsOpen] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("options") === "open");
  const [full, setFull] = useState(() => typeof window !== "undefined" && (new URLSearchParams(window.location.search).get("flow") === "full" || new URLSearchParams(window.location.search).get("full") === "1"));
  const [drill, setDrill] = useState("");
  const [options, setOptions] = useState(() => {
    if (typeof window === "undefined") return readOptions();
    const params = new URLSearchParams(window.location.search);
    const flow = params.get("flow");
    const layout: PortraitLayout = params.get("portraitLayout") === "horizontal" ? "horizontal" : flowLayout === "horizontal" ? "horizontal" : "vertical";
    const labels = params.get("labels") !== "0";
    if (flow === "plain") return { labels: false, values: false, group: "category" as const, mono: false, planned: false, portraitLayout: layout };
    if (flow === "entry" || flow === "source") return { labels, values: true, group: "entry" as const, mono: false, planned: false, portraitLayout: layout };
    if (flow === "category") return { labels, values: true, group: "category" as const, mono: false, planned: false, portraitLayout: layout };
    if (flow === "planned") return { labels: true, values: true, group: "category" as const, mono: false, planned: true, portraitLayout: layout };
    const saved = readOptions();
    return { ...saved, portraitLayout: new URLSearchParams(window.location.search).has("portraitLayout") ? layout : saved.portraitLayout };
  });
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const book = useMemo(() => bookFromStatus(fx), [fx]);
  const nowMs = useMemo(() => Date.now(), [transactions, fx, display]);
  const kinds = useMemo(() => new Map(accounts.map((account) => [account.id, account.kind])), [accounts]);
  const names = useMemo(() => new Map(accounts.map((account) => [account.id, account.name])), [accounts]);
  const months = useMemo(() => monthNames(activeLocale()), []);
  const flowLabels = useMemo(
    () => ({
      income: t("Income"),
      totalIncome: t("Total income"),
      totalSpending: t("Total spending"),
      shortfall: t("Shortfall / From savings"),
      drawn: t("From savings"),
      total: t("Total"),
      surplus: t("Surplus"),
      other: t("Rest"),
      otherIncome: t("Other income"),
      uncategorized: t("Uncategorized"),
      debt: t("Debt payments"),
      savings: t("Savings"),
      investments: t("Investments"),
      card: t("Card"),
      cash: t("Cash"),
      bank: t("Bank"),
      spending: t("Spending"),
    }),
    [t],
  );
  const flow = useMemo(() => {
    const plannedMonths = options.planned ? monthsCovered(bounds.start, bounds.end) : [];
    const plannedTxs = plannedMonths.flatMap((month) => budgetAsFlow(budgets.find((row) => row.period === month)?.lines || inheritLines(budgets, month), month));
    const rows = options.planned
      ? plannedTxs
      : transactions.map((tx) => ({
          amountMinor: tx.amountMinor,
          currency: tx.currency,
          direction: tx.direction,
          category: tx.category,
          subcategory: tx.subcategory,
          notes: tx.notes,
          date: tx.date,
          accountKind: kinds.get(tx.accountId) || "",
          fromKind: kinds.get(tx.fromAccountId) || "",
          accountName: names.get(tx.accountId) || "",
        }));
    return buildMoneyFlow(rows, {
      categories,
      display,
      book,
      nowMs,
      start: bounds.start,
      end: bounds.end,
      expandedOther: openOther,
      group: options.group,
      months,
      nodeColors: {
        ...Object.fromEntries(categories.map((row) => [row.name, resolveColor(entityColors, row.kind === "income" ? "income" : "category", row.name, row.color)])),
        ...Object.fromEntries(flowColors.filter((row) => row.id && row.color).map((row) => [row.id, row.color])),
        ...colors,
      },
      labels: flowLabels,
      owed: options.planned
        ? []
        : accounts
            .filter((account) => (account.kind === "credit_card" || account.kind === "loan" || account.kind === "other_debt") && (account.shownBalanceMinor || 0) > 0)
            .map((account) => ({ name: account.name, amountMinor: account.shownBalanceMinor || 0, currency: account.currency })),
    });
  }, [transactions, kinds, names, categories, display, book, nowMs, bounds.start, bounds.end, openOther, colors, flowColors, entityColors, options.group, options.planned, budgets, months, flowLabels, accounts]);

  useEffect(() => {
    setColors(Object.fromEntries((flowColors || []).filter((row) => row.id && row.color).map((row) => [row.id, row.color])));
  }, [flowColors]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COLOR_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, string>;
      localStorage.removeItem(COLOR_KEY);
      for (const [id, color] of Object.entries(parsed || {})) {
        if (id && color) onPaintNode?.(id, color);
      }
    } catch {
      /* A phone without saved colors just uses the series palette. */
    }
  }, [onPaintNode]);

  useEffect(() => {
    if (typeof window === "undefined" || new URLSearchParams(window.location.search).has("portraitLayout")) return;
    try {
      if (localStorage.getItem(OPTION_KEY)) return;
    } catch {
      return;
    }
    if (flowLayout === "vertical" || flowLayout === "horizontal") {
      setOptions((current) => ({ ...current, portraitLayout: flowLayout }));
    }
  }, [flowLayout]);

  useEffect(() => {
    try {
      localStorage.setItem(OPTION_KEY, JSON.stringify(options));
    } catch {
      /* Display options still apply for this visit. */
    }
  }, [options]);

  useEffect(() => {
    const onVoice = (event: Event) => {
      const detail = (event as CustomEvent<{ chart?: string; action?: string; mode?: string; name?: string; color?: string; confirmed?: boolean }>).detail || {};
      if (detail.chart && detail.chart !== "flow") return;
      if (detail.action === "labels") setOptions((current) => ({ ...current, labels: !current.labels }));
      if (detail.action === "values") setOptions((current) => ({ ...current, values: !current.values }));
      if (detail.action === "fullscreen") setFull(true);
      if (detail.action === "planned") setOptions((current) => ({ ...current, planned: !current.planned }));
      const mode = detail.mode;
      if (mode === "entry" || mode === "source") setOptions((current) => ({ ...current, group: "entry", mono: false }));
      if (mode === "category") setOptions((current) => ({ ...current, group: "category", mono: false }));
      if (mode === "mono") setOptions((current) => ({ ...current, mono: true }));
      if (mode === "vertical" || mode === "horizontal") {
        setOptions((current) => ({ ...current, portraitLayout: mode }));
        onLayout?.(mode);
      }
      const action = (detail.action || "").toLowerCase();
      const name = (detail.name || "").trim();
      if ((action === "color" || action === "paint") && name && detail.color) {
        paintColor(name, detail.color, setColors, onPaintNode);
      }
      if (action === "reset") {
        const all = !name || name === "all" || name.toLowerCase() === "colors";
        if (all && !detail.confirmed) return;
        if (all) {
          setColors({});
          try {
            localStorage.removeItem(COLOR_KEY);
          } catch {
            /* The chart still uses the defaults until reload. */
          }
          onPaintNode?.("all", "");
          return;
        }
        paintColor(name, "", setColors, onPaintNode);
      }
    };
    window.addEventListener("grok-finance-voice", onVoice);
    return () => window.removeEventListener("grok-finance-voice", onVoice);
  }, [onLayout, onPaintNode]);

  const ready = flow.state === "ready" ? flow : null;
  const view = useMemo(() => (ready ? drilled(ready, drill) : null), [ready, drill]);
  const uncategorized = (ready?.uncategorizedMinor || 0) > 0;

  const chart = (
    <FlowChart
      flow={view}
      currency={display}
      labelsOn={options.labels}
      valuesOn={options.values}
      mono={options.mono}
      tall={full}
      portraitLayout={options.portraitLayout}
      spendingLabel={t("Spending")}
      showLegend={!full}
      onDrill={(id) => setDrill(id)}
    />
  );

  const controls = (
    <>
      <button type="button" className="tune-row" aria-pressed={options.labels} onClick={() => setOptions((current) => ({ ...current, labels: !current.labels }))}>{t("Labels")}</button>
      <button type="button" className="tune-row" aria-pressed={options.values} onClick={() => setOptions((current) => ({ ...current, values: !current.values }))}>{t("Values")}</button>
      <button type="button" className="tune-row" aria-pressed={options.group === "category" && !options.mono} onClick={() => setOptions((current) => ({ ...current, group: "category", mono: false }))}>{t("By category")}</button>
      <button type="button" className="tune-row" aria-pressed={options.group === "entry"} onClick={() => setOptions((current) => ({ ...current, group: "entry", mono: false }))}>{t("By entry")}</button>
      <button type="button" className="tune-row" aria-pressed={options.portraitLayout === "vertical"} onClick={() => { setOptions((current) => ({ ...current, portraitLayout: "vertical" })); onLayout?.("vertical"); }}>{t("Top to bottom")}</button>
      <button type="button" className="tune-row" aria-pressed={options.portraitLayout === "horizontal"} onClick={() => { setOptions((current) => ({ ...current, portraitLayout: "horizontal" })); onLayout?.("horizontal"); }}>{t("Left to right")}</button>
      <button type="button" className="tune-row" aria-pressed={options.mono} onClick={() => setOptions((current) => ({ ...current, mono: !current.mono }))}>{t("One color")}</button>
      <button type="button" className="tune-row" aria-pressed={options.planned} onClick={() => setOptions((current) => ({ ...current, planned: !current.planned }))}>{t("Planned")}</button>
      <button type="button" className="tune-row" onClick={() => setColorsOpen(true)}>{t("Chart colors")}</button>
      <button type="button" className="tune-row" aria-pressed={openOther} onClick={() => setOpenOther((value) => !value)}>{openOther ? t("Group small flows") : t("Show small flows")}</button>
      {detached && onFollow ? (
        <button type="button" className="tune-row" onClick={onFollow}>{t("Use the dashboard period")}</button>
      ) : null}
    </>
  );

  const title = flowTitle(period, bounds, t);
  const periodName = periodCaption(period, bounds, t);
  const paint = (id: string, color: string) => {
    paintColor(id, color, setColors, onPaintNode);
    const node = ready?.nodes.find((row) => row.id === id);
    const category = categories.find((row) => row.name === id || row.name === node?.label);
    if (category) onPaintCategory?.(category.name, color);
  };
  return (
    <ChartCard title={title} action={<InfoTip label={t("Money flow")} text={t("Same totals as Activity for this period. A card charge is spending. Paying the card is separate.")} />} >
      <div className="filter-row mt-2" data-swipe-ignore="">
        <ChartPeriodBar period={period} onChange={setPeriod} />
        <span className="sr-only">{periodName}</span>
        <div className="ml-auto flex shrink-0 items-center">
          <button type="button" className="icon-hit" aria-expanded={optionsOpen} aria-label={t("Options")} onClick={() => setOptionsOpen((value) => !value)}>
            <SlidersHorizontal className="size-5" strokeWidth={1.5} aria-hidden />
          </button>
          <button type="button" className="icon-hit" aria-expanded={colorsOpen} aria-label={t("Chart colors")} onClick={() => setColorsOpen((value) => !value)}>
            <PaletteIcon />
          </button>
          <button type="button" className="icon-hit" aria-label={t("Full screen")} onClick={() => setFull(true)}>
            <ExpandIcon />
          </button>
        </div>
      </div>
      <div className={`flow-panel ${optionsOpen ? "open" : ""}`} inert={optionsOpen ? undefined : true}>
        <div>
          <div className="flow-sheet" role="region" aria-label={t("Options")}>
            <div className="flex items-center justify-between gap-3 border-b border-[var(--line-soft)] pb-2">
              <h2 className="text-[15px] leading-5">{t("Options")}</h2>
              <button type="button" className="fin-chip min-h-11" onClick={() => setOptionsOpen(false)}>{t("Close")}</button>
            </div>
            {controls}
          </div>
        </div>
      </div>
      {colorsOpen && ready ? (
        <ColorSheet
          series={uniqueFlowLabels(ready.nodes.filter((node) => node.role !== "child" && node.amountMinor > 0)).map((node) => ({
            id: node.id,
            label: node.label,
            color: colors[node.id] || colors[node.label] || node.color,
            amountMinor: node.amountMinor,
            group: colorGroup(node),
          }))}
          currency={display}
          groups={[
            { id: "income", label: t("Income") },
            { id: "spend", label: t("Spending") },
            { id: "save", label: t("Savings and investments") },
          ]}
          onPaint={paint}
          onResetAll={() => paint("all", "")}
          onClose={() => setColorsOpen(false)}
        />
      ) : null}
      {drill ? (
        <button type="button" className="fin-chip mt-2" onClick={() => setDrill("")}>
          {t("Back")}
        </button>
      ) : null}
      <div className="mt-3 overflow-x-auto" data-swipe-ignore="" data-flow-state={flow.state}>
        {flow.state === "empty" ? (
          <p className="text-[15px] leading-5">{options.planned ? t("No budget for this period.") : t("Nothing recorded in this period. Income and spending will show up here.")}</p>
        ) : flow.state === "needs-rate" ? (
          <p className="text-[15px] leading-5">{fill("This chart needs a rate for {codes}.", { codes: flow.missing.join(", ") })}</p>
        ) : full ? null : chart}
        {flow.state === "ready" && flow.noIncome ? <p className="fin-muted mt-2 text-[13px] leading-5">{t("No income this month. Spending still shows.")}</p> : null}
        {flow.state === "ready" && flow.owed.length > 0 ? (
          <div className="mt-3 space-y-1">
            {flow.owed.length > 0 ? (
              <div className="pt-2">
                <p className="text-[13px] leading-5">{t("Still owed")}</p>
                <ul>
                  {flow.owed.map((row) => (
                    <li key={row.name} className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[15px]">
                      <span className="min-w-0 grow basis-24 break-words">{row.name}</span>
                      <span className="fin-num ml-auto shrink-0 text-[var(--negative)]">{formatMoney(row.amountMinor, flow.currency)}</span>
                    </li>
                  ))}
                </ul>
                <p className="fin-muted text-[13px] leading-5">{t("Card and loan balances. They are not added to this period's spending.")}</p>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {uncategorized && onReassign ? (
        <button type="button" className="fin-chip mt-2" onClick={onReassign}>
          {t("Set a category")}
        </button>
      ) : null}
      {full
        ? createPortal(
            <FullFlow
              title={title}
              scale={scale}
              pan={pan}
              onScale={setScale}
              onPan={setPan}
              onClose={() => {
                setFull(false);
                setScale(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              {chart}
            </FullFlow>,
            document.body,
          )
        : null}
    </ChartCard>
  );
}

function periodCaption(period: ChartPeriod, bounds: { start: string; end: string }, t: (english: string) => string): string {
  const locale = activeLocale() === "ca-ES-valencia" ? "ca-ES" : activeLocale();
  if ((period.preset === "this" || period.preset === "last") && bounds.start) {
    return new Date(`${bounds.start}T12:00:00`).toLocaleDateString(locale, { month: "long", year: "numeric" });
  }
  if (period.preset === "all") return t("All");
  if (bounds.start && bounds.end && period.preset === "custom") return `${bounds.start} – ${bounds.end}`;
  const labels: Record<string, string> = { this: "This month", last: "Last month", "3m": "3M", "6m": "6M", ytd: "YTD", "1y": "1Y", all: "All", custom: "Custom" };
  return t(labels[period.preset] || "This month");
}

function flowTitle(period: ChartPeriod, bounds: { start: string; end: string }, t: (english: string) => string): string {
  return fill("Income and spending, {period}", { period: periodCaption(period, bounds, t) });
}

function monthNames(locale: string): string[] {
  const tag = locale === "ca-ES-valencia" ? "ca-ES" : locale;
  return Array.from({ length: 12 }, (_, index) => new Date(2026, index, 1).toLocaleDateString(tag, { month: "short" }).replace(".", ""));
}

function monthsCovered(start: string, end: string): string[] {
  if (!start) return [];
  const out: string[] = [];
  let cursor = start.slice(0, 7);
  const last = (end || start).slice(0, 7);
  while (cursor && cursor <= last && out.length < 18) {
    out.push(cursor);
    cursor = shiftMonth(cursor, 1);
  }
  return out;
}

function inheritLines(budgets: BudgetRecord[], month: string) {
  return resolveBudget(budgets, month).budget?.lines || [];
}

function drilled(flow: MoneyFlow, id: string): MoneyFlow {
  if (flow.state !== "ready" || !id) return flow;
  const node = flow.nodes.find((row) => row.id === id);
  if (!node || (node.role !== "sink" && node.role !== "child")) return flow;
  const keep = new Set<string>([id, ...flow.links.filter((link) => link.source === id).map((link) => link.target)]);
  if (node.role === "child") {
    const parent = flow.links.find((link) => link.target === id)?.source;
    if (parent) keep.add(parent);
  }
  const nodes = flow.nodes.filter((row) => keep.has(row.id));
  const links = flow.links.filter((link) => keep.has(link.source) && keep.has(link.target));
  return { ...flow, nodes, links };
}

function FlowChart({
  flow,
  currency,
  labelsOn,
  valuesOn,
  mono,
  tall,
  portraitLayout,
  spendingLabel,
  showLegend,
  onDrill,
}: {
  flow: MoneyFlow | null;
  currency: string;
  labelsOn: boolean;
  valuesOn: boolean;
  mono: boolean;
  tall: boolean;
  portraitLayout: "vertical" | "horizontal";
  spendingLabel: string;
  showLegend: boolean;
  onDrill: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [orient, setOrient] = useState<"vertical" | "horizontal">(portraitLayout);
  useEffect(() => {
    const read = () => {
      const portrait = window.matchMedia("(orientation: portrait)").matches;
      setOrient(portrait ? portraitLayout : "horizontal");
    };
    read();
    window.addEventListener("resize", read);
    screen.orientation?.addEventListener("change", read);
    return () => {
      window.removeEventListener("resize", read);
      screen.orientation?.removeEventListener("change", read);
    };
  }, [portraitLayout, tall]);

  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    const read = () => {
      const stage = node.closest(".flow-full-stage") as HTMLElement | null;
      const width = Math.round(node.clientWidth);
      const height = stage ? Math.round(stage.clientHeight) : 0;
      setBox((current) => (Math.abs(current.width - width) <= 1 && Math.abs(current.height - height) <= 1 ? current : { width, height }));
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    const stage = node.closest(".flow-full-stage");
    if (stage) observer.observe(stage);
    return () => observer.disconnect();
  }, [tall, orient]);

  const diagram = useMemo(() => {
    if (!flow || flow.state !== "ready") return null;
    const width = box.width >= 280 ? box.width : orient === "horizontal" ? 880 : 400;
    return layoutFlowDiagram({
      nodes: flow.nodes,
      links: flow.links,
      orient,
      labels: labelsOn,
      values: valuesOn,
      currency,
      spendingLabel,
      mono,
      width,
      height: tall && box.height >= 160 ? box.height : 0,
    });
  }, [flow, orient, labelsOn, valuesOn, currency, spendingLabel, mono, box.width, box.height, tall]);

  if (!flow || flow.state !== "ready" || !diagram) return null;
  const legendNodes = uniqueFlowLabels(flow.nodes.filter((node) => node.amountMinor > 0 && node.role !== "child"));
  const plotHeight = tall ? Math.max(box.height, diagram.height) : diagram.height;
  return (
    <div className="flow-stage" data-flow-orient={diagram.orient} data-flow-key={flowDiagramKey(diagram)}>
      <div ref={host} className="flow-plot" style={{ height: plotHeight }}>
      <svg
        data-shot="money-flow"
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        role="img"
        aria-label={spendingLabel}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: "block", width: "100%", height: "100%" }}
      >
        {(diagram.leaders || []).map((leader, index) => (
          <path key={`leader-${index}`} d={leader.d} fill="none" stroke="var(--text-tertiary)" strokeWidth={1} />
        ))}
        {diagram.ribbons.map((ribbon, index) => (
          <path key={`ribbon-${index}`} d={ribbon.d} fill={ribbon.color} fillOpacity={0.48} />
        ))}
        {diagram.nodes.map((node) => {
          const anchorX = node.labelAnchor === "end" ? node.labelX + node.labelW : node.labelX;
          const hitX = Math.min(node.x, node.lines.length ? node.labelX : node.x);
          const hitY = Math.min(node.y, node.lines.length ? node.labelY : node.y);
          const hitR = Math.max(node.x + node.w, node.lines.length ? node.labelX + node.labelW : node.x + node.w);
          const hitB = Math.max(node.y + node.h, node.lines.length ? node.labelY + node.labelH : node.y + node.h);
          return (
          <g key={node.id} onClick={() => onDrill(node.id)} style={{ cursor: "pointer" }}>
            <rect x={node.x} y={node.y} width={node.w} height={node.h} fill={node.color} />
            {node.labelBackdrop && node.lines.length ? (
              <rect x={node.labelX - 3} y={node.labelY - 1} width={node.labelW + 6} height={node.labelH + 2} fill="var(--surface-0)" />
            ) : null}
            {node.labelDot ? <circle cx={node.labelX - 9} cy={node.labelY + 6} r={3} fill={node.color} /> : null}
            {node.lines.length ? (
              <text
                x={anchorX}
                y={node.labelY + 13}
                textAnchor={node.labelAnchor === "end" ? "end" : "start"}
                fontSize={13}
                fontFamily="system-ui, sans-serif"
                fontStyle={node.italic ? "italic" : "normal"}
                style={{ pointerEvents: "none" }}
              >
                {node.labelMode === "inline" ? (
                  <>
                    <tspan fill="var(--text-primary)">{node.lines[0]}</tspan>
                    {node.lines.slice(1).map((line) => (
                      <tspan key={line} fill="var(--text-tertiary)"> {line}</tspan>
                    ))}
                  </>
                ) : (
                  node.lines.map((line, index) => (
                    <tspan key={`${node.id}-${index}`} x={anchorX} dy={index === 0 ? 0 : 17} fill={index === 0 ? "var(--text-primary)" : "var(--text-tertiary)"}>
                      {line}
                    </tspan>
                  ))
                )}
              </text>
            ) : null}
            <rect
              x={hitX}
              y={hitY}
              width={Math.max(node.w, hitR - hitX)}
              height={Math.max(node.h, hitB - hitY)}
              fill="transparent"
              role="button"
              tabIndex={0}
              aria-label={node.lines.length ? node.lines.join(", ") : node.label}
              onClick={() => onDrill(node.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onDrill(node.id);
                }
              }}
            />
          </g>
          );
        })}
      </svg>
      </div>
      {showLegend && !tall ? (
        <ul className="flow-legend">
          {legendNodes.map((node) => (
            <li key={node.id} className="flow-key flex min-h-11 items-baseline justify-between gap-2 leading-5">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="fin-swatch" style={{ background: node.color }} aria-hidden="true" />
                <span className="min-w-0">{node.label}</span>
              </span>
              <span className="fin-num shrink-0">{formatMoney(node.amountMinor, currency)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function paintColor(
  id: string,
  color: string,
  setColors: (update: (current: Record<string, string>) => Record<string, string>) => void,
  onPaintNode?: (id: string, color: string) => void,
) {
  setColors((current) => {
    const next = { ...current };
    if (!color) {
      if (id === "all") {
        for (const key of Object.keys(next)) delete next[key];
      } else {
        delete next[id];
      }
    } else {
      next[id] = color;
    }
    return next;
  });
  onPaintNode?.(id, color);
}

function colorGroup(node: FlowNode): "income" | "spend" | "save" {
  if (node.kind === "savings" || node.kind === "investment" || node.kind === "drawn") return "save";
  if (node.role === "source" || node.role === "pool" || node.kind === "income" || node.kind === "pool") return "income";
  return "spend";
}


function PaletteIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M11 3.5a7.5 7.5 0 1 0 0 15h1.2a1.8 1.8 0 0 0 0-3.6h-.4a1.4 1.4 0 0 1 0-2.8H14a4.5 4.5 0 0 0 4.5-4.5A4.1 4.1 0 0 0 11 3.5Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="7.5" cy="9" r="1" fill="currentColor" />
      <circle cx="11" cy="7" r="1" fill="currentColor" />
      <circle cx="14.5" cy="9" r="1" fill="currentColor" />
    </svg>
  );
}

function ExpandIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
      <path d="M8 4H4v4M14 4h4v4M8 18H4v-4M14 18h4v-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function FullFlow({
  title,
  scale,
  pan,
  onScale,
  onPan,
  onClose,
  children,
}: {
  title: string;
  scale: number;
  pan: { x: number; y: number };
  onScale: (scale: number) => void;
  onPan: (pan: { x: number; y: number }) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT();
  const stage = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);
  const view = useRef({ scale, pan, onScale, onPan });
  view.current = { scale, pan, onScale, onPan };
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => pushOverlay(() => closeRef.current()), []);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const check = () => {
      setMoreBelow(node.scrollHeight > node.clientHeight + 12 && node.scrollTop + node.clientHeight < node.scrollHeight - 12);
    };
    check();
    const soon = window.setTimeout(check, 240);
    const later = window.setTimeout(check, 700);
    node.addEventListener("scroll", check, { passive: true });
    const observer = new ResizeObserver(check);
    observer.observe(node);
    return () => {
      window.clearTimeout(soon);
      window.clearTimeout(later);
      node.removeEventListener("scroll", check);
      observer.disconnect();
    };
  }, [children, scale]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const points = new Map<number, { x: number; y: number }>();
    let distance = 0;
    let originX = 0;
    let originY = 0;
    let moved = false;
    let lastTap = 0;

    const zoomBy = (factor: number) => {
      const next = Math.min(4, Math.max(1, view.current.scale * factor));
      view.current.onScale(next);
      if (next === 1) view.current.onPan({ x: 0, y: 0 });
    };
    const place = (id: number, x: number, y: number) => points.set(id, { x, y });
    const pinch = () => {
      if (points.size !== 2) return 0;
      const [a, b] = [...points.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      place(event.pointerId, event.clientX, event.clientY);
      originX = event.clientX;
      originY = event.clientY;
      moved = false;
      node.setPointerCapture?.(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !points.has(event.pointerId)) return;
      event.preventDefault();
      place(event.pointerId, event.clientX, event.clientY);
      const dx = event.clientX - originX;
      const dy = event.clientY - originY;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      view.current.onPan({ x: view.current.pan.x + dx, y: view.current.pan.y + dy });
      originX = event.clientX;
      originY = event.clientY;
    };
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      points.delete(event.pointerId);
      if (!moved) {
        const now = Date.now();
        if (now - lastTap < 300) zoomBy(view.current.scale < 1.6 ? 2.2 / view.current.scale : 1 / view.current.scale);
        lastTap = now;
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      for (const touch of Array.from(event.changedTouches)) place(touch.identifier, touch.clientX, touch.clientY);
      originX = event.touches[0]?.clientX || 0;
      originY = event.touches[0]?.clientY || 0;
      moved = false;
      distance = pinch();
    };
    const onTouchMove = (event: TouchEvent) => {
      event.preventDefault();
      for (const touch of Array.from(event.changedTouches)) place(touch.identifier, touch.clientX, touch.clientY);
      const nextDistance = pinch();
      if (event.touches.length >= 2 && distance > 0 && nextDistance > 0) {
        zoomBy(nextDistance / distance);
        distance = nextDistance;
        moved = true;
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - originX;
      const dy = touch.clientY - originY;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      view.current.onPan({ x: view.current.pan.x + dx, y: view.current.pan.y + dy });
      originX = touch.clientX;
      originY = touch.clientY;
    };
    const onTouchEnd = (event: TouchEvent) => {
      for (const touch of Array.from(event.changedTouches)) points.delete(touch.identifier);
      distance = pinch();
      if (points.size === 0 && !moved) {
        const now = Date.now();
        if (now - lastTap < 300) zoomBy(view.current.scale < 1.6 ? 2.2 / view.current.scale : 1 / view.current.scale);
        lastTap = now;
      }
    };

    node.addEventListener("pointerdown", onPointerDown);
    node.addEventListener("pointermove", onPointerMove);
    node.addEventListener("pointerup", onPointerUp);
    node.addEventListener("pointercancel", onPointerUp);
    node.addEventListener("touchstart", onTouchStart, { passive: true });
    node.addEventListener("touchmove", onTouchMove, { passive: false });
    node.addEventListener("touchend", onTouchEnd);
    node.addEventListener("touchcancel", onTouchEnd);
    return () => {
      node.removeEventListener("pointerdown", onPointerDown);
      node.removeEventListener("pointermove", onPointerMove);
      node.removeEventListener("pointerup", onPointerUp);
      node.removeEventListener("pointercancel", onPointerUp);
      node.removeEventListener("touchstart", onTouchStart);
      node.removeEventListener("touchmove", onTouchMove);
      node.removeEventListener("touchend", onTouchEnd);
      node.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  const zoom = (next: number) => onScale(Math.min(4, Math.max(1, next)));

  return (
    <div className="flow-full" data-swipe-ignore="" role="dialog" aria-modal="true" aria-label={title}>
      <div ref={stage} className="flow-full-stage">
        <div className="flow-full-scale" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transformOrigin: "center center" }}>
          {children}
        </div>
        {moreBelow ? <span className="flow-more" aria-hidden="true" /> : null}
      </div>
      <div className="flow-full-bar">
        <button type="button" className="fin-chip" onClick={onClose}>
          {t("Close")}
        </button>
          <button type="button" className="flow-zoom" onClick={() => zoom(scale / 1.25)} aria-label={t("Zoom out")}>
            −
          </button>
          <button type="button" className="flow-zoom" onClick={() => zoom(scale * 1.25)} aria-label={t("Zoom in")}>
            +
          </button>
        <button
          type="button"
          className="fin-chip"
          onClick={() => {
            onScale(1);
            onPan({ x: 0, y: 0 });
          }}
        >
          {t("Reset")}
        </button>
      </div>
    </div>
  );
}
