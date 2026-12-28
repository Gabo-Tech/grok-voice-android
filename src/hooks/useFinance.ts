import { useCallback, useEffect, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  api,
  errorText,
  type FinanceAccount,
  type FinanceAccountDraft,
  type FinanceRule,
  type FinanceRuleDraft,
  type FinanceSnapshot,
  type FinanceTransaction,
  type FinancePdfRequest,
  type FinanceTransactionDraft,
} from "@/lib/api";
import { paintColors } from "@/lib/entityColor";
import { financeSample } from "@/lib/financeSample";
import { fill, useT } from "@/lib/i18n";
import { occurrenceDates } from "@/lib/financeMath";
import { emptyFinance, minorExponent, withShown } from "@/lib/money";

function phoneLocale(): string {
  return typeof navigator === "undefined" ? "" : navigator.language;
}

function previewSample(): string | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  if (!params.has("sample")) return null;
  return (params.get("currency") || "CHF").toUpperCase();
}

let previewId = 1;

export function useFinance() {
  const inApp = isTauri();
  const t = useT();
  const [snapshot, setSnapshot] = useState<FinanceSnapshot>(() => (previewSample() ? withShown(financeSample(previewSample() || "CHF")) : emptyFinance(phoneLocale())));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => {
    if (!inApp) return;
    api
      .financeSnapshot(phoneLocale())
      .then((next) => {
        setSnapshot(next);
        setError(null);
      })
      .catch((err) => setError(errorText(err)));
  }, [inApp]);

  useEffect(() => {
    load();
    if (!inApp) return;
    setRefreshing(true);
    void api.refreshFinanceRates(false).then((next) => setSnapshot(next)).catch(() => {}).finally(() => setRefreshing(false));
    let unlisten: (() => void) | undefined;
    void listen("voice://finance", () => load()).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }, [inApp, load]);

  const run = useCallback(
    async (work: () => Promise<FinanceSnapshot>): Promise<boolean> => {
      setBusy(true);
      try {
        setSnapshot(await work());
        setError(null);
        return true;
      } catch (err) {
        setError(errorText(err));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const saveAccount = useCallback(
    async (draft: FinanceAccountDraft): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => withShown(previewAccount(current, draft)));
        return true;
      }
      return run(() => api.saveFinanceAccount(draft));
    },
    [inApp, run],
  );

  const saveTransaction = useCallback(
    async (draft: FinanceTransactionDraft): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => withShown(previewTransaction(current, draft)));
        return true;
      }
      return run(() => api.saveFinanceTransaction(draft));
    },
    [inApp, run],
  );

  const saveRule = useCallback(
    async (draft: FinanceRuleDraft): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => withShown(previewRule(current, draft)));
        return true;
      }
      return run(() => api.saveFinanceRule(draft));
    },
    [inApp, run],
  );

  const saveBudget = useCallback(
    async (draft: Record<string, unknown>): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => previewBudget(current, draft));
        return true;
      }
      return run(() => api.saveFinanceBudget(draft));
    },
    [inApp, run],
  );

  const removeAccount = useCallback(
    async (id: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) =>
          withShown({
            ...current,
            accounts: current.accounts.filter((account) => account.id !== id),
            rules: current.rules.filter((rule) => !(rule.fromAccount && rule.accountId === id)),
          }),
        );
        return true;
      }
      return run(() => api.deleteFinanceAccount(id));
    },
    [inApp, run],
  );

  const removeTransaction = useCallback(
    async (id: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => withShown({ ...current, transactions: current.transactions.filter((tx) => tx.id !== id) }));
        return true;
      }
      return run(() => api.deleteFinanceTransaction(id));
    },
    [inApp, run],
  );

  const removeRule = useCallback(
    async (id: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => withShown({ ...current, rules: current.rules.filter((rule) => rule.id !== id) }));
        return true;
      }
      return run(() => api.deleteFinanceRule(id));
    },
    [inApp, run],
  );

  const setDefaultCurrency = useCallback(
    (currency: string) => {
      if (!inApp) {
        setSnapshot((current) => ({ ...current, defaultCurrency: currency.toUpperCase() }));
        return;
      }
      void run(() => api.setFinanceDefaultCurrency(currency));
    },
    [inApp, run],
  );

  const paintColor = useCallback(
    (kind: string, id: string, color: string) => {
      setSnapshot((current) => applyPaint(current, kind, id, color));
      if (!inApp) return;
      void run(() => api.setFinanceColor(kind, id, color));
    },
    [inApp, run],
  );

  const editCategory = useCallback(
    async (draft: { action: string; name: string; to?: string; color?: string; kind?: string; icon?: string; order?: number; parent?: string }): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => applyCategoryEdit(current, draft));
        return true;
      }
      return run(() => api.editFinanceCategory(draft));
    },
    [inApp, run],
  );

  const renameCategory = useCallback(
    async (from: string, to: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => ({
          ...current,
          categories: current.categories.map((category) => (category.name === from ? { ...category, name: to } : category)),
          transactions: current.transactions.map((tx) => (tx.category === from ? { ...tx, category: to } : tx)),
        }));
        return true;
      }
      return run(() => api.renameFinanceCategory(from, to));
    },
    [inApp, run],
  );

  const markPaid = useCallback(
    async (id: string, date?: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => {
          const rule = current.rules.find((row) => row.id === id);
          if (!rule) return current;
          const paidDate = date || rule.nextDate || today();
          const following = occurrenceDates(rule, paidDate).find((day) => day > paidDate) || "";
          const stamp = Date.now();
          const transactions = rule.amountMinor && rule.amountMinor > 0
            ? [{
                id: nextId("ft"),
                amountMinor: rule.amountMinor,
                currency: rule.currency || current.defaultCurrency,
                direction: rule.direction,
                category: rule.category || rule.name,
                accountId: rule.accountId || "",
                fromAccountId: "",
                date: paidDate,
                notes: "",
                recurrence: "once",
                ruleId: rule.id,
                createdMs: stamp,
                updatedMs: stamp,
              } satisfies FinanceTransaction, ...current.transactions]
            : current.transactions;
          const rules = current.rules.map((row) => (row.id === id ? { ...row, nextDate: following } : row));
          return withShown({ ...current, transactions, rules });
        });
        return true;
      }
      return run(() => api.markFinancePaid(id, date));
    },
    [inApp, run],
  );

  const confirmUnpaid = useCallback(
    async (id: string, date: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => ({
          ...current,
          rules: current.rules.map((rule) => {
            if (rule.id !== id) return rule;
            const dates = new Set(rule.confirmedUnpaidDates || []);
            dates.add(date);
            return { ...rule, confirmedUnpaidDates: [...dates] };
          }),
        }));
        return true;
      }
      return run(() => api.confirmFinanceUnpaid(id, date));
    },
    [inApp, run],
  );

  const scheduleAction = useCallback(
    async (id: string, action: string, date?: string): Promise<boolean> => {
      if (!inApp) {
        setSnapshot((current) => ({
          ...current,
          rules: current.rules.map((rule) => {
            if (rule.id !== id) return rule;
            if (action === "pause") return { ...rule, status: "paused" };
            if (action === "stop") return { ...rule, status: "stopped" };
            if (action === "resume") return { ...rule, status: "active" };
            if (action === "skip") {
              const skipped = new Set(rule.skippedDates || []);
              if (date) skipped.add(date);
              return { ...rule, skippedDates: [...skipped] };
            }
            return rule;
          }),
        }));
        return true;
      }
      return run(() => api.financeScheduleAction(id, action, date));
    },
    [inApp, run],
  );

  const refreshHolding = useCallback(
    async (id: string) => {
      if (!inApp) {
        const reason = t("Could not refresh the price.");
        setError(reason);
        return reason;
      }
      setBusy(true);
      setRefreshing(true);
      try {
        const next = await api.refreshHoldingPrice(id);
        setSnapshot(next);
        setError(null);
        const account = next.accounts.find((row) => row.id === id);
        if (account && account.marketPrice == null) {
          const reason = (next.prices?.lastError || "").trim() || t("Could not refresh the price.");
          setError(reason);
          return reason;
        }
        return "";
      } catch (err) {
        const reason = errorText(err);
        setError(reason);
        return reason;
      } finally {
        setBusy(false);
        setRefreshing(false);
      }
    },
    [inApp, t],
  );

  const setHoldingProvider = useCallback(
    (id: string, coingeckoId: string, paprikaId: string) => {
      if (!inApp) return;
      void run(() => api.setHoldingProvider(id, coingeckoId, paprikaId));
    },
    [inApp, run],
  );

  const refreshRates = useCallback((force = false) => {
    if (!inApp) return;
    setBusy(true);
    setRefreshing(true);
    void api
      .refreshFinanceRates(force)
      .then((next) => {
        setSnapshot(next);
        setError(null);
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => {
        setBusy(false);
        setRefreshing(false);
      });
  }, [inApp]);

  const refreshPrices = useCallback(async () => {
    if (!inApp) return t("Refresh prices");
    setBusy(true);
    setRefreshing(true);
    try {
      const next = await api.refreshFinanceRates(true);
      setSnapshot(next);
      setError(null);
      const updated = next.prices?.lastUpdated ?? 0;
      const failed = next.prices?.lastFailed ?? 0;
      const reason = (next.prices?.lastError || "").trim();
      if (failed > 0) return fill("Updated {count}. {reason}", { count: String(updated), reason: reason || t("Could not refresh the price.") });
      if (!updated && reason) return reason;
      return fill("Updated {count} prices.", { count: String(updated) });
    } catch (err) {
      const reason = errorText(err);
      setError(reason);
      return reason;
    } finally {
      setBusy(false);
      setRefreshing(false);
    }
  }, [inApp, t]);

  const setManualRate = useCallback(
    (base: string, quote: string, rate: string, overrideLive = false) => {
      const b = base.trim().toUpperCase();
      const q = quote.trim().toUpperCase();
      if (!inApp) {
        const value = Number(rate.trim().replace(",", "."));
        setSnapshot((current) => {
          const manual = (current.fx?.manual || []).filter((row) => !(row.base.toUpperCase() === b && row.quote.toUpperCase() === q));
          if (rate.trim() && Number.isFinite(value) && value > 0) manual.push({ base: b, quote: q, rate: value, asOf: current.fx?.asOf || "", overrideLive });
          return {
            ...current,
            fx: {
              asOf: current.fx?.asOf || "",
              fetchedMs: current.fx?.fetchedMs || 0,
              stale: Boolean(current.fx?.stale),
              perEur: current.fx?.perEur || [],
              manual,
            },
          };
        });
        return;
      }
      void run(() => api.setFinanceManualRate(b, q, rate, overrideLive));
    },
    [inApp, run],
  );

  const exportPdf = useCallback((filter: FinancePdfRequest) => api.exportFinancePdf(filter), []);

  const setPriceProvider = useCallback(
    (id: string, enabled: boolean) => {
      if (!inApp) {
        setSnapshot((current) => {
          const disabled = (current.prices?.disabled || []).filter((row) => row.toLowerCase() !== id.toLowerCase());
          if (!enabled) disabled.push(id);
          return { ...current, prices: { quotes: current.prices?.quotes || [], manual: current.prices?.manual || [], disabled } };
        });
        return;
      }
      void run(() => api.setFinancePriceProvider(id, enabled));
    },
    [inApp, run],
  );

  return {
    snapshot,
    error,
    busy,
    refreshing,
    inApp,
    load,
    saveAccount,
    saveTransaction,
    saveRule,
    saveBudget,
    removeAccount,
    removeTransaction,
    removeRule,
    setDefaultCurrency,
    renameCategory,
    editCategory,
    paintColor,
    markPaid,
    confirmUnpaid,
    scheduleAction,
    refreshRates,
    refreshPrices,
    refreshHolding,
    setHoldingProvider,
    setManualRate,
    setPriceProvider,
    exportPdf,
    setError,
  };
}

