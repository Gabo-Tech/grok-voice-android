import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { InfoTip } from "@/components/ds/InfoTip";
import { PeriodMenu } from "@/components/ds/PeriodMenu";
import { EmptyState, Notice, PageChrome, RowButton } from "@/components/PageChrome";
import { Sheet, SheetFooter } from "@/components/Sheet";
import { Minus, Plus, RefreshCw, Repeat, SlidersHorizontal } from "lucide-react";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FinanceCarousel, type ChartPick } from "@/components/FinanceCharts";
import { HoldingsChart } from "@/components/HoldingsChart";
import { PriceSources } from "@/components/PriceSources";
import type { FinanceState } from "@/hooks/useFinance";
import type { FinanceAccount, FinanceRule, FinanceTransaction } from "@/lib/api";
import { formatQuantity, isHoldingAccount, originalHolding, positionOf } from "@/lib/financeLedger";
import { formatMoney, kindLabel, majorString, typeLabel } from "@/lib/money";
import { entryTitle, filterRules, filterTransactions, groupOf, isDebt, periodBounds, priceSourceLabel, ruleAmount, type PeriodId } from "@/lib/financeView";
import { resolveColor, shownColor } from "@/lib/entityColor";
import { ColorEditor, ColorSheet } from "@/components/ColorSheet";
import { appliedFilters, clearedFilters, withoutFilter, type FilterId, type LedgerFilters } from "@/lib/financeFilters";
import { overdueBillPrompts, type BillPrompt } from "@/lib/financeDebt";
import { bookFromStatus, cardDisplayMinor, cardDueDate, cardPosture, debtPayoff, debtProgram, headlineOf, nextDue, plannedHits, utilization } from "@/lib/financeMath";
import { FinanceDashboard, todayIso, useFinanceRateWatch, type WorthFocus } from "@/components/FinanceDashboard";
import { BudgetSection } from "@/components/BudgetSection";
import { FinanceOverview } from "@/components/FinanceOverview";
import { FINANCE_TABS, readFinanceTab, type FinanceTab } from "@/lib/financeTabs";
import { ProgramSheet } from "@/components/ProgramSheet";
import { BillPromptSheet } from "@/components/BillPromptSheet";
import { CASH_WALLET, PayWith } from "@/components/PayWith";
import { activeLocale, fill, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import "@/finance.css";

type SheetKind = "transaction" | "account" | "investment" | "rule" | "pay" | "add";

const FINANCE_TAB_KEY = "grok-finance-tab";

function readStoredTab(): string | null {
  try {
    if (typeof window !== "undefined") {
      const asked = new URLSearchParams(window.location.search).get("finance");
      if (asked) return asked;
    }
    return sessionStorage.getItem(FINANCE_TAB_KEY);
  } catch {
    return null;
  }
}

const KINDS = ["bank", "cash", "credit_card", "loan", "other_debt", "other"] as const;
const PERIODS: PeriodId[] = ["this", "last", "six", "year", "all"];
const LEADS = [0, 1, 2, 3, 7] as const;
const CADENCE = ["", "weekly", "monthly", "yearly"] as const;

function tabLabel(tab: FinanceTab): string {
  if (tab === "overview") return "Overview";
  if (tab === "activity") return "Activity";
  if (tab === "accounts") return "Accounts";
  if (tab === "holdings") return "Holdings";
  return "Plan";
}

function swipeBlocked(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("[data-swipe-ignore], input, textarea, select, [role='slider'], [role='dialog']"));
}