export type FinanceState = ReturnType<typeof useFinance>;

function applyPaint(current: FinanceSnapshot, kind: string, id: string, color: string): FinanceSnapshot {
  const entityColors = paintColors(current.entityColors, kind, id, color);
  const fold = (value: string) => value.trim().toLowerCase();
  let accounts = current.accounts;
  let categories = current.categories;
  let flowColors = current.flowColors || [];
  if (kind === "account") {
    accounts = accounts.map((account) => (account.id === id || fold(account.name) === fold(id) || fold(account.ticker || "") === fold(id) ? { ...account, color } : account));
  }
  if (kind === "category" || kind === "income") {
    categories = categories.map((category) => (fold(category.name) === fold(id) ? { ...category, color: color || category.color, kind: kind === "income" ? "income" : category.kind } : category));
  }
  if (kind === "node") {
    flowColors = color
      ? [...flowColors.filter((row) => fold(row.id) !== fold(id)), { id, color }]
      : flowColors.filter((row) => fold(row.id) !== fold(id));
  }
  return { ...current, accounts, categories, flowColors, entityColors };
}

function applyCategoryEdit(
  current: FinanceSnapshot,
  draft: { action: string; name: string; to?: string; color?: string; kind?: string; icon?: string; order?: number; parent?: string },
): FinanceSnapshot {
  const fold = (value: string) => value.trim().toLowerCase();
  let categories = current.categories.map((row) => ({ ...row }));
  let transactions = current.transactions.map((row) => ({ ...row }));
  let rules = current.rules.map((row) => ({ ...row }));
  const retag = (from: string, to: string) => {
    transactions = transactions.map((row) => (fold(row.category) === fold(from) ? { ...row, category: to } : row));
    rules = rules.map((row) => (fold(row.category) === fold(from) ? { ...row, category: to } : row));
  };
  if (draft.action === "create" && draft.name.trim()) {
    if (!categories.some((row) => fold(row.name) === fold(draft.name))) {
      categories.push({ name: draft.name.trim(), color: draft.color || "#6E8B74", kind: draft.kind || "expense", icon: draft.icon || "", order: draft.order ?? categories.length, parent: draft.parent || "" });
    }
  } else if (draft.action === "rename" && draft.to?.trim()) {
    categories = categories.map((row) => (fold(row.name) === fold(draft.name) ? { ...row, name: draft.to!.trim() } : row));
    retag(draft.name, draft.to.trim());
  } else if (draft.action === "merge" && draft.to?.trim()) {
    retag(draft.name, draft.to.trim());
    categories = categories.filter((row) => fold(row.name) !== fold(draft.name));
    if (!categories.some((row) => fold(row.name) === fold(draft.to || ""))) {
      categories.push({ name: draft.to.trim(), color: "#6E8B74", kind: draft.kind || "expense", icon: "", order: categories.length });
    }
  } else if (draft.action === "paint" && draft.name.trim() && draft.color) {
    const colors = [...(current.flowColors || [])];
    const index = colors.findIndex((row) => row.id.toLowerCase() === draft.name.trim().toLowerCase());
    if (index >= 0) colors[index] = { id: draft.name.trim(), color: draft.color };
    else colors.push({ id: draft.name.trim(), color: draft.color });
    return { ...current, flowColors: colors, categories, transactions, rules };
  } else if (draft.action === "unpaint") {
    const colors = (current.flowColors || []).filter((row) => draft.name !== "all" && row.id.toLowerCase() !== draft.name.trim().toLowerCase());
    return { ...current, flowColors: draft.name === "all" || !draft.name.trim() ? [] : colors, categories, transactions, rules };
  } else if (draft.action === "layout") {
    const layout = draft.name === "horizontal" ? "horizontal" : "vertical";
    return { ...current, flowLayout: layout, categories, transactions, rules };
  } else if (draft.action === "delete") {
    retag(draft.name, "Uncategorized");
    if (!categories.some((row) => fold(row.name) === "uncategorized")) {
      categories.push({ name: "Uncategorized", color: "#8C6A3F", kind: "expense", icon: "wallet", order: categories.length });
    }
    categories = categories.filter((row) => fold(row.name) !== fold(draft.name));
  } else {
    categories = categories.map((row) =>
      fold(row.name) === fold(draft.name)
        ? { ...row, color: draft.color || row.color, kind: draft.kind || row.kind, icon: draft.icon ?? row.icon, order: draft.order ?? row.order }
        : row,
    );
  }
  return { ...current, categories, transactions, rules };
}

function nextId(prefix: string): string {
  previewId += 1;
  return `${prefix}${previewId}`;
}

function today(): string {
  const date = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function minorOf(raw: string, currency: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) return null;
  const exp = minorExponent(currency);
  return Math.round(value * 10 ** exp);
}

/** Card statement balances may be zero or negative. "200 in credit" is a credit. */
function balanceMinorOf(raw: string, currency: string): number | null {
  const credit = /\bcredit\b/i.test(raw) && !/credit\s+(card|limit)/i.test(raw);
  const cleaned = raw.replace(/\b(in|a|of|is|credit)\b/gi, " ").trim().replace(",", ".");
  if (!cleaned) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  const exp = minorExponent(currency);
  const minor = Math.round(Math.abs(value) * 10 ** exp);
  if (value === 0) return 0;
  return value < 0 || credit ? -minor : minor;
}

function previewAccount(current: FinanceSnapshot, draft: FinanceAccountDraft): FinanceSnapshot {
  const currency = (draft.currency || current.defaultCurrency).toUpperCase();
  const balance = minorOf(draft.balance || "", currency);
  const now = Date.now();
  const existing = current.accounts.find((account) => account.id === draft.id);
  const account: FinanceAccount = {
    id: existing?.id || draft.id || nextId("fa"),
    name: draft.name.trim(),
    kind: draft.kind || "other",
    institution: draft.institution || "",
    balanceMinor: draft.balance?.trim() ? (draft.kind === "credit_card" ? balanceMinorOf(draft.balance, currency) : balance) : null,
    currency,
    balanceAsOf: draft.balance?.trim() ? today() : "",
    balanceUpdatedMs: draft.balance?.trim() ? now : 0,
    dueDate: draft.dueDate || draft.paymentStart || "",
    paymentMinor: minorOf(draft.payment || "", currency),
    cadence: draft.cadence || "",
    paymentStart: draft.paymentStart || "",
    paymentEndKind: draft.paymentEndKind || "none",
    paymentEndCount: draft.paymentEndCount || 0,
    paymentEndDate: draft.paymentEndDate || "",
    notes: draft.notes || "",
    updatedMs: now,
    ticker: draft.ticker || "",
    contributionMinor: minorOf(draft.contribution || "", currency),
    contributionCadence: draft.contributionCadence || "",
    contributionDate: draft.contributionDate || "",
    calendarEventId: draft.dueDate || draft.contributionDate ? `local-fin-${existing?.id || "preview"}` : "",
    color: draft.color || existing?.color || "#C4B5A0",
    investmentType: draft.investmentType || existing?.investmentType || "",
    units: draft.valueMode === "stated" ? "" : draft.units || "",
    priceMinor: draft.valueMode === "stated" ? null : minorOf(draft.unitPrice || "", currency),
    leadDays: draft.leadDays ?? existing?.leadDays ?? 2,
    shownBalanceMinor: null,
    creditLimitMinor: minorOf(draft.creditLimit || "", currency),
    dueDay: draft.dueDay ?? existing?.dueDay ?? null,
    statementDay: draft.statementDay ?? existing?.statementDay ?? null,
    lastFour: draft.lastFour || existing?.lastFour || "",
  };
  const accounts = existing ? current.accounts.map((row) => (row.id === account.id ? account : row)) : [...current.accounts, account];
  const dated = account.kind === "investment" ? account.contributionDate : account.dueDate;
  const cadence = account.kind === "investment" ? account.contributionCadence : account.cadence;
  const amount = account.kind === "investment" ? account.contributionMinor : account.paymentMinor;
  const rules = current.rules.filter((rule) => !(rule.fromAccount && rule.accountId === account.id));
  if (dated || cadence) {
    rules.push({
      id: nextId("fr"),
      name: account.name,
      amountMinor: amount,
      currency: account.currency,
      direction: account.kind === "credit_card" || account.kind === "loan" || account.kind === "other_debt" || account.kind === "investment" ? "payment" : "expense",
      cadence,
      weekdays: [],
      nextDate: dated,
      startDate: account.paymentStart || dated,
      endKind: account.kind === "loan" || account.kind === "other_debt" ? account.paymentEndKind || "none" : "none",
      endCount: account.paymentEndKind === "after_count" ? account.paymentEndCount || 0 : 0,
      endDate: account.paymentEndKind === "on_date" ? account.paymentEndDate || "" : "",
      category: account.kind,
      accountId: account.id,
      notes: "",
      calendarEventId: dated ? account.calendarEventId : "",
      updatedMs: now,
      fromAccount: true,
      leadDays: account.leadDays,
      reminderId: 0,
    });
  }
  return { ...current, accounts, rules };
}