export function FinancePage({
  finance,
  active = true,
  onOpenCurrency,
}: {
  finance: FinanceState;
  active?: boolean;
  onOpenCurrency?: () => void;
}) {
  const t = useT();
  useFinanceRateWatch(finance);
  const rateDay = useRef(todayIso());
  const debtOpened = useRef(false);
  const [tab, setTab] = useState<FinanceTab>(() => readFinanceTab(readStoredTab()));
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [colorAccount, setColorAccount] = useState<FinanceAccount | null>(null);
  const [priceAccount, setPriceAccount] = useState<FinanceAccount | null>(null);
  const [editingAccount, setEditingAccount] = useState<FinanceAccount | null>(null);
  const [editingTx, setEditingTx] = useState<FinanceTransaction | null>(null);
  const [editingRule, setEditingRule] = useState<FinanceRule | null>(null);
  const [paying, setPaying] = useState<FinanceAccount | null>(null);
  const [classFilter, setClassFilter] = useState("all");
  const [directionFilter, setDirectionFilter] = useState(() => {
    const asked = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("dir") || "";
    return asked === "income" || asked === "expense" || asked === "payment" ? asked : "all";
  });
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState<PeriodId>("this");
  const [focusMonth, setFocusMonth] = useState("");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [exportNote, setExportNote] = useState("");
  const [categorySheet, setCategorySheet] = useState(false);
  const [accountPreset, setAccountPreset] = useState("cash");
  const [txPreset, setTxPreset] = useState("expense");
  const [groupFocus, setGroupFocus] = useState<WorthFocus | "all">("all");
  const [billQueue, setBillQueue] = useState<BillPrompt[]>([]);
  const [billIndex, setBillIndex] = useState(0);
  const billCheckDone = useRef(false);

  const accounts = finance.snapshot.accounts;
  const rules = finance.snapshot.rules.filter((rule) => rule.cadence || rule.nextDate);
  const bounds = useMemo(() => periodBounds(period, new Date(), focusMonth), [period, focusMonth]);
  const activity = useMemo(
    () =>
      filterTransactions(finance.snapshot.transactions, {
        start: bounds.start,
        end: bounds.end,
        accountId: accountFilter,
        category: categoryFilter,
        currency: currencyFilter,
        direction: directionFilter,
        recurrence: classFilter,
        group: groupFilter,
        accounts,
      }),
    [finance.snapshot.transactions, bounds, accountFilter, categoryFilter, currencyFilter, directionFilter, classFilter, groupFilter, accounts],
  );
  const today = todayIso();
  const planned = useMemo(() => {
    return plannedHits(finance.snapshot.rules, finance.snapshot.transactions, today).filter((hit) => {
      if (bounds.start && hit.date < bounds.start) return false;
      if (bounds.end && hit.date > bounds.end) return false;
      if (accountFilter !== "all" && hit.accountId !== accountFilter) return false;
      if (categoryFilter !== "all" && hit.category !== categoryFilter) return false;
      if (currencyFilter !== "all" && hit.currency !== currencyFilter) return false;
      if (directionFilter !== "all" && hit.direction !== directionFilter) return false;
      if (classFilter === "once" && hit.purpose !== "one_off") return false;
      if (classFilter === "recurring" && hit.purpose === "one_off") return false;
      return true;
    });
  }, [finance.snapshot.rules, finance.snapshot.transactions, today, bounds, accountFilter, categoryFilter, currencyFilter, directionFilter, classFilter]);
  const chartAccounts = useMemo(
    () =>
      accounts.filter((account) => {
        if (accountFilter !== "all" && account.id !== accountFilter) return false;
        if (currencyFilter !== "all" && account.currency !== currencyFilter) return false;
        if (groupFilter !== "all" && groupOf(account.kind) !== groupFilter) return false;
        return true;
      }),
    [accounts, accountFilter, currencyFilter, groupFilter],
  );
  const currencies = useMemo(() => [...new Set(accounts.map((account) => account.currency).filter(Boolean))], [accounts]);
  const categories = useMemo(() => {
    const names = new Set(finance.snapshot.categories.map((category) => category.name));
    for (const tx of finance.snapshot.transactions) if (tx.category) names.add(tx.category);
    return [...names];
  }, [finance.snapshot.categories, finance.snapshot.transactions]);
  const pickChart = (pick: ChartPick) => {
    if (pick.accountId) setAccountFilter(pick.accountId);
    if (pick.category) setCategoryFilter(pick.category);
    if (pick.currency) setCurrencyFilter(pick.currency);
    if (pick.group) setGroupFilter(pick.group);
    if (pick.month) setFocusMonth(pick.month);
  };
  const chooseTab = (next: FinanceTab, focus?: WorthFocus | "all") => {
    setTab(next);
    try {
      sessionStorage.setItem(FINANCE_TAB_KEY, next);
    } catch {
      /* The tab still changes for this render when storage is blocked. */
    }
    if (next === "activity") setDirectionFilter("all");
    if (next === "accounts") setGroupFocus(focus ?? "all");
    document.getElementById(`finance-tab-${next}`)?.scrollIntoView({ inline: "nearest", block: "nearest" });
  };
  const swipeRef = useRef<HTMLDivElement>(null);
  const tabListRef = useRef<HTMLDivElement>(null);
  const [tabMeasure, setTabMeasure] = useState(0);
  useEffect(() => {
    const list = tabListRef.current;
    if (!list) return;
    const bump = () => setTabMeasure((n) => n + 1);
    bump();
    const soon = window.setTimeout(bump, 180);
    const later = window.setTimeout(bump, 460);
    const observer = new ResizeObserver(bump);
    observer.observe(list);
    return () => {
      window.clearTimeout(soon);
      window.clearTimeout(later);
      observer.disconnect();
    };
  }, [tab]);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const dragOrigin = useRef<{ x: number; y: number; locked: "x" | "y" | null } | null>(null);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [pageHeight, setPageHeight] = useState(0);
  const [priceNote, setPriceNote] = useState("");
  const tabIndex = Math.max(0, FINANCE_TABS.indexOf(tab));
  const tabIndicator = (() => {
    const list = tabListRef.current;
    const buttons = list ? [...list.querySelectorAll<HTMLElement>(".fin-tab")] : [];
    const from = buttons[tabIndex];
    if (!from) return { left: tabIndex * 20, width: 20, unit: "%" as const };
    const span = swipeRef.current?.clientWidth || 1;
    const frac = Math.max(-1, Math.min(1, -dragX / span));
    const toward = buttons[tabIndex + (frac >= 0 ? 1 : -1)] || from;
    const mix = Math.abs(frac);
    void tabMeasure;
    const mark = (button: HTMLElement) => {
      const label = button.querySelector<HTMLElement>(".tab-label") || button;
      return { left: button.offsetLeft + label.offsetLeft, width: label.offsetWidth };
    };
    const start = mark(from);
    const end = mark(toward);
    return {
      left: start.left + (end.left - start.left) * mix,
      width: start.width + (end.width - start.width) * mix,
      unit: "px" as const,
    };
  })();
  useEffect(() => {
    const current = pageRefs.current[tabIndex];
    if (!current) return;
    const contentHeight = (node: HTMLElement | null) => {
      if (!node) return 0;
      let bottom = 0;
      for (const child of node.children) {
        if (!(child instanceof HTMLElement)) continue;
        bottom = Math.max(bottom, child.offsetTop + child.offsetHeight);
      }
      return bottom;
    };
    const measure = () => {
      const neighbor = dragX < -8 ? pageRefs.current[tabIndex + 1] : dragX > 8 ? pageRefs.current[tabIndex - 1] : null;
      setPageHeight(Math.max(contentHeight(current), contentHeight(neighbor)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(current);
    return () => observer.disconnect();
  }, [tabIndex, dragX, finance.snapshot, finance.busy]);
  const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const exportSummary = () => {
    const account = accounts.find((row) => row.id === accountFilter);
    void finance
      .exportPdf({
        period: focusMonth || period,
        account: account?.name || "",
        category: categoryFilter === "all" ? "" : categoryFilter,
        currency: currencyFilter === "all" ? "" : currencyFilter,
        direction: directionFilter === "all" ? "" : directionFilter,
        locale: activeLocale(),
      })
      .then((file) => {
        setExportNote(file.shared ? t("Share sheet opened. Nothing was uploaded.") : t("PDF stays on this phone until you share it."));
        if (!file.shared && file.dataB64) downloadBase64(file.fileName, file.dataB64);
      })
      .catch(() => setExportNote(t("Could not write the PDF.")));
  };

  useEffect(() => {
    const onVoice = (event: Event) => {
      const detail = (event as CustomEvent<{ view?: string; navigate?: boolean }>).detail || {};
      if (detail.navigate === false || !detail.view) return;
      const asked = detail.view === "budget" ? "plan" : detail.view;
      const next = readFinanceTab(asked);
      chooseTab(next === "overview" && detail.view === "charts" ? "overview" : next);
    };
    window.addEventListener("grok-finance-voice", onVoice);
    return () => window.removeEventListener("grok-finance-voice", onVoice);
  }, []);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (new URLSearchParams(window.location.search).get("program") === "1") {
      setSheet("rule");
    }
  }, []);

  useEffect(() => {
    if (debtOpened.current) return;
    if (new URLSearchParams(window.location.search).get("edit") !== "debt") return;
    const loan = finance.snapshot.accounts.find((account) => account.kind === "loan" || account.kind === "other_debt");
    if (!loan) return;
    debtOpened.current = true;
    setEditingAccount(loan);
    setAccountPreset(loan.kind);
    setSheet("account");
    setTab("accounts");
    window.setTimeout(() => document.querySelector(".color-field")?.scrollIntoView({ block: "center" }), 80);
  }, [finance.snapshot.accounts]);

  useEffect(() => {
    const shot = new URLSearchParams(window.location.search).get("shot");
    if (!shot) return;
    const node = document.querySelector(`[data-shot="${shot}"]`);
    node?.scrollIntoView({ block: "start" });
  }, [tab]);

  useEffect(() => {
    if (!active || !finance.inApp) return;
    rateDay.current = todayIso();
    finance.refreshRates();
    const id = window.setInterval(() => {
      const next = todayIso();
      if (next === rateDay.current) return;
      rateDay.current = next;
      finance.refreshRates();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [active, finance.inApp, finance.refreshRates]);

  const otherSheetOpen = sheet !== null || categorySheet || colorAccount !== null || priceAccount !== null;
  useEffect(() => {
    if (!active || billCheckDone.current || otherSheetOpen) return;
    const pending = overdueBillPrompts(finance.snapshot.rules, finance.snapshot.transactions, accounts, today);
    if (!pending.length) return;
    billCheckDone.current = true;
    setBillQueue(pending);
    setBillIndex(0);
  }, [active, otherSheetOpen, finance.snapshot.rules, finance.snapshot.transactions, accounts, today]);
  const currentBill = active && billIndex < billQueue.length ? billQueue[billIndex] : null;

  const openAdd = () => {
    setEditingAccount(null);
    setEditingTx(null);
    setEditingRule(null);
    if (tab === "activity") {
      setTxPreset("expense");
      setSheet("transaction");
    } else if (tab === "holdings") {
      setSheet("investment");
    } else if (tab === "accounts") {
      if (groupFocus === "invested") setSheet("investment");
      else {
        setAccountPreset(groupFocus === "debt" ? "credit_card" : groupFocus === "cash" ? "cash" : "bank");
        setSheet("account");
      }
    } else if (tab === "overview") {
      setSheet("rule");
    } else if (tab === "plan") {
      setSheet("add");
    }
  };
  const openBank = () => {
    setEditingAccount(null);
    setAccountPreset("bank");
    setSheet("account");
  };
  const openCard = () => {
    setEditingAccount(null);
    setAccountPreset("credit_card");
    setSheet("account");
  };
  const openIncome = () => {
    setEditingTx(null);
    setTxPreset("income");
    setSheet("transaction");
  };
  const openBill = () => {
    setEditingRule(null);
    setSheet("rule");
  };
  const openInvestment = () => {
    setEditingAccount(null);
    setSheet("investment");
  };
  const openAccount = (account: FinanceAccount) => {
    setEditingAccount(account);
    setSheet(isHoldingAccount(account) ? "investment" : "account");
  };
  const openTransaction = (tx: FinanceTransaction) => {
    setEditingTx(tx);
    setSheet("transaction");
  };
  const openRule = (rule: FinanceRule) => {
    setEditingRule(rule);
    setSheet("rule");
  };

  const searched = query.trim()
    ? activity.filter((tx) => `${tx.category} ${tx.notes} ${tx.currency} ${tx.direction}`.toLowerCase().includes(query.trim().toLowerCase()))
    : activity;
  const ledgerRules = filterRules(
    rules.filter((rule) => rule.purpose !== "investment_payout" || tab !== "activity"),
    {
      accountId: accountFilter,
      category: categoryFilter,
      currency: currencyFilter,
      direction: directionFilter,
      recurrence: classFilter,
      group: groupFilter,
      query,
      accounts,
    },
  );
  const empty = accounts.length === 0 && finance.snapshot.transactions.length === 0 && finance.snapshot.rules.length === 0;

  const ledger = (lock: "expense" | "income" | "any") => (
    <div className="space-y-4">
      <input className="mb-3 min-h-12 w-full border border-border bg-transparent px-3 text-base" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("Search")} aria-label={t("Search")} />
      <Activity
        rows={searched}
        rules={ledgerRules}
        classFilter={classFilter}
        directionFilter={directionFilter}
        directionLock={lock}
        onClass={setClassFilter}
        onDirection={setDirectionFilter}
        period={period}
        onPeriod={(next) => {
          setFocusMonth("");
          setPeriod(next);
        }}
        accountFilter={accountFilter}
        onAccountFilter={setAccountFilter}
        categoryFilter={categoryFilter}
        onCategory={setCategoryFilter}
        currencyFilter={currencyFilter}
        onCurrency={setCurrencyFilter}
        categories={categories}
        currencies={currencies}
        onEditCategories={() => setCategorySheet(true)}
        onAdd={openAdd}
        onProgram={openBill}
        onTransaction={openTransaction}
        onRule={openRule}
        planned={planned}
        showPlanned={false}
        heading=""
        accounts={accounts}
      />
    </div>
  );

  return (
    <div className="finance flex min-h-0 flex-1 flex-col">
      <PageChrome
        mark
        title={t("Finance")}
        info={<InfoTip label={t("Finance")} text={t("On this phone. No bank login.")} />}
      >
        {finance.error && <Notice title={t(finance.error)} onDismiss={() => finance.setError(null)} />}
        <div ref={tabListRef} role="tablist" aria-label={t("Finance")} className="fin-tabs sticky top-0 z-10">
          {FINANCE_TABS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`finance-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`finance-panel-${id}`}
              className="fin-tab"
              onClick={() => chooseTab(id)}
            >
              <span className="tab-label">{t(tabLabel(id))}</span>
            </button>
          ))}
          <span
            className="fin-tab-indicator"
            style={{
              width: tabIndicator.unit === "px" ? tabIndicator.width : "20%",
              transform: `translateX(${tabIndicator.left}${tabIndicator.unit})`,
              transition: dragging || reducedMotion ? "none" : "transform 180ms var(--ease, ease)",
            }}
          />
        </div>
        <div
          ref={swipeRef}
          className="fin-swipe"
          style={pageHeight > 0 ? { height: pageHeight } : undefined}
          onPointerDown={(event) => {
            if (event.clientX < 24 || event.clientX > window.innerWidth - 24) return;
            if (swipeBlocked(event.target)) return;
            dragOrigin.current = { x: event.clientX, y: event.clientY, locked: null };
          }}
          onPointerMove={(event) => {
            const origin = dragOrigin.current;
            if (!origin) return;
            const dx = event.clientX - origin.x;
            const dy = event.clientY - origin.y;
            if (!origin.locked) {
              if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
              origin.locked = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
              if (origin.locked === "y") {
                dragOrigin.current = null;
                return;
              }
              setDragging(true);
            }
            const width = swipeRef.current?.clientWidth || 1;
            const atStart = tabIndex === 0 && dx > 0;
            const atEnd = tabIndex === FINANCE_TABS.length - 1 && dx < 0;
            setDragX(atStart || atEnd ? dx * 0.15 : Math.max(-width, Math.min(width, dx)));
          }}
          onPointerUp={() => {
            const origin = dragOrigin.current;
            dragOrigin.current = null;
            if (!origin || origin.locked !== "x") {
              setDragging(false);
              setDragX(0);
              return;
            }
            const width = swipeRef.current?.clientWidth || 1;
            if (dragX <= -width * 0.22 && tabIndex < FINANCE_TABS.length - 1) chooseTab(FINANCE_TABS[tabIndex + 1]);
            else if (dragX >= width * 0.22 && tabIndex > 0) chooseTab(FINANCE_TABS[tabIndex - 1]);
            setDragging(false);
            setDragX(0);
          }}
          onPointerCancel={() => {
            dragOrigin.current = null;
            setDragging(false);
            setDragX(0);
          }}
        >
          <div
            className="fin-swipe-track"
            style={{
              transform: `translate3d(calc(${-tabIndex * 100}% + ${dragX}px), 0, 0)`,
              transition: dragging || reducedMotion ? "none" : "transform 180ms var(--ease, ease)",
            }}
          >
          <div ref={(node) => { pageRefs.current[0] = node; }} role="tabpanel" id="finance-panel-overview" aria-labelledby="finance-tab-overview" data-finance-tabpanel="overview" className="fin-swipe-page" inert={tab === "overview" ? undefined : true}>
            <FinanceOverview
              finance={finance}
              accounts={accounts}
              onFocus={(focus) => (focus === "invested" ? chooseTab("holdings") : chooseTab("accounts", focus))}
              onOpenActivity={() => chooseTab("activity")}
              priceNote={priceNote}
              onRefreshPrices={() => {
                void finance.refreshPrices().then(setPriceNote);
              }}
            />
            {empty ? (
              <div className="fin-stack mt-4 w-full min-w-0 space-y-3">
                <StartCard title={t("Add a bank")} body={t("A bank or wallet you spend from.")} onClick={openBank} />
                <StartCard title={t("Add a card")} body={t("A card or loan. Payments reduce what you owe.")} onClick={openCard} />
                <StartCard title={t("Add income")} body={t("Money coming in.")} onClick={openIncome} />
                <StartCard title={t("Add a bill")} body={t("Rent, a subscription, or anything with a date.")} onClick={openBill} />
              </div>
            ) : null}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                className="fin-primary"
                onClick={() => {
                  setTxPreset("expense");
                  setEditingTx(null);
                  setSheet("transaction");
                }}
              >
                {t("Add expense")}
              </button>
              <div className="flex flex-wrap gap-x-4">
                <button type="button" className="fin-chip" onClick={openIncome}>{t("Add income")}</button>
                <button type="button" className="fin-chip" onClick={openBank}>{t("Add account")}</button>
                <button type="button" className="fin-chip" onClick={openBill}>{t("Program a bill")}</button>
              </div>
            </div>
            <button type="button" className="fin-chip mt-4 w-full" onClick={exportSummary}>{t("Export PDF")}</button>
            <div className="mt-6" data-finance-charts data-shot="donut">
              <FinanceCarousel
                accounts={chartAccounts}
                transactions={finance.snapshot.transactions}
                rules={finance.snapshot.rules}
                display={finance.snapshot.defaultCurrency}
                fx={finance.snapshot.fx}
                prices={finance.snapshot.prices}
                busy={finance.refreshing}
                onOpenSettings={onOpenCurrency}
                onPick={pickChart}
                categories={finance.snapshot.categories}
                entityColors={finance.snapshot.entityColors}
                onPaint={finance.paintColor}
              />
            </div>
          </div>
          <div ref={(node) => { pageRefs.current[1] = node; }} role="tabpanel" id="finance-panel-activity" aria-labelledby="finance-tab-activity" data-finance-tabpanel="activity" className="fin-swipe-page" inert={tab === "activity" ? undefined : true}>
            <FinanceDashboard
              finance={finance}
              accounts={accounts}
              place="activity"
              onProgram={openBill}
              onIncome={openIncome}
              onFocus={(focus) => (focus === "invested" ? chooseTab("holdings") : chooseTab("accounts", focus))}
            >
              {ledger("any")}
            </FinanceDashboard>
          </div>
          <div ref={(node) => { pageRefs.current[2] = node; }} role="tabpanel" id="finance-panel-accounts" aria-labelledby="finance-tab-accounts" data-finance-tabpanel="accounts" className="fin-swipe-page" inert={tab === "accounts" ? undefined : true}>
            <AccountsBoard
              accounts={accounts}
              focus={groupFocus}
              transactions={finance.snapshot.transactions}
              rules={finance.snapshot.rules}
              onPaid={finance.markPaid}
              onOpen={openAccount}
              onPay={(account) => {
                setPaying(account);
                setSheet("pay");
              }}
              onAddAccount={() => {
                setEditingAccount(null);
                setAccountPreset("bank");
                setSheet("account");
              }}
              onAddCash={() => {
                setEditingAccount(null);
                setAccountPreset("cash");
                setSheet("account");
              }}
              onAddDebt={() => {
                setEditingAccount(null);
                setAccountPreset("credit_card");
                setSheet("account");
              }}
              onAddLoan={() => {
                setEditingAccount(null);
                setAccountPreset("loan");
                setSheet("account");
              }}
              display={finance.snapshot.defaultCurrency}
              fx={finance.snapshot.fx}
              quotes={finance.snapshot.prices?.quotes || []}
              onColor={setColorAccount}
              entityColors={finance.snapshot.entityColors}
            />
          </div>
          <div ref={(node) => { pageRefs.current[3] = node; }} role="tabpanel" id="finance-panel-holdings" aria-labelledby="finance-tab-holdings" data-finance-tabpanel="holdings" className="fin-swipe-page" inert={tab === "holdings" ? undefined : true}>
            <HoldingsTotal
              accounts={accounts.filter((account) => isHoldingAccount(account))}
              display={finance.snapshot.defaultCurrency}
              fx={finance.snapshot.fx}
              quotes={finance.snapshot.prices?.quotes || []}
              onRefresh={() => {
                void finance.refreshPrices();
              }}
            />
            <AccountList
              rows={accounts.filter((account) => isHoldingAccount(account))}
              transactions={finance.snapshot.transactions}
              rules={finance.snapshot.rules}
              onPaid={finance.markPaid}
              emptyTitle={t("No holdings yet")}
              emptyBody={t("A coin, a metal, a fund, or something you value yourself.")}
              centerEmpty
              action={t("Add investment")}
              onAdd={openInvestment}
              onOpen={openAccount}
              attempts={finance.snapshot.prices?.attempts || []}
              onDiagnose={setPriceAccount}
              priceNote={finance.snapshot.prices?.lastError || ""}
              display={finance.snapshot.defaultCurrency}
              fx={finance.snapshot.fx}
              quotes={finance.snapshot.prices?.quotes || []}
              onColor={setColorAccount}
              entityColors={finance.snapshot.entityColors}
            />
            <div className="mt-6" data-shot="holdings-chart">
              <HoldingsChart
                accounts={accounts}
                display={finance.snapshot.defaultCurrency}
                fx={finance.snapshot.fx}
                prices={finance.snapshot.prices}
                history={finance.snapshot.history || []}
                onRecolor={(account, color) => finance.paintColor("account", account.id, color)}
                onPaint={finance.paintColor}
                entityColors={finance.snapshot.entityColors}
                onUnpriced={setPriceAccount}
              />
            </div>
          </div>
          <div ref={(node) => { pageRefs.current[4] = node; }} role="tabpanel" id="finance-panel-plan" aria-labelledby="finance-tab-plan" data-finance-tabpanel="plan" className="fin-swipe-page" inert={tab === "plan" ? undefined : true}>
            <div className="plan-board" data-shot="plan">
              <BudgetSection finance={finance} />
            </div>
          </div>
          </div>
        </div>
        {exportNote ? <p className="fin-muted mt-3 text-sm leading-5">{exportNote}</p> : null}
      </PageChrome>
      {tab === "activity" ? (
        <div className="fin-actions">
          <button type="button" className="fin-chip" onClick={openAdd}>
            {t("Add expense")}
          </button>
          <button type="button" className="fin-chip" onClick={openIncome}>
            {t("Add income")}
          </button>
          <button type="button" className="fin-chip" onClick={openBill}>
            {t("Program a bill")}
          </button>
        </div>
      ) : null}
      <Sheet open={sheet === "add"} title={t("Add")} onClose={() => setSheet(null)} className="finance">
        <div className="flex flex-col">
          <button type="button" className="flex min-h-11 items-center gap-3 text-left text-[16px]" onClick={() => { setTxPreset("expense"); setEditingTx(null); setSheet("transaction"); }}>
            <Minus strokeWidth={1.5} size={18} aria-hidden="true" />
            {t("Expense")}
          </button>
          <button type="button" className="flex min-h-11 items-center gap-3 text-left text-[16px]" onClick={() => { setTxPreset("income"); setEditingTx(null); setSheet("transaction"); }}>
            <Plus strokeWidth={1.5} size={18} aria-hidden="true" />
            {t("Income")}
          </button>
          <button type="button" className="flex min-h-11 items-center gap-3 text-left text-[16px]" onClick={() => { setEditingRule(null); setSheet("rule"); }}>
            <Repeat strokeWidth={1.5} size={18} aria-hidden="true" />
            {t("Recurring bill")}
          </button>
        </div>
      </Sheet>
      <TransactionSheet
        open={sheet === "transaction"}
        finance={finance}
        editing={editingTx}
        onClose={() => setSheet(null)}
        presetDirection={txPreset}
      />
      <AccountSheet
        open={sheet === "account" || sheet === "investment"}
        investment={sheet === "investment"}
        finance={finance}
        editing={editingAccount}
        presetKind={accountPreset}
        onClose={() => setSheet(null)}
      />
      <ProgramSheet open={sheet === "rule"} finance={finance} editing={editingRule} onClose={() => setSheet(null)} />
      <PriceSources
        open={priceAccount != null}
        account={priceAccount ? finance.snapshot.accounts.find((row) => row.id === priceAccount.id) || priceAccount : null}
        attempts={finance.snapshot.prices?.attempts || []}
        onClose={() => setPriceAccount(null)}
        onRefresh={(account) => finance.refreshHolding(account.id)}
        onSave={(account, coingeckoId, paprikaId) => finance.setHoldingProvider(account.id, coingeckoId, paprikaId)}
      />
      <PayCardSheet open={sheet === "pay"} finance={finance} card={paying} onClose={() => setSheet(null)} />
      <CategorySheet open={categorySheet} finance={finance} onClose={() => setCategorySheet(false)} />
      <BillPromptSheet
        bill={currentBill}
        finance={finance}
        onDone={() => setBillIndex((index) => index + 1)}
        onClose={() => {
          setBillQueue([]);
          setBillIndex(0);
        }}
      />
      {colorAccount ? (
        <ColorSheet
          series={[{ id: colorAccount.id, label: colorAccount.name, color: resolveColor(finance.snapshot.entityColors, "account", colorAccount.id, colorAccount.color) }]}
          currency={finance.snapshot.defaultCurrency}
          initialId={colorAccount.id}
          onPaint={(_id, color) => finance.paintColor("account", colorAccount.id, color)}
          onClose={() => setColorAccount(null)}
        />
      ) : null}
    </div>
  );
}

function StartCard({ title, body, onClick }: { title: string; body: string; onClick: () => void }) {
  return (
    <button type="button" className="fin-panel w-full min-h-28 text-left" onClick={onClick}>
      <p className="text-base font-extrabold tracking-wide uppercase">{title}</p>
      <p className="mt-2 text-sm leading-5 text-muted-foreground">{body}</p>
    </button>
  );
}

function Activity({
  rows,
  rules,
  classFilter,
  directionFilter,
  onClass,
  onDirection,
  period,
  onPeriod,
  accountFilter,
  onAccountFilter,
  categoryFilter,
  onCategory,
  currencyFilter,
  onCurrency,
  groupFilter = "all",
  onGroup,
  categories,
  currencies,
  onEditCategories,
  onAdd,
  onProgram,
  onTransaction,
  onRule,
  planned,
  accounts,
  directionLock = "any",
  filtersOnly = false,
  showPlanned = true,
  heading = "",
}: {
  rows: FinanceTransaction[];
  rules: FinanceRule[];
  classFilter: string;
  directionFilter: string;
  onClass: (value: string) => void;
  onDirection: (value: string) => void;
  directionLock?: "expense" | "income" | "any";
  filtersOnly?: boolean;
  showPlanned?: boolean;
  heading?: string;
  period: PeriodId;
  onPeriod: (value: PeriodId) => void;
  accountFilter: string;
  onAccountFilter: (value: string) => void;
  categoryFilter: string;
  onCategory: (value: string) => void;
  currencyFilter: string;
  onCurrency: (value: string) => void;
  groupFilter?: string;
  onGroup?: (value: string) => void;
  categories: string[];
  currencies: string[];
  onEditCategories: () => void;
  onAdd: () => void;
  onProgram?: () => void;
  onTransaction: (tx: FinanceTransaction) => void;
  onRule: (rule: FinanceRule) => void;
  planned: { scheduleId: string; name: string; date: string; amountMinor: number | null; currency: string }[];
  accounts: FinanceAccount[];
}) {
  const t = useT();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [view, setView] = useState<"transactions" | "recurring">(() => {
    const asked = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("act") || "";
    return asked === "recurring" ? "recurring" : "transactions";
  });
  const filters: LedgerFilters = {
    account: accountFilter,
    category: categoryFilter,
    currency: currencyFilter,
    recurrence: classFilter,
    direction: directionFilter,
    group: groupFilter,
  };
  const applied = appliedFilters(
    filters,
    {
      account: accounts.find((account) => account.id === accountFilter)?.name || accountFilter,
      category: categoryFilter,
      currency: currencyFilter,
      recurrence: t(classLabel(classFilter)),
      direction: t(directionLabel(directionFilter)),
      group: t(groupLabel(groupFilter)),
    },
    directionLock,
  );
  const clearOne = (id: FilterId) => {
    const next = withoutFilter(filters, id, directionLock);
    if (id === "account") onAccountFilter(next.account);
    if (id === "category") onCategory(next.category);
    if (id === "currency") onCurrency(next.currency);
    if (id === "recurrence") onClass(next.recurrence);
    if (id === "direction") onDirection(next.direction);
    if (id === "group") onGroup?.(next.group);
  };
  const clearAll = () => {
    const next = clearedFilters(directionLock);
    onAccountFilter(next.account);
    onCategory(next.category);
    onCurrency(next.currency);
    onClass(next.recurrence);
    onDirection(next.direction);
    onGroup?.("all");
  };
  return (
    <div className="min-w-0">
      <div className="filter-row mb-2">
        <PeriodMenu
          value={period}
          options={PERIODS.map((id) => ({ id, label: periodLabel(id) }))}
          onChange={(id) => onPeriod(id as PeriodId)}
        />
        <button type="button" className="icon-hit ml-auto" aria-expanded={filtersOpen} aria-label={applied.length > 0 ? `${t("Filters")} ${applied.length}` : t("Filters")} onClick={() => setFiltersOpen(true)}>
          <SlidersHorizontal className="size-5" strokeWidth={1.5} />
        </button>
      </div>
      {applied.length > 0 ? (
        <div className="chip-scroller mb-3">
          {applied.map((chip) => (
            <button key={chip.id} type="button" className="fin-chip" onClick={() => clearOne(chip.id)} aria-label={`${t("Remove filter")}: ${chip.label}`}>
              {chip.label} ×
            </button>
          ))}
        </div>
      ) : null}
      {typeof document !== "undefined"
        ? createPortal(
      <Sheet open={filtersOpen} title={t("Filters")} onClose={() => setFiltersOpen(false)} className="finance" footer={
        <Button type="button" variant="outline" className="w-full" onClick={clearAll}>{t("Clear filters")}</Button>
      }>
        <div className="space-y-5">
          <FilterGroup label={t("Accounts")}>
            <Chip on={accountFilter === "all"} onClick={() => onAccountFilter("all")}>{t("All accounts")}</Chip>
            {accounts.map((account) => (
              <Chip key={account.id} on={accountFilter === account.id} onClick={() => onAccountFilter(account.id)}>{account.name}</Chip>
            ))}
          </FilterGroup>
          <FilterGroup label={t("Categories")}>
            <Chip on={categoryFilter === "all"} onClick={() => onCategory("all")}>{t("All categories")}</Chip>
            {categories.map((category) => (
              <Chip key={category} on={categoryFilter === category} onClick={() => onCategory(category)}>{category}</Chip>
            ))}
            <Chip on={false} onClick={onEditCategories}>{t("Edit categories")}</Chip>
          </FilterGroup>
          <FilterGroup label={t("Currencies")}>
            <Chip on={currencyFilter === "all"} onClick={() => onCurrency("all")}>{t("All currencies")}</Chip>
            {currencies.map((currency) => (
              <Chip key={currency} on={currencyFilter === currency} onClick={() => onCurrency(currency)}>{currency}</Chip>
            ))}
          </FilterGroup>
          <FilterGroup label={t("How often")}>
            <Chip on={classFilter === "all"} onClick={() => onClass("all")}>{t("All")}</Chip>
            <Chip on={classFilter === "recurring"} onClick={() => onClass("recurring")}>{t("Recurring")}</Chip>
            <Chip on={classFilter === "once"} onClick={() => onClass("once")}>{t("Once")}</Chip>
            <Chip on={classFilter === "irregular"} onClick={() => onClass("irregular")}>{t("Irregular")}</Chip>
          </FilterGroup>
          {directionLock === "income" ? null : (
            <FilterGroup label={t("Type")}>
              {directionLock === "any" ? <Chip on={directionFilter === "all"} onClick={() => onDirection("all")}>{t("All")}</Chip> : null}
              <Chip on={directionFilter === "expense"} onClick={() => onDirection("expense")}>{t("Expense")}</Chip>
              {directionLock === "any" ? <Chip on={directionFilter === "income"} onClick={() => onDirection("income")}>{t("Income")}</Chip> : null}
              <Chip on={directionFilter === "payment"} onClick={() => onDirection("payment")}>{t("Payment")}</Chip>
            </FilterGroup>
          )}
          {onGroup ? (
            <FilterGroup label={t("Holdings")}>
              <Chip on={groupFilter === "all"} onClick={() => onGroup("all")}>{t("All")}</Chip>
              <Chip on={groupFilter === "money"} onClick={() => onGroup("money")}>{t("Money")}</Chip>
              <Chip on={groupFilter === "debt"} onClick={() => onGroup("debt")}>{t("You owe")}</Chip>
              <Chip on={groupFilter === "investment"} onClick={() => onGroup("investment")}>{t("Investments")}</Chip>
            </FilterGroup>
          ) : null}
        </div>
      </Sheet>,
            document.body,
          )
        : null}
      {filtersOnly ? null : (
        <div className="m3-tabs mb-3" role="tablist" aria-label={t("Activity")}>
          <button type="button" role="tab" aria-selected={view === "transactions"} onClick={() => setView("transactions")}><span className="tab-label">{t("Transactions")}</span></button>
          <button type="button" role="tab" aria-selected={view === "recurring"} onClick={() => setView("recurring")}><span className="tab-label">{t("Recurring")}</span></button>
        </div>
      )}
      {filtersOnly || view !== "recurring" ? null : rules.length === 0 ? (
        <EmptyState title={t("Nothing in this filter")} body={t("No recurring bills match. Try another filter, or program one.")} actionLabel={t("Program a bill")} onAction={onProgram || onAdd} />
      ) : (
        <RuleRows rules={rules} accounts={accounts} onOpen={onRule} />
      )}
      {filtersOnly || view === "recurring" || !showPlanned || planned.length === 0 ? null : (
        <section className="mb-6">
          <h2 className="fin-kicker mb-2">{t("Planned")}</h2>
          <p className="fin-muted mb-2 text-sm">{t("Not actual")}</p>
          <div className="space-y-2">
            {planned.map((hit) => (
              <button key={`${hit.scheduleId}-${hit.date}`} type="button" className="fin-planned flex min-h-12 w-full items-baseline justify-between gap-3 px-3 py-3 text-left" onClick={() => {
                const rule = rules.find((row) => row.id === hit.scheduleId);
                if (rule) onRule(rule);
              }}>
                <span>
                  <span className="block text-base">{hit.name}</span>
                  <span className="fin-muted text-sm">{hit.date}</span>
                </span>
                <span className="fin-num">{hit.amountMinor != null ? formatMoney(hit.amountMinor, hit.currency) : ""}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {filtersOnly || view !== "transactions" || directionLock !== "any" || rows.length > 0 || (showPlanned && planned.length > 0) ? null : (
        <EmptyState title={t("Nothing in this filter")} body={t("Try another filter, or log it in Talk.")} actionLabel={t("Add transaction")} onAction={onAdd} />
      )}
      {filtersOnly || view !== "transactions" || rows.length === 0 ? null : (
        <section className="pb-2">
          {heading ? <h2 className="fin-kicker activity-heading mb-2">{heading}</h2> : null}
          <TxRows rows={rows} accounts={accounts} onOpen={onTransaction} />
        </section>
      )}
    </div>
  );
}

function shownMinor(amount: number, currency: string, display: string, fx: Parameters<typeof bookFromStatus>[0]): number {
  const head = headlineOf([{ amountMinor: amount, currency }], display, bookFromStatus(fx), Date.now());
  return head.state === "ready" ? head.amountMinor : amount;
}

function aiSource(attempts: { symbol: string; source: string; status: string; detail: string }[], symbol: string): string {
  const row = [...attempts].reverse().find((item) => item.source === "ai" && item.status === "ok" && item.symbol.toUpperCase() === symbol.toUpperCase());
  const detail = (row?.detail || "").trim();
  try {
    if (detail.startsWith("http")) return new URL(detail).host.replace(/^www\./, "");
  } catch {
    /* The detail stays as written. */
  }
  return detail && detail !== "AI estimate" ? detail : "web";
}

function priceAgo(ms: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (minutes < 1) return fill("just now", {});
  if (minutes < 60) return fill("{n} min ago", { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 48) return fill("{n} h ago", { n: hours });
  return fill("{n} d ago", { n: Math.round(hours / 24) });
}

function AccountList({
  rows,
  transactions,
  rules,
  onPaid,
  emptyTitle,
  emptyBody,
  action,
  onAdd,
  centerEmpty = false,
  onOpen,
  onPay,
  onDiagnose,
  priceNote = "",
  attempts = [],
  display = "",
  fx,
  quotes = [],
  onColor,
  entityColors = [],
}: {
  rows: FinanceAccount[];
  transactions: FinanceTransaction[];
  rules: FinanceState["snapshot"]["rules"];
  onPaid: (id: string) => void;
  emptyTitle: string;
  emptyBody: string;
  action: string;
  onAdd: () => void;
  centerEmpty?: boolean;
  onOpen: (account: FinanceAccount) => void;
  onPay?: (account: FinanceAccount) => void;
  onDiagnose?: (account: FinanceAccount) => void;
  priceNote?: string;
  attempts?: NonNullable<FinanceState["snapshot"]["prices"]>["attempts"];
  display?: string;
  fx?: FinanceState["snapshot"]["fx"];
  quotes?: NonNullable<FinanceState["snapshot"]["prices"]>["quotes"];
  onColor?: (account: FinanceAccount) => void;
  entityColors?: { kind: string; id: string; color: string }[];
}) {
  return (
    <div className="space-y-1">
      {rows.length === 0 ? (
        <EmptyState title={emptyTitle} body={emptyBody} actionLabel={action} onAction={onAdd} center={centerEmpty} />
      ) : (
        <AccountRows rows={rows} onOpen={onOpen} transactions={transactions} rules={rules} onPaid={onPaid} onPay={onPay} onDiagnose={onDiagnose} priceNote={priceNote} attempts={attempts} display={display} fx={fx} quotes={quotes} onColor={onColor} entityColors={entityColors} />
      )}
      {rows.length > 0 ? (
        <button type="button" className="add-row" onClick={onAdd}>
          <Plus className="size-5 shrink-0" strokeWidth={1.5} aria-hidden />
          {action}
        </button>
      ) : null}
    </div>
  );
}

function HoldingsTotal({
  accounts,
  display,
  fx,
  quotes,
  onRefresh,
}: {
  accounts: FinanceAccount[];
  display: string;
  fx?: FinanceState["snapshot"]["fx"];
  quotes: NonNullable<FinanceState["snapshot"]["prices"]>["quotes"];
  onRefresh: () => void;
}) {
  const t = useT();
  if (accounts.length === 0) return null;
  const book = bookFromStatus(fx);
  const now = Date.now();
  let sum = 0;
  let priced = 0;
  for (const account of accounts) {
    const position = positionOf(account, display, book, quotes, now);
    if (position.unpriced || position.amountMinor == null) continue;
    if ((position.currency || "").toUpperCase() !== (display || "").toUpperCase()) continue;
    sum += position.amountMinor;
    priced += 1;
  }
  return (
    <div className="holdings-bar">
      {priced > 0 ? <span className="text-base">{t("Total")}</span> : null}
      {priced > 0 ? <span className="fin-num">{formatMoney(sum, display || accounts[0]?.currency || "")}</span> : null}
      <button type="button" className="icon-hit" aria-label={t("Refresh price now")} onClick={onRefresh}>
        <RefreshCw className="size-5" strokeWidth={1.5} aria-hidden />
      </button>
    </div>
  );
}

function AccountRows({
  rows,
  onOpen,
  transactions,
  rules,
  onPaid,
  onPay,
  onDiagnose,
  priceNote = "",
  attempts = [],
  display = "",
  fx,
  quotes = [],
  onColor,
  entityColors = [],
}: {
  rows: FinanceAccount[];
  onOpen: (account: FinanceAccount) => void;
  transactions: FinanceTransaction[];
  rules: FinanceState["snapshot"]["rules"];
  onPaid: (id: string) => void;
  onPay?: (account: FinanceAccount) => void;
  onDiagnose?: (account: FinanceAccount) => void;
  priceNote?: string;
  attempts?: NonNullable<FinanceState["snapshot"]["prices"]>["attempts"];
  display?: string;
  fx?: FinanceState["snapshot"]["fx"];
  quotes?: NonNullable<FinanceState["snapshot"]["prices"]>["quotes"];
  onColor?: (account: FinanceAccount) => void;
  entityColors?: { kind: string; id: string; color: string }[];
}) {
  const t = useT();
  return (
    <div className="space-y-3">
      {rows.map((account) => {
        const posture = cardPosture(account.kind === "credit_card" ? account.shownBalanceMinor : null);
        const displayMinor = account.kind === "credit_card" ? cardDisplayMinor(account.shownBalanceMinor) : account.shownBalanceMinor;
        const position = positionOf(account, display, bookFromStatus(fx), quotes, Date.now());
        const original = originalHolding(account, position, display);
        const quantity = original.quantity || (account.units ? formatQuantity(account.units) : "");
        const holding = isHoldingAccount(account);
        const unitLine = account.marketPrice != null && account.marketPriceCurrency
          ? formatMoney(Math.round(account.marketPrice * 10 ** (["JPY", "KRW", "VND", "CLP"].includes(account.marketPriceCurrency.toUpperCase()) ? 0 : 2)), account.marketPriceCurrency)
          : "";
        const money = holding
          ? !position.unpriced && position.amountMinor != null
            ? formatMoney(position.amountMinor, position.currency)
            : unitLine || fill("No price for {name}", { name: account.name })
          : displayMinor == null
            ? t("Not set")
            : formatMoney(shownMinor(displayMinor, account.currency, display, fx), (display || account.currency).toUpperCase());
        const nativeLine = holding
          ? [quantity, original.nativeMinor != null ? formatMoney(original.nativeMinor, original.nativeCurrency) : ""].filter(Boolean).join(" · ")
          : display && account.currency && account.currency.toUpperCase() !== display.toUpperCase() && displayMinor != null
            ? formatMoney(displayMinor, account.currency)
            : "";
        const owed = isDebt(account.kind);
        const card = account.kind === "credit_card";
        const payoff = debtPayoff(account, transactions);
        const due = nextDue(account, rules);
        const used = card ? utilization(account.shownBalanceMinor, account.creditLimitMinor) : null;
        const charges = card ? transactions.filter((tx) => tx.accountId === account.id && tx.direction === "expense").slice(0, 3) : [];
        const paidCount = transactions.filter((tx) => tx.accountId === account.id && tx.direction === "payment").length;
        const program = account.kind === "loan" || account.kind === "other_debt"
          ? debtProgram({
              startDate: account.paymentStart,
              dueDate: account.dueDate,
              cadence: account.cadence,
              endKind: account.paymentEndKind,
              endCount: account.paymentEndCount,
              endDate: account.paymentEndDate,
              paidCount,
            }, todayIso())
          : null;
        const billDue = owed && due && !program?.finished && !(card && (posture === "credit" || posture === "paid"));
        return (
          <div key={account.id} className="border border-border px-3 py-3">
            <div className="flex items-start">
            <button type="button" className="fin-icon shrink-0" aria-label={fill("Color for {name}", { name: account.name })} onClick={() => onColor?.(account)}>
              <span className="fin-swatch" style={{ background: resolveColor(entityColors, "account", account.id, account.color) }} />
            </button>
            <RowButton onClick={() => onOpen(account)} className={cn("account-line min-w-0 flex-1 px-0 py-0", holding && "holding-line")}>
              <div className="min-w-0 flex-1">
                <p className="holding-name text-base break-words">{account.name}</p>
                <p className="text-sm break-words text-muted-foreground">
                  {t(kindLabel(account.kind))}
                  {posture === "credit" ? ` · ${t("Credit")}` : ""}
                  {owed && posture !== "credit" && account.shownBalanceMinor != null && account.shownBalanceMinor > 0 ? ` · ${t("Remaining")}` : ""}
                  {account.kind === "investment" && account.investmentType ? ` · ${t(typeLabel(account.investmentType))}` : ""}
                  {account.kind === "investment" && account.shownBalanceMinor != null ? ` · ${t("Worth")}` : ""}
                  {account.calendarEventId ? ` · ${t("On Calendar")}` : ""}
                </p>
              </div>
              <span className={cn("account-value text-right", holding && "holding-value")}>
                <span className={cn("holding-amount block text-xl font-medium tabular-nums", (account.marketWorthMinor ?? displayMinor) == null && position.unpriced && "text-base font-normal text-muted-foreground")}>{money}</span>
                {nativeLine ? <span className="fin-muted block text-[13px] leading-4">{nativeLine}</span> : null}
              </span>
            </RowButton>
            </div>
            {account.marketPrice != null ? (
              <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
                {account.marketEstimated
                  ? `${t("AI estimate")} · ${aiSource(attempts || [], account.marketSymbol || "")} · ${t("Updated just now")}`
                    : account.marketSource === "manual"
                    ? t("Your price")
                    : priceSourceLabel(account.marketSource || "")}
                {!account.marketEstimated && account.marketStale ? ` · ${t("Rates are stale")}` : ""}
                {!account.marketEstimated && account.marketFetchedMs ? ` · ${fill("Updated {ago}", { ago: priceAgo(account.marketFetchedMs) })}` : ""}
              </p>
            ) : null}
            {holding && position.unpriced && !unitLine ? (
              <button type="button" className="fin-textbtn mt-1 underline" onClick={() => onDiagnose?.(account)}>
                {t("No price")}
              </button>
            ) : null}
            {position.unpriced && priceNote ? <p className="mt-1 text-[13px] leading-5 text-[var(--negative)]">{priceNote}</p> : null}
            {owed && payoff && payoff.paid > 0 ? (
              <div className="mt-2">
                <span className="fin-track">
                  <span style={{ width: `${Math.round(payoff.ratio * 100)}%` }} />
                </span>
                <p className="fin-muted mt-1 text-sm">{fill("{paid} paid down", { paid: formatMoney(payoff.paid, account.currency) })}</p>
              </div>
            ) : null}
            {card && account.creditLimitMinor != null && used != null ? (
              <div className="mt-2">
                <span className="fin-track">
                  <span style={{ width: `${Math.min(100, Math.round(used * 100))}%` }} />
                </span>
                <p className="fin-muted mt-1 text-sm">
                  {t("Utilization")} · {posture === "credit" ? t("In credit") : `${Math.round(used * 100)}%`} · {formatMoney(account.creditLimitMinor, account.currency)}
                </p>
              </div>
            ) : null}
            {card && charges.length > 0 ? (
              <div className="mt-2 space-y-1">
                <p className="stamp">{t("Recent charges")}</p>
                {charges.map((tx) => (
                  <p key={tx.id} className="text-sm text-muted-foreground">
                    {tx.date} · {tx.category || t("Expense")} · {formatMoney(tx.amountMinor, tx.currency)}
                  </p>
                ))}
              </div>
            ) : null}
            {card && onPay ? (
              <button type="button" className="fin-chip mt-3 min-h-12 w-full" onClick={() => onPay(account)}>{t("Pay card")}</button>
            ) : null}
            {program && program.endKind !== "none" ? (
              <p className="fin-muted mt-2 text-[13px] leading-5">
                {program.remaining != null ? fill("{count} payments left", { count: program.remaining }) : ""}
                {program.remaining != null && program.endDate ? " · " : ""}
                {program.endDate ? fill("Ends {date}", { date: program.endDate }) : ""}
              </p>
            ) : null}
            {billDue && due ? (
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground">
                  {t("Next payment")}
                  {due.date ? ` · ${due.date}` : ""}
                  {due.amount != null ? ` · ${formatMoney(due.amount, due.currency || account.currency)}` : ""}
                </p>
                {due.id ? (
                  <button type="button" className="stamp min-h-12 shrink-0" onClick={() => onPaid(due.id)}>{t("Mark paid")}</button>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function TxRows({
  rows,
  accounts,
  onOpen,
}: {
  rows: FinanceTransaction[];
  accounts: FinanceAccount[];
  onOpen: (tx: FinanceTransaction) => void;
}) {
  const t = useT();
  const ordered = [...rows].sort((a, b) => b.date.localeCompare(a.date) || b.createdMs - a.createdMs);
  const groups: { date: string; rows: FinanceTransaction[] }[] = [];
  for (const tx of ordered) {
    const last = groups[groups.length - 1];
    if (!last || last.date !== tx.date) groups.push({ date: tx.date, rows: [tx] });
    else last.rows.push(tx);
  }
  return (
    <div>
      {groups.map((group) => (
        <section key={group.date}>
          <h3 className="tx-day">{group.date}</h3>
          <div className="divide-y divide-border border-b border-border">
            {group.rows.map((tx) => {
              const account = accounts.find((row) => row.id === tx.accountId);
              const source = accounts.find((row) => row.id === tx.fromAccountId);
              const title = entryTitle(tx) || t(directionLabel(tx.direction));
              const tone = tx.direction === "income" ? "text-[var(--positive)]" : tx.direction === "transfer" ? "" : "text-[var(--negative)]";
              const sign = tx.direction === "income" ? "+" : tx.direction === "transfer" ? "" : "−";
              const method = tx.direction === "payment" && source ? `${t("From")} ${source.name}` : account?.name || "";
              return (
                <RowButton key={tx.id} onClick={() => onOpen(tx)} className="flex-wrap items-baseline gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-base">{title}</p>
                    <p className="break-words text-sm text-muted-foreground">
                      {t(classLabel(tx.recurrence))}
                      {method ? ` · ${method}` : ""}
                    </p>
                  </div>
                  <p className={cn("ml-auto min-w-0 max-w-full text-right text-xl font-medium tabular-nums", tone)}>
                    {sign}
                    {formatMoney(tx.amountMinor, tx.currency)}
                    <span className="sr-only">{tx.direction === "income" ? t("Income") : tx.direction === "payment" ? t("Payment") : t("Expense")}</span>
                  </p>
                </RowButton>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function RuleRows({
  rules,
  accounts,
  onOpen,
}: {
  rules: FinanceRule[];
  accounts: FinanceAccount[];
  onOpen: (rule: FinanceRule) => void;
}) {
  const t = useT();
  const ordered = [...rules].sort((a, b) => (a.nextDate || "9999").localeCompare(b.nextDate || "9999") || a.name.localeCompare(b.name));
  const groups: { date: string; rows: FinanceRule[] }[] = [];
  for (const rule of ordered) {
    const date = rule.nextDate || "";
    const last = groups[groups.length - 1];
    if (!last || last.date !== date) groups.push({ date, rows: [rule] });
    else last.rows.push(rule);
  }
  return (
    <div>
      {groups.map((group) => (
        <section key={group.date || "none"}>
          <h3 className="tx-day">{group.date || t("No date yet")}</h3>
          <div className="divide-y divide-border border-b border-border">
            {group.rows.map((rule) => {
              const account = accounts.find((row) => row.id === rule.accountId);
              const amount = ruleAmount(rule, accounts);
              const title = entryTitle({ category: rule.category, notes: rule.notes, name: rule.name }) || t(directionLabel(rule.direction));
              const tone = rule.direction === "income" ? "text-[var(--positive)]" : "text-[var(--negative)]";
              const sign = rule.direction === "income" ? "+" : "−";
              const amountLabel = amount.source === "balance" ? t("Balance due") : amount.source === "statement" ? t("Statement amount") : amount.source === "none" ? t("No amount set") : "";
              return (
                <RowButton key={rule.id} onClick={() => onOpen(rule)} className="flex-wrap items-baseline gap-x-3 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-base">{title}</p>
                    <p className="break-words text-sm text-muted-foreground">
                      {rule.cadence ? scheduleLabel(rule.cadence, rule.intervalDays, t) : t("Once")}
                      {account ? ` · ${account.name}` : ""}
                      {rule.calendarEventId ? ` · ${t("On Calendar")}` : ""}
                    </p>
                  </div>
                  <p className={cn("ml-auto min-w-0 max-w-full text-right text-xl font-medium tabular-nums", amount.amountMinor == null ? "text-sm font-normal text-muted-foreground" : tone)}>
                    {amount.amountMinor != null ? (
                      <>
                        {sign}
                        {formatMoney(amount.amountMinor, amount.currency)}
                      </>
                    ) : (
                      amountLabel
                    )}
                    {amountLabel && amount.amountMinor != null ? <span className="mt-0.5 block text-[13px] font-normal text-muted-foreground">{amountLabel}</span> : null}
                  </p>
                </RowButton>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function TransactionSheet({
  open,
  finance,
  editing,
  onClose,
  presetDirection,
}: {
  open: boolean;
  finance: FinanceState;
  editing: FinanceTransaction | null;
  onClose: () => void;
  presetDirection: string;
}) {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(finance.snapshot.defaultCurrency);
  const [direction, setDirection] = useState(presetDirection || "expense");
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [accountId, setAccountId] = useState("");
  const [fromId, setFromId] = useState("");
  const [date, setDate] = useState("");
  const [recurrence, setRecurrence] = useState("once");
  const [cadence, setCadence] = useState("");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  const key = editing?.id || `new:${presetDirection}`;
  useEffect(() => {
    if (open) finance.setError(null);
  }, [open, finance.setError]);
  if (!open && seen !== null) setSeen(null);
  if (open && seen !== key) {
    setSeen(key);
    setAmount(editing ? majorString(editing.amountMinor, editing.currency) : "");
    setCurrency(editing?.currency || finance.snapshot.defaultCurrency);
    setDirection(editing?.direction || presetDirection || "expense");
    setCategory(editing?.category || "");
    setSubcategory(editing?.subcategory || "");
    setAccountId(editing?.accountId || "");
    setFromId(editing?.fromAccountId || "");
    setDate(editing?.date || "");
    setRecurrence(editing?.recurrence || "once");
    setCadence("");
    setNotes(editing?.notes || "");
    setConfirming(false);
  }
  const picked = (id: string) => {
    if (id === CASH_WALLET) return { id: "", name: "Cash", kind: "cash" };
    const account = finance.snapshot.accounts.find((row) => row.id === id);
    return { id: account?.id || "", name: account?.name || "", kind: account?.kind || "" };
  };
  const save = async () => {
    if (!amount.trim()) return;
    const target = picked(accountId);
    const source = picked(fromId);
    const saved = await finance.saveTransaction({
      id: editing?.id,
      amount,
      currency,
      direction,
      category,
      subcategory,
      accountId: target.id,
      accountName: target.name,
      accountKind: target.kind,
      fromAccountId: direction === "payment" ? source.id : "",
      fromAccountName: direction === "payment" ? source.name : "",
      fromAccountKind: direction === "payment" ? source.kind : "",
      date,
      notes,
      recurrence,
      cadence: recurrence === "recurring" ? cadence : "",
    });
    if (saved) onClose();
  };
  return (
    <Sheet
      open={open}
      title={editing ? t("Edit transaction") : t("New transaction")}
      onClose={onClose}
      className="finance"
      footer={
        <SheetFooter
          primaryLabel={t("Save")}
          onPrimary={save}
          primaryDisabled={finance.busy || !amount.trim()}
          secondary={<Button type="button" variant="outline" onClick={onClose}>{t("Cancel")}</Button>}
          destructive={editing ? (
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                if (!confirming) {
                  setConfirming(true);
                  return;
                }
                const removed = await finance.removeTransaction(editing.id);
                if (removed) onClose();
              }}
            >
              {confirming ? t("Delete this") : t("Delete")}
            </Button>
          ) : null}
        />
      }
    >
      <div className="space-y-4">
        {finance.error ? <p role="alert" className="text-sm leading-5 text-foreground">{t(finance.error)}</p> : null}
        <Field label={t("Category")}>
          <Input value={category} onChange={(e) => { setCategory(e.target.value); setSubcategory(""); }} placeholder={t("Housing, food, salary")} list="finance-categories" />
          <datalist id="finance-categories">
            {finance.snapshot.categories.filter((row) => !row.parent).map((row) => (
              <option key={row.name} value={row.name} />
            ))}
          </datalist>
        </Field>
        <Field label={t("Subcategory")}>
          <Input value={subcategory} onChange={(e) => setSubcategory(e.target.value)} placeholder={t("Rent, groceries")} list="finance-subcategories" />
          <datalist id="finance-subcategories">
            {finance.snapshot.categories
              .filter((row) => row.parent && row.parent.toLowerCase() === category.trim().toLowerCase())
              .map((row) => (
                <option key={row.name} value={row.name} />
              ))}
          </datalist>
        </Field>
        <Field label={t("Amount")}>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-16 text-3xl tabular-nums" autoFocus />
        </Field>
        <Field label={t("Currency")}>
          <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={12} autoCapitalize="characters" />
        </Field>
        <Field label={t("Direction")}>
          <div className="chip-scroller">
            <Chip on={direction === "expense"} onClick={() => setDirection("expense")}>{t("Expense")}</Chip>
            <Chip on={direction === "income"} onClick={() => setDirection("income")}>{t("Income")}</Chip>
            <Chip on={direction === "payment"} onClick={() => setDirection("payment")}>{t("Payment")}</Chip>
          </div>
        </Field>
        {direction === "payment" ? (
          <div className="space-y-3">
            <p className="text-sm leading-5 text-muted-foreground">{t("Cards")}</p>
            <div className="chip-scroller">
              {finance.snapshot.accounts.filter((account) => account.kind === "credit_card" || account.kind === "loan" || account.kind === "other_debt").map((account) => (
                <Chip key={account.id} on={accountId === account.id} onClick={() => setAccountId(account.id)}>{account.name}</Chip>
              ))}
            </div>
            <PayWith accounts={finance.snapshot.accounts} value={fromId} onChange={setFromId} mode="fund" />
          </div>
        ) : (
          <PayWith accounts={finance.snapshot.accounts} value={accountId} onChange={setAccountId} mode={direction === "income" ? "deposit" : "pay"} />
        )}
        <Field label={t("Date")}>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("How often")}>
          <div className="chip-scroller">
            <Chip on={recurrence === "once"} onClick={() => setRecurrence("once")}>{t("Once")}</Chip>
            <Chip on={recurrence === "recurring"} onClick={() => setRecurrence("recurring")}>{t("Recurring")}</Chip>
            <Chip on={recurrence === "irregular"} onClick={() => setRecurrence("irregular")}>{t("Irregular")}</Chip>
          </div>
        </Field>
        {recurrence === "recurring" && (
          <div className="chip-scroller">
            {CADENCE.filter(Boolean).map((id) => (
              <Chip key={id} on={cadence === id} onClick={() => setCadence(id)}>{t(cadenceLabel(id))}</Chip>
            ))}
          </div>
        )}
        <Field label={t("Notes")}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}

function AccountSheet({
  open,
  investment,
  finance,
  editing,
  presetKind,
  onClose,
}: {
  open: boolean;
  investment: boolean;
  finance: FinanceState;
  editing: FinanceAccount | null;
  presetKind: string;
  onClose: () => void;
}) {
  const t = useT();
  const [name, setName] = useState("");
  const [kind, setKind] = useState(investment ? "investment" : "cash");
  const [balance, setBalance] = useState("");
  const [currency, setCurrency] = useState(finance.snapshot.defaultCurrency);
  const [institution, setInstitution] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [payment, setPayment] = useState("");
  const [cadence, setCadence] = useState("");
  const [paymentStart, setPaymentStart] = useState("");
  const [paymentEndKind, setPaymentEndKind] = useState("none");
  const [paymentEndCount, setPaymentEndCount] = useState("");
  const [paymentEndDate, setPaymentEndDate] = useState("");
  const [ticker, setTicker] = useState("");
  const [contribution, setContribution] = useState("");
  const [contributionCadence, setContributionCadence] = useState("");
  const [contributionDate, setContributionDate] = useState("");
  const [notes, setNotes] = useState("");
  const [color, setColor] = useState("");
  const [investmentType, setInvestmentType] = useState("custom");
  const [valueMode, setValueMode] = useState("stated");
  const [units, setUnits] = useState("");
  const [measureUnit, setMeasureUnit] = useState("");
  const [priceOverride, setPriceOverride] = useState(false);
  const [unitPrice, setUnitPrice] = useState("");
  const [leadDays, setLeadDays] = useState(2);
  const [creditLimit, setCreditLimit] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [statementDay, setStatementDay] = useState("");
  const [lastFour, setLastFour] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  const key = `${investment ? "i" : "a"}:${editing?.id || presetKind || "new"}`;
  useEffect(() => {
    if (open) finance.setError(null);
  }, [open, finance.setError]);
  if (!open && seen !== null) setSeen(null);
  if (open && seen !== key) {
    setSeen(key);
    setName(editing?.name || "");
    const openingKind = editing?.kind || (investment ? "investment" : presetKind || "cash");
    setKind(openingKind);
    const openingBalance = openingKind === "credit_card" ? (editing?.shownBalanceMinor ?? editing?.balanceMinor) : editing?.balanceMinor;
    setBalance(majorString(openingBalance, editing?.currency || finance.snapshot.defaultCurrency));
    setCurrency(editing?.currency || finance.snapshot.defaultCurrency);
    setInstitution(editing?.institution || "");
    setDueDate(editing?.dueDate || "");
    setPayment(majorString(editing?.paymentMinor, editing?.currency || finance.snapshot.defaultCurrency));
    setCadence(editing?.cadence || "");
    setPaymentStart(editing?.paymentStart || editing?.dueDate || "");
    setPaymentEndKind(editing?.paymentEndKind === "after_count" || editing?.paymentEndKind === "on_date" ? editing.paymentEndKind : "none");
    setPaymentEndCount(editing?.paymentEndCount ? String(editing.paymentEndCount) : "");
    setPaymentEndDate(editing?.paymentEndDate || "");
    setTicker(editing?.ticker || "");
    setContribution(majorString(editing?.contributionMinor, editing?.currency || finance.snapshot.defaultCurrency));
    setContributionCadence(editing?.contributionCadence || "");
    setContributionDate(editing?.contributionDate || "");
    setNotes(editing?.notes || "");
    setColor(shownColor(editing?.id || "", editing?.color || ""));
    setInvestmentType(editing?.investmentType || "custom");
    setValueMode(editing?.units ? "units" : "stated");
    setUnits(editing?.units || "");
    setMeasureUnit(editing?.measureUnit || "");
    setPriceOverride(Boolean(editing?.priceOverride));
    setUnitPrice(majorString(editing?.priceMinor, editing?.currency || finance.snapshot.defaultCurrency || ""));
    setLeadDays(editing?.leadDays ?? 2);
    setCreditLimit(majorString(editing?.creditLimitMinor, editing?.currency || finance.snapshot.defaultCurrency));
    setDueDay(editing?.dueDay ? String(editing.dueDay) : "");
    setStatementDay(editing?.statementDay ? String(editing.statementDay) : "");
    setLastFour(editing?.lastFour || "");
    setConfirming(false);
  }
  const save = async () => {
    if (!name.trim()) return;
    const saved = await finance.saveAccount({
      id: editing?.id,
      name,
      kind: investment ? "investment" : kind,
      balance: valueMode === "units" ? "" : balance,
      currency,
      institution,
      dueDate: investment ? "" : dueDate || ((kind === "loan" || kind === "other_debt") ? paymentStart : ""),
      payment: investment ? "" : payment,
      cadence: investment ? "" : cadence,
      paymentStart: kind === "loan" || kind === "other_debt" ? paymentStart : "",
      paymentEndKind: kind === "loan" || kind === "other_debt" ? paymentEndKind : "none",
      paymentEndCount: (kind === "loan" || kind === "other_debt") && paymentEndKind === "after_count" ? Number(paymentEndCount) || 0 : 0,
      paymentEndDate: (kind === "loan" || kind === "other_debt") && paymentEndKind === "on_date" ? paymentEndDate : "",
      ticker,
      contribution: investment ? contribution : "",
      contributionCadence: investment ? contributionCadence : "",
      contributionDate: investment ? contributionDate : "",
      notes,
      color,
      investmentType: investment ? investmentType : "",
      units: valueMode === "units" ? units : "",
      unit: valueMode === "units" ? measureUnit : "",
      unitPrice: valueMode === "units" ? unitPrice : "",
      priceOverride: valueMode === "units" ? priceOverride : false,
      touchOverride: valueMode === "units",
      valueMode,
      leadDays,
      changeKind: true,
      creditLimit: kind === "credit_card" ? creditLimit : "",
      dueDay: kind === "credit_card" && dueDay.trim() ? Number(dueDay) : null,
      statementDay: kind === "credit_card" && statementDay.trim() ? Number(statementDay) : null,
      lastFour: kind === "credit_card" ? lastFour : "",
      editLimit: kind === "credit_card",
      editDueDay: kind === "credit_card",
      editStatementDay: kind === "credit_card",
      editLastFour: kind === "credit_card",
    });
    if (saved) onClose();
  };
  const cardOrLoan = isDebt(kind);
  return (
    <Sheet
      open={open}
      title={investment ? (editing ? t("Edit investment") : t("New investment")) : kind === "credit_card" ? (editing ? t("Edit card") : t("New card")) : kind === "loan" || kind === "other_debt" ? (editing ? t("Edit debt") : t("Add debt")) : editing ? t("Edit account") : t("New account")}
      onClose={onClose}
      className="finance"
      footer={
        <SheetFooter
          primaryLabel={t("Save")}
          onPrimary={save}
          primaryDisabled={finance.busy || !name.trim()}
          secondary={<Button type="button" variant="outline" onClick={onClose}>{t("Cancel")}</Button>}
          destructive={editing ? (
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                if (!confirming) {
                  setConfirming(true);
                  return;
                }
                const removed = await finance.removeAccount(editing.id);
                if (removed) onClose();
              }}
            >
              {confirming ? t("Delete this") : t("Delete")}
            </Button>
          ) : null}
        />
      }
    >
      <div className="space-y-4">
        {finance.error ? <p role="alert" className="text-sm leading-5 text-foreground">{t(finance.error)}</p> : null}
        {confirming && <p className="text-sm leading-5 text-muted-foreground">{t("Transactions stay in Activity.")}</p>}
        <Field label={t("Nickname")}>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Cash, Visa travel, car loan")} className="text-lg" autoFocus />
        </Field>
        {!investment && (
          <Field label={t("Kind")}>
            <div className="chip-scroller">
              {KINDS.map((id) => (
                <Chip key={id} on={kind === id} onClick={() => setKind(id)}>{t(kindLabel(id))}</Chip>
              ))}
            </div>
          </Field>
        )}
        <Field label={investment ? t("Worth") : kind === "credit_card" ? t("Balance owed") : t("Balance")}>
          <Input inputMode="decimal" value={balance} onChange={(e) => setBalance(e.target.value)} className="h-16 text-3xl tabular-nums" />
        </Field>
        {kind === "credit_card" ? (
          <div className="chip-scroller">
            <Chip on={!balance.trim().startsWith("-")} onClick={() => setBalance((value) => value.replace(/^-/, ""))}>{t("Balance owed")}</Chip>
            <Chip
              on={balance.trim().startsWith("-")}
              onClick={() =>
                setBalance((value) => {
                  const trimmed = value.trim().replace(/^-/, "");
                  return trimmed ? `-${trimmed}` : "-";
                })
              }
            >
              {t("Credit")}
            </Chip>
          </div>
        ) : null}
        <Field label={t("Currency")}>
          <Input value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} maxLength={12} autoCapitalize="characters" />
        </Field>
        <Field label={t("Institution")}>
          <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
        </Field>
        {investment && (
          <>
            <Field label={t("Ticker")}>
              <Input value={ticker} onChange={(e) => setTicker(e.target.value)} />
            </Field>
            <Field label={t("Contribution")}>
              <Input inputMode="decimal" value={contribution} onChange={(e) => setContribution(e.target.value)} />
            </Field>
            <CadenceChips value={contributionCadence} onChange={setContributionCadence} />
            <Field label={t("Next contribution")}>
              <Input type="date" value={contributionDate} onChange={(e) => setContributionDate(e.target.value)} />
            </Field>
          </>
        )}
        {kind === "credit_card" && (
          <>
            <Field label={t("Credit limit")}>
              <Input inputMode="decimal" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} />
            </Field>
            <Field label={t("Due day")}>
              <Input inputMode="numeric" value={dueDay} onChange={(e) => setDueDay(e.target.value)} />
            </Field>
            <Field label={t("Statement day")}>
              <Input inputMode="numeric" value={statementDay} onChange={(e) => setStatementDay(e.target.value)} />
            </Field>
            <Field label={t("Last four")}>
              <Input inputMode="numeric" maxLength={4} value={lastFour} onChange={(e) => setLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))} />
            </Field>
          </>
        )}
        {cardOrLoan && (
          <>
            <Field label={t("Payment amount")}>
              <Input inputMode="decimal" value={payment} onChange={(e) => setPayment(e.target.value)} />
            </Field>
            <CadenceChips value={cadence} onChange={setCadence} />
            <Field label={t("Due date")}>
              <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </Field>
            {kind === "loan" || kind === "other_debt" ? (
              <div data-debt-schedule="">
                <Field label={t("Start date")}>
                  <Input type="date" value={paymentStart} onChange={(event) => setPaymentStart(event.target.value)} />
                </Field>
                <Field label={t("How it ends")}>
                  <div className="chip-scroller">
                    <Chip on={paymentEndKind === "none"} onClick={() => setPaymentEndKind("none")}>{t("Open-ended")}</Chip>
                    <Chip on={paymentEndKind === "on_date"} onClick={() => setPaymentEndKind("on_date")}>{t("End date")}</Chip>
                    <Chip on={paymentEndKind === "after_count"} onClick={() => setPaymentEndKind("after_count")}>{t("Number of payments")}</Chip>
                  </div>
                </Field>
                {paymentEndKind === "on_date" ? (
                  <Field label={t("End date")}>
                    <Input type="date" value={paymentEndDate} onChange={(event) => setPaymentEndDate(event.target.value)} />
                  </Field>
                ) : null}
                {paymentEndKind === "after_count" ? (
                  <Field label={t("Number of payments")}>
                    <Input inputMode="numeric" value={paymentEndCount} onChange={(event) => setPaymentEndCount(event.target.value.replace(/\D/g, ""))} />
                  </Field>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        {investment && (
          <>
            <Field label={t("Type")}>
              <div className="chip-scroller">
                {["stock", "fund", "crypto", "metal", "property", "collectible", "stake", "custom"].map((id) => (
                  <Chip key={id} on={investmentType === id} onClick={() => setInvestmentType(id)}>{t(typeLabel(id))}</Chip>
                ))}
              </div>
            </Field>
            <Field label={t("Value")}>
              <div className="fin-filter-list">
                <Chip on={valueMode === "stated"} onClick={() => setValueMode("stated")}>{t("Stated worth")}</Chip>
                <Chip on={valueMode === "units"} onClick={() => setValueMode("units")}>{t("Units and price")}</Chip>
              </div>
            </Field>
            {valueMode === "units" && (
              <>
                <Field label={t("Quantity")}>
                  <Input inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} />
                </Field>
                <Field label={t("Unit")}>
                  <div className="chip-scroller">
                    {[
                      ["troy_oz", "Troy ounce"],
                      ["gram", "Gram"],
                      ["kilogram", "Kilogram"],
                      ["share", "One share"],
                      ["coin", "Coin"],
                    ].map(([id, label]) => (
                      <Chip key={id} on={measureUnit === id} onClick={() => setMeasureUnit(id)}>{t(label)}</Chip>
                    ))}
                  </div>
                </Field>
                <Field label={t("Price each")}>
                  <Input inputMode="decimal" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} />
                </Field>
                <label className="mt-2 flex min-h-12 items-center gap-3 text-sm leading-5">
                  <input type="checkbox" className="size-5 shrink-0" checked={priceOverride} onChange={(event) => setPriceOverride(event.target.checked)} />
                  <span>{t("Use this instead of the live price")}</span>
                </label>
              </>
            )}
          </>
        )}
        <ColorEditor name={name || t("Color")} color={color} onChange={setColor} />
        <Field label={t("Remind me")}>
          <div className="chip-scroller">
            {LEADS.map((days) => (
              <Chip key={days} on={leadDays === days} onClick={() => setLeadDays(days)}>{t(leadLabel(days))}</Chip>
            ))}
          </div>
        </Field>
        <Field label={t("Notes")}>
          <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}


function CadenceChips({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  return (
    <Field label={t("How often")}>
      <div className="chip-scroller">
        {CADENCE.map((id) => (
          <Chip key={id || "none"} on={value === id} onClick={() => onChange(id)}>
            {id ? t(cadenceLabel(id)) : t("Once")}
          </Chip>
        ))}
      </div>
    </Field>
  );
}

function Chip({ on, onClick, wide, children }: { on: boolean; onClick: () => void; wide?: boolean; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn("fin-chip", wide ? "w-full" : "shrink-0")}
    >
      {children}
    </button>
  );
}

function cadenceLabel(cadence: string): string {
  if (cadence === "every_n_days") return "Every N days";
  if (cadence === "every_n_weeks") return "Every N weeks";
  if (cadence === "every_n_months") return "Every N months";
  if (cadence === "every_n_years") return "Every N years";
  if (cadence === "daily") return "Daily";
  if (cadence === "weekly") return "Weekly";
  if (cadence === "monthly") return "Monthly";
  if (cadence === "yearly") return "Yearly";
  return "Once";
}

function scheduleLabel(cadence: string, interval: number | undefined, t: (text: string) => string): string {
  const n = interval && interval > 0 ? String(interval) : "1";
  if (cadence === "every_n_days") return `${t("Every")} ${n} ${t("Days")}`;
  if (cadence === "every_n_weeks") return `${t("Every")} ${n} ${t("Weeks")}`;
  if (cadence === "every_n_months") return `${t("Every")} ${n} ${t("Months")}`;
  if (cadence === "every_n_years") return `${t("Every")} ${n} ${t("Years")}`;
  return t(cadenceLabel(cadence));
}

function directionLabel(direction: string): string {
  if (direction === "income") return "Income";
  if (direction === "payment") return "Payment";
  return "Expense";
}

function classLabel(recurrence: string): string {
  if (recurrence === "recurring") return "Recurring";
  if (recurrence === "irregular") return "Irregular";
  return "Once";
}

function groupLabel(group: string): string {
  if (group === "debt") return "You owe";
  if (group === "investment") return "Investments";
  if (group === "money") return "Money";
  return "All";
}

function FilterGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="fin-kicker mb-2">{label}</p>
      <div className="fin-filter-list">{children}</div>
    </div>
  );
}

function periodLabel(period: PeriodId): string {
  if (period === "last") return "Last month";
  if (period === "six") return "Last 6 months";
  if (period === "year") return "This year";
  if (period === "all") return "All time";
  return "This month";
}

function leadLabel(days: number): string {
  if (days === 0) return "On the day";
  if (days === 1) return "1 day before";
  if (days === 2) return "2 days before";
  if (days === 3) return "3 days before";
  return "A week before";
}

function AccountsBoard({
  accounts,
  focus,
  transactions,
  rules,
  onPaid,
  onOpen,
  onAddAccount,
  onAddCash,
  onAddDebt,
  onAddLoan,
  onPay,
  display = "",
  fx,
  quotes = [],
  onColor,
  entityColors = [],
}: {
  accounts: FinanceAccount[];
  focus: WorthFocus | "all";
  transactions: FinanceTransaction[];
  rules: FinanceState["snapshot"]["rules"];
  onPaid: (id: string) => void;
  display?: string;
  fx?: FinanceState["snapshot"]["fx"];
  quotes?: NonNullable<FinanceState["snapshot"]["prices"]>["quotes"];
  onOpen: (account: FinanceAccount) => void;
  onAddAccount: () => void;
  onAddCash: () => void;
  onAddDebt: () => void;
  onAddLoan: () => void;
  onPay: (account: FinanceAccount) => void;
  onColor?: (account: FinanceAccount) => void;
  entityColors?: { kind: string; id: string; color: string }[];
}) {
  const t = useT();
  const bank = accounts.filter((account) => account.kind === "bank");
  const cash = accounts.filter((account) => account.kind === "cash");
  const cards = accounts.filter((account) => account.kind === "credit_card");
  const loans = accounts.filter((account) => account.kind === "loan" || account.kind === "other_debt");
  const show = (section: "accounts" | "cash" | "debt") => {
    if (focus === "all" || focus === "owned") return section !== "debt" || focus === "all";
    if (focus === "cash") return section === "cash";
    if (focus === "invested") return false;
    return section === "debt";
  };
  const block = (title: string, rows: FinanceAccount[], emptyTitle: string, emptyBody: string, action: string, onAdd: () => void, pay = false) => (
    <section key={title}>
      <h2 className="fin-kicker mb-2">{title}</h2>
      <AccountList rows={rows} transactions={transactions} rules={rules} onPaid={onPaid} emptyTitle={emptyTitle} emptyBody={emptyBody} action={action} onAdd={onAdd} centerEmpty onOpen={onOpen} onPay={pay ? onPay : undefined} display={display} fx={fx} quotes={quotes} onColor={onColor} entityColors={entityColors} />
    </section>
  );
  return (
    <div className="fin-stack w-full min-w-0 space-y-6">
      {show("accounts")
        ? block(t("Accounts"), bank, t("No accounts yet"), t("Banks, cash, cards, and loans. Investments are in Holdings."), t("Add account"), onAddAccount)
        : null}
      {show("cash")
        ? block(t("Cash & savings"), cash, t("No accounts yet"), t("Banks, cash, cards, and loans. Investments are in Holdings."), t("Add cash"), onAddCash)
        : null}
      {show("debt")
        ? block(t("Credit cards"), cards, t("No credit card is saved."), t("A card you pay with. Charges increase what you owe."), t("Add a card"), onAddDebt, true)
        : null}
      {show("debt")
        ? block(t("Loans and other debts"), loans, t("No debts saved"), t("A loan. Payments reduce what you owe."), t("Add loan or debt"), onAddLoan)
        : null}
    </div>
  );
}

function CategorySheet({ open, finance, onClose }: { open: boolean; finance: FinanceState; onClose: () => void }) {
  const t = useT();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [kind, setKind] = useState("expense");
  const [mergeInto, setMergeInto] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState("");
  useEffect(() => {
    if (open) finance.setError(null);
  }, [open, finance.setError]);
  const rows = [...finance.snapshot.categories].sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name));
  const kinds = ["income", "expense", "savings", "investment", "debt"] as const;
  return (
    <Sheet open={open} title={t("Edit categories")} onClose={onClose} className="finance">
      <div className="space-y-3">
        {finance.error ? <p role="alert" className="text-sm leading-5 text-foreground">{t(finance.error)}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Input aria-label={t("Name")} value={name} onChange={(event) => setName(event.target.value)} placeholder={t("Name")} />
          <select aria-label={t("Kind")} className="h-11 border border-[var(--fin-line)] bg-transparent px-2 text-[15px]" value={kind} onChange={(event) => setKind(event.target.value)}>
            {kinds.map((item) => (
              <option key={item} value={item}>{t(categoryKindLabel(item))}</option>
            ))}
          </select>
          <Input aria-label={t("Parent")} value={parent} onChange={(event) => setParent(event.target.value)} placeholder={t("Parent")} list="finance-parents" />
          <datalist id="finance-parents">
            {rows.filter((row) => !row.parent).map((row) => (
              <option key={row.name} value={row.name} />
            ))}
          </datalist>
          <Button type="button" onClick={async () => { if (!name.trim()) return; if (await finance.editCategory({ action: "create", name: name.trim(), kind, parent: parent.trim(), order: rows.length })) setName(""); }}>{parent.trim() ? t("Add subcategory") : t("Add")}</Button>
        </div>
        <Button type="button" variant="ghost" onClick={async () => {
          for (const suggestion of ["Salary", "Freelance", "Housing", "Food", "Transport", "Subscriptions", "Health", "Savings", "Investing"]) {
            const itemKind = suggestion === "Salary" || suggestion === "Freelance" ? "income" : suggestion === "Savings" ? "savings" : suggestion === "Investing" ? "investment" : "expense";
            if (!(await finance.editCategory({ action: "create", name: suggestion, kind: itemKind }))) break;
          }
        }}>{t("Add suggested categories")}</Button>
        {rows.length === 0 && <p className="fin-muted text-[13px] leading-4">{t("A category is saved the first time you use it.")}</p>}
        {rows.map((category, index) => (
          <div key={category.name} className="border border-[var(--fin-line)] p-2">
            <div className="flex gap-2">
              <span className="fin-swatch mt-2 shrink-0" style={{ background: resolveColor(finance.snapshot.entityColors, category.kind === "income" ? "income" : "category", category.name, category.color) }} />
              <Input value={drafts[category.name] ?? category.name} onChange={(event) => setDrafts((current) => ({ ...current, [category.name]: event.target.value }))} />
              <Button type="button" onClick={() => { void finance.editCategory({ action: "rename", name: category.name, to: drafts[category.name] ?? category.name }); }}>{t("Rename")}</Button>
            </div>
            <ColorEditor name={category.name} color={resolveColor(finance.snapshot.entityColors, category.kind === "income" ? "income" : "category", category.name, category.color)} onChange={(swatch) => finance.paintColor(category.kind === "income" ? "income" : "category", category.name, swatch)} />
            <div className="mt-2 flex flex-wrap gap-1">
              {kinds.map((item) => (
                <button key={item} type="button" className="fin-chip" aria-pressed={(category.kind || "expense") === item} onClick={() => { void finance.editCategory({ action: "kind", name: category.name, kind: item }); }}>{t(categoryKindLabel(item))}</button>
              ))}
              <button type="button" className="fin-chip" onClick={() => { void finance.editCategory({ action: "order", name: category.name, order: Math.max(0, index - 1) }); }}>{t("Up")}</button>
              <button type="button" className="fin-chip" onClick={() => { void finance.editCategory({ action: "order", name: category.name, order: index + 1 }); }}>{t("Down")}</button>
              <button
                type="button"
                className="fin-chip"
                onClick={async () => {
                  if (confirmDelete !== category.name) {
                    setConfirmDelete(category.name);
                    return;
                  }
                  setConfirmDelete("");
                  await finance.editCategory({ action: "delete", name: category.name });
                }}
              >
                {confirmDelete === category.name ? t("Delete this") : t("Delete")}
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              <select aria-label={t("Merge")} className="h-11 min-w-0 flex-1 border border-[var(--fin-line)] bg-transparent px-2 text-[15px]" value={mergeInto[category.name] || ""} onChange={(event) => setMergeInto((current) => ({ ...current, [category.name]: event.target.value }))}>
                <option value="">{t("Merge")}</option>
                {rows.filter((row) => row.name !== category.name).map((row) => (
                  <option key={row.name} value={row.name}>{row.name}</option>
                ))}
              </select>
              <Button type="button" onClick={() => { if (mergeInto[category.name]) void finance.editCategory({ action: "merge", name: category.name, to: mergeInto[category.name] }); }}>{t("Merge")}</Button>
            </div>
          </div>
        ))}
      </div>
    </Sheet>
  );
}

function categoryKindLabel(kind: string): string {
  if (kind === "income") return "Income";
  if (kind === "savings") return "Savings";
  if (kind === "investment") return "Investing";
  if (kind === "debt") return "Debt payments";
  return "Expenses";
}

function PayCardSheet({
  open,
  finance,
  card,
  onClose,
}: {
  open: boolean;
  finance: FinanceState;
  card: FinanceAccount | null;
  onClose: () => void;
}) {
  const t = useT();
  const [amount, setAmount] = useState("");
  const [fromId, setFromId] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  const [seen, setSeen] = useState<string | null>(null);
  const key = card?.id || "none";
  useEffect(() => {
    if (open) finance.setError(null);
  }, [open, finance.setError]);
  if (!open && seen !== null) setSeen(null);
  if (open && card && seen !== key) {
    setSeen(key);
    setAmount(card.shownBalanceMinor != null && card.shownBalanceMinor > 0 ? majorString(card.shownBalanceMinor, card.currency) : "");
    setFromId("");
    setDate(todayIso());
    setError("");
  }
  const save = async () => {
    if (!card || !amount.trim() || amount.trim() === "-") return;
    if (!fromId) {
      setError(t("Which account pays this card?"));
      return;
    }
    const source = fromId === CASH_WALLET
      ? { id: "", name: "Cash", kind: "cash" }
      : finance.snapshot.accounts.find((row) => row.id === fromId);
    const saved = await finance.saveTransaction({
      amount,
      currency: card.currency,
      direction: "payment",
      category: cardPaymentLabel(card.name),
      accountId: card.id,
      accountName: card.name,
      accountKind: "credit_card",
      fromAccountId: source?.id || "",
      fromAccountName: source?.name || "",
      fromAccountKind: source?.kind || "cash",
      date: date || todayIso(),
      notes: "",
      recurrence: "once",
    });
    if (saved) onClose();
  };
  const posture = cardPosture(card?.shownBalanceMinor ?? null);
  const display = card ? cardDisplayMinor(card.shownBalanceMinor) : null;
  const owed = display != null && card ? formatMoney(display, card.currency) : t("Not set");
  return (
    <Sheet
      open={open && Boolean(card)}
      title={card ? card.name : t("Pay card")}
      onClose={onClose}
      className="finance"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" className="min-h-12" onClick={onClose}>{t("Back")}</Button>
          <div className="flex-1" />
          <Button className="min-h-12" disabled={finance.busy || !amount.trim() || !fromId} onClick={save}>{t("Pay card")}</Button>
        </div>
      }
    >
      <div className="space-y-4">
        {finance.error ? <p role="alert" className="text-sm leading-5">{t(finance.error)}</p> : null}
        {posture === "credit" ? <p className="text-sm leading-5">{t("This card is already in credit. Enter an amount only if you still want to pay more.")}</p> : null}
        {posture === "paid" ? <p className="text-sm leading-5">{t("This card is already paid. Enter an amount only if you want to pay more.")}</p> : null}
        <div className="title-line">
          <p className="fin-num text-3xl">{posture === "credit" ? `${owed} ${t("Credit")}` : owed}</p>
          <InfoTip label={t("Pay card")} text={t("A card payment is not a new expense. Cash and the balance owed both fall. Paying more than you owe leaves a credit. Net worth stays the same.")} />
        </div>
        {card && posture === "owed" && cardDueDate(card, todayIso()) ? (
          <p className="fin-muted text-sm">{t("Next payment")} · {cardDueDate(card, todayIso())}</p>
        ) : null}
        <div className="chip-scroller">
          <Chip
            on={false}
            onClick={() => {
              if (!card || card.shownBalanceMinor == null || card.shownBalanceMinor <= 0) return;
              setAmount(majorString(card.shownBalanceMinor, card.currency));
            }}
          >
            {t("Pay in full")}
          </Chip>
          <Chip on={false} onClick={() => setAmount("")}>{t("Custom amount")}</Chip>
        </div>
        <Field label={t("Amount")}>
          <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} className="h-16 text-3xl tabular-nums" />
        </Field>
        {card ? <PayWith accounts={finance.snapshot.accounts.filter((row) => row.id !== card.id)} value={fromId} onChange={setFromId} mode="fund" /> : null}
        <Field label={t("Date")}>
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        {error ? <p className="text-sm leading-5">{error}</p> : null}
      </div>
    </Sheet>
  );
}

function cardPaymentLabel(name: string): string {
  return /payment$/i.test(name.trim()) ? name.trim() : `${name.trim()} payment`;
}

function downloadBase64(name: string, data: string) {
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