function previewTransaction(current: FinanceSnapshot, draft: FinanceTransactionDraft): FinanceSnapshot {
  const currency = (draft.currency || current.defaultCurrency).toUpperCase();
  const amount = minorOf(draft.amount, currency);
  if (!amount) return current;
  const wanted = (draft.accountName || "").trim();
  let accounts = current.accounts;
  let named = accounts.find((account) => account.name.toLowerCase() === wanted.toLowerCase());
  if (wanted && !named) {
    named = {
      id: nextId("fa"),
      name: wanted,
      kind: /cash|wallet/i.test(wanted) ? "cash" : /visa|card|amex/i.test(wanted) ? "credit_card" : "other",
      institution: "",
      balanceMinor: null,
      currency,
      balanceAsOf: "",
      balanceUpdatedMs: 0,
      dueDate: "",
      paymentMinor: null,
      cadence: "",
      notes: "",
      updatedMs: Date.now(),
      ticker: "",
      contributionMinor: null,
      contributionCadence: "",
      contributionDate: "",
      calendarEventId: "",
      color: "#C4B5A0",
      investmentType: "",
      units: "",
      priceMinor: null,
      leadDays: 2,
      shownBalanceMinor: null,
      creditLimitMinor: null,
      dueDay: null,
      statementDay: null,
      lastFour: "",
    };
    accounts = [...accounts, named];
  }
  const tx: FinanceTransaction = {
    id: draft.id || nextId("ft"),
    amountMinor: amount,
    currency,
    direction: draft.direction,
    category: draft.category || "",
    accountId: named?.id || "",
    fromAccountId: "",
    date: draft.date || today(),
    notes: draft.notes || "",
    recurrence: draft.recurrence || "once",
    ruleId: "",
    createdMs: Date.now(),
    updatedMs: Date.now(),
  };
  const transactions = draft.id ? current.transactions.map((row) => (row.id === draft.id ? { ...tx, id: draft.id } : row)) : [tx, ...current.transactions];
  let rules = current.rules;
  if ((draft.recurrence === "recurring" || draft.cadence) && draft.cadence) {
    const rule: FinanceRule = {
      id: nextId("fr"),
      name: draft.category || draft.direction,
      amountMinor: amount,
      currency,
      direction: draft.direction,
      cadence: draft.cadence,
      weekdays: [],
      nextDate: draft.date || "",
      category: draft.category || "",
      accountId: named?.id || "",
      notes: "",
      calendarEventId: draft.date ? "local-fin-preview" : "",
      updatedMs: Date.now(),
      fromAccount: false,
      leadDays: 2,
      reminderId: 0,
    };
    rules = [...rules, rule];
  }
  return { ...current, accounts, transactions, rules };
}

function previewRule(current: FinanceSnapshot, draft: FinanceRuleDraft): FinanceSnapshot {
  const currency = (draft.currency || current.defaultCurrency).toUpperCase();
  const rule: FinanceRule = {
    id: draft.id || nextId("fr"),
    name: draft.name.trim(),
    amountMinor: minorOf(draft.amount || "", currency),
    currency,
    direction: draft.direction || "expense",
    cadence: draft.cadence || "",
    weekdays: draft.weekdays || [],
    nextDate: draft.nextDate || "",
    category: draft.category || "",
    accountId: "",
    notes: draft.notes || "",
    calendarEventId: draft.nextDate ? "local-fin-preview" : "",
    updatedMs: Date.now(),
    fromAccount: false,
      leadDays: draft.leadDays ?? 2,
      reminderId: 0,
      purpose: draft.purpose,
      status: draft.status || "active",
      startDate: draft.startDate || draft.nextDate || "",
      endKind: draft.endKind,
      endCount: draft.endCount,
      endDate: draft.endDate,
      intervalDays: draft.intervalDays,
      amountMode: draft.amountMode,
      payoutCurrency: draft.payoutCurrency,
      skippedDates: [],
    };
  const rules = draft.id ? current.rules.map((row) => (row.id === draft.id ? rule : row)) : [...current.rules, rule];
  return { ...current, rules };
}

function previewBudget(current: FinanceSnapshot, draft: Record<string, unknown>): FinanceSnapshot {
  const period = String(draft.period ?? current.period ?? "");
  const budgets = (current.budgets || []).map((row) => ({ ...row, lines: row.lines.map((line) => ({ ...line })), warned: [...(row.warned || [])] }));
  let budget = budgets.find((row) => row.period === period);
  if (draft.remove === true && !draft.category && !draft.lineId) {
    return { ...current, budgets: budgets.filter((row) => row.period !== period) };
  }
  if (!budget) {
    budget = {
      id: `bud-${budgets.length + 1}`,
      period,
      currency: String(draft.currency || current.defaultCurrency || "EUR"),
      lines: [],
      copyForward: draft.copyForward !== false,
      notify: Boolean(draft.notify),
      warned: [],
      updatedMs: Date.now(),
    };
    budgets.push(budget);
  }
  if (typeof draft.copyForward === "boolean") budget.copyForward = draft.copyForward;
  if (typeof draft.notify === "boolean") budget.notify = draft.notify;
  if (Array.isArray(draft.warned)) budget.warned = draft.warned.map(String);
  if (draft.replaceLines && Array.isArray(draft.lines)) {
    budget.lines = (draft.lines as Array<Record<string, unknown>>).map((line, index) => ({
      id: String(line.id || `bln-${Date.now()}-${index}`),
      role: String(line.role || "expense"),
      category: String(line.category || ""),
      subcategory: String(line.subcategory || ""),
      label: String(line.label || ""),
      amountMinor: Number(line.amountMinor || 0),
      currency: String(line.currency || budget?.currency || current.defaultCurrency),
    }));
  }
  budget.updatedMs = Date.now();
  return { ...current, budgets };
}
