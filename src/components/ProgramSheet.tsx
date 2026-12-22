import { useEffect, useState } from "react";
import { InfoTip } from "@/components/ds/InfoTip";
import { Sheet, SheetFooter } from "@/components/Sheet";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CASH_WALLET, PayWith } from "@/components/PayWith";
import type { FinanceState } from "@/hooks/useFinance";
import type { FinanceRule } from "@/lib/api";
import { todayIso } from "@/components/FinanceDashboard";
import { majorString } from "@/lib/money";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

type Preset = "course" | "rent" | "subscription" | "income" | "payout" | "once";

const PRESETS: Preset[] = ["course", "rent", "subscription", "income", "payout", "once"];

export function ProgramSheet({
  open,
  finance,
  editing,
  onClose,
}: {
  open: boolean;
  finance: FinanceState;
  editing: FinanceRule | null;
  onClose: () => void;
}) {
  const t = useT();
  const [step, setStep] = useState(0);
  const [preset, setPreset] = useState<Preset>("course");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(finance.snapshot.defaultCurrency || "");
  const [direction, setDirection] = useState("expense");
  const [purpose, setPurpose] = useState("recurring");
  const [cadence, setCadence] = useState("monthly");
  const [interval, setInterval] = useState("10");
  const [unit, setUnit] = useState("day");
  const [endKind, setEndKind] = useState("after_count");
  const [times, setTimes] = useState("9");
  const [endDate, setEndDate] = useState("");
  const [start, setStart] = useState("");
  const [amountMode, setAmountMode] = useState("fixed");
  const [payoutCurrency, setPayoutCurrency] = useState("XMR");
  const [accountId, setAccountId] = useState("");
  const [leadDays, setLeadDays] = useState(2);
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  const key = editing?.id || "new";
  useEffect(() => {
    if (open) finance.setError(null);
  }, [open, finance.setError]);
  const previewForm = import.meta.env.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("program") === "1";
  if (!open && seen !== null) setSeen(null);
  if (open && seen !== key) {
    setSeen(key);
    setStep(editing || previewForm ? 1 : 0);
    setPreset(presetOf(editing));
    setName(editing?.name || "");
    setAmount(editing ? majorString(editing.amountMinor, editing.currency) : "");
    setCurrency(editing?.currency || finance.snapshot.defaultCurrency || "");
    setDirection(editing?.direction || "expense");
    setPurpose(editing?.purpose || "recurring");
    setCadence(editing?.cadence || "monthly");
    setInterval(String(editing?.intervalDays || 10));
    setUnit(unitOfCadence(editing?.cadence || ""));
    setEndKind(editing?.endKind || (editing?.cadence ? "none" : "after_count"));
    setTimes(String(editing?.endCount || 9));
    setEndDate(editing?.endDate || "");
    setStart(editing?.startDate || editing?.nextDate || "");
    setAmountMode(editing?.amountMode || "fixed");
    setPayoutCurrency(editing?.payoutCurrency || "XMR");
    setAccountId(editing?.accountId || "");
    setLeadDays(editing?.leadDays ?? 2);
    setCategory(editing?.category || "");
    setNotes(editing?.notes || "");
    setConfirming(false);
    if (previewForm && !editing) {
      setName("Gym");
      setAmount("20");
      setCadence("every_n_days");
      setInterval("10");
      setUnit("day");
      setPurpose("recurring");
      setEndKind("none");
    }
  }

  const choose = (next: Preset) => {
    setPreset(next);
    if (next === "course") {
      setDirection("expense");
      setPurpose("recurring");
      setCadence("monthly");
      setEndKind("after_count");
      setTimes("9");
      if (!name) setName("Course");
    } else if (next === "rent") {
      setDirection("expense");
      setPurpose("recurring");
      setCadence("monthly");
      setEndKind("none");
      if (!name) setName("Rent");
    } else if (next === "subscription") {
      setDirection("expense");
      setPurpose("subscription");
      setCadence("monthly");
      setEndKind("none");
    } else if (next === "income") {
      setDirection("income");
      setPurpose("recurring");
      setCadence("monthly");
      setEndKind("none");
    } else if (next === "payout") {
      setDirection("income");
      setPurpose("investment_payout");
      setCadence("every_n_days");
      setInterval("10");
      setEndKind("none");
      setAmountMode("quote");
      setPayoutCurrency("XMR");
    } else {
      setDirection("expense");
      setPurpose("one_off");
      setCadence("");
      setEndKind("after_count");
      setTimes("1");
    }
    setStep(1);
  };

  const save = async () => {
    if (!name.trim() || !amount.trim()) return;
    const when = start || todayIso();
    const cash = accountId === CASH_WALLET;
    const account = cash ? undefined : finance.snapshot.accounts.find((row) => row.id === accountId);
    const saved = await finance.saveRule({
      id: editing?.id,
      name: name.trim(),
      amount,
      currency,
      direction,
      cadence,
      nextDate: when,
      startDate: when,
      purpose,
      endKind: purpose === "one_off" || cadence === "" ? "after_count" : endKind,
      endCount: purpose === "one_off" || cadence === "" || endKind === "after_count" ? Number(times) || 1 : 0,
      endDate: endKind === "on_date" ? endDate : "",
      intervalDays: cadence.startsWith("every_n_") ? Math.max(1, Number(interval) || 1) : 0,
      amountMode: purpose === "investment_payout" ? amountMode : "fixed",
      payoutCurrency: purpose === "investment_payout" ? payoutCurrency : "",
      accountId: account?.id || "",
      accountName: cash ? "Cash" : account?.name || "",
      accountKind: purpose === "investment_payout" ? "investment" : cash ? "cash" : account?.kind || "",
      category,
      notes,
      leadDays,
      status: editing?.status === "paused" || editing?.status === "stopped" ? editing.status : "active",
    });
    if (saved) onClose();
  };

  const repeating = Boolean(cadence) && purpose !== "one_off";
  const payMode = direction === "income" ? "deposit" : "pay";

  return (
    <Sheet
      open={open}
      title={editing ? editing.name : t("Program")}
      onClose={onClose}
      className="finance"
      footer={
        step === 0 ? undefined : (
        <SheetFooter
          primaryLabel={t("Save")}
          onPrimary={save}
          primaryDisabled={finance.busy || !name.trim() || !amount.trim()}
          secondary={
            <>
              {editing ? (
                <Button type="button" variant="outline" onClick={async () => { if (await finance.markPaid(editing.id, editing.nextDate)) onClose(); }}>
                  {direction === "income" ? t("Mark received") : t("Mark paid")}
                </Button>
              ) : null}
              {editing ? (
                <Button type="button" variant="outline" onClick={async () => { if (await finance.scheduleAction(editing.id, "skip", editing.nextDate)) onClose(); }}>
                  {t("Skip")}
                </Button>
              ) : null}
              {editing && editing.status !== "stopped" ? (
                <Button type="button" variant="outline" onClick={async () => { if (await finance.scheduleAction(editing.id, editing.status === "paused" ? "resume" : "pause")) onClose(); }}>
                  {editing.status === "paused" ? t("Resume") : t("Pause")}
                </Button>
              ) : null}
              {editing && editing.status !== "stopped" ? (
                <Button type="button" variant="outline" onClick={async () => { if (await finance.scheduleAction(editing.id, "stop")) onClose(); }}>
                  {t("Stop")}
                </Button>
              ) : null}
              {step > 0 && !editing ? (
                <Button type="button" variant="outline" onClick={() => setStep(0)}>
                  {t("Back")}
                </Button>
              ) : null}
            </>
          }
          destructive={editing ? (
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                if (!confirming) {
                  setConfirming(true);
                  return;
                }
                if (await finance.removeRule(editing.id)) onClose();
              }}
            >
              {confirming ? t("Delete this") : t("Delete")}
            </Button>
          ) : null}
        />
        )
      }
    >
      {step === 0 ? (
        <div className="space-y-3">
          <div className="title-line">
            <p className="text-base text-foreground">{t("Plan")}</p>
            <InfoTip label={t("Plan")} text={t("One plan at a time. You can change it later.")} />
          </div>
          <div role="radiogroup" aria-label={t("Plan")} className="space-y-2">
          {PRESETS.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={preset === id} className={cn("choice-row", preset === id && "is-on")} onClick={() => choose(id)}>
              <p className="text-base">{t(presetTitle(id))}</p>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">{t(presetBody(id))}</p>
            </button>
          ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {finance.error ? <p role="alert" className="text-sm leading-5 text-foreground">{t(finance.error)}</p> : null}
          <Field label={t("Name this")}>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label={t("Amount")}>
            <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} className="h-16 text-3xl tabular-nums" />
          </Field>
          <Field label={t("Currency")}>
            <Input value={currency} maxLength={8} autoCapitalize="characters" onChange={(event) => setCurrency(event.target.value.toUpperCase())} />
          </Field>
          {editing && repeating ? (
            <p className="fin-muted text-sm leading-5">{t("This amount applies to future unpaid occurrences. Paid ones stay as recorded.")}</p>
          ) : null}
          {purpose === "investment_payout" ? (
            <>
              <div className="flex flex-col gap-2">
                <Chip wide on={amountMode === "fixed"} onClick={() => setAmountMode("fixed")}>{t("Fixed amount in that currency")}</Chip>
                <Chip wide on={amountMode === "quote"} onClick={() => setAmountMode("quote")}>{t("A value in one currency, paid in another")}</Chip>
              </div>
              {amountMode === "quote" ? (
                <Field label={t("Payout currency")}>
                  <Input value={payoutCurrency} maxLength={8} autoCapitalize="characters" onChange={(event) => setPayoutCurrency(event.target.value.toUpperCase())} />
                </Field>
              ) : null}
              <p className="fin-muted text-sm leading-5">{t("The principal stays what you entered.")}</p>
            </>
          ) : null}
          <Field label={t("Start date")}>
            <Input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
          </Field>
          <Field label={t("How often")}>
            <div className="chip-scroller">
              <Chip on={cadence === ""} onClick={() => { setCadence(""); setPurpose("one_off"); setEndKind("after_count"); setTimes("1"); }}>{t("Once")}</Chip>
              <Chip on={cadence === "daily"} onClick={() => { setCadence("daily"); if (purpose === "one_off") setPurpose("recurring"); }}>{t("Daily")}</Chip>
              <Chip on={cadence === "weekly"} onClick={() => { setCadence("weekly"); if (purpose === "one_off") setPurpose("recurring"); }}>{t("Weekly")}</Chip>
              <Chip on={cadence === "monthly"} onClick={() => { setCadence("monthly"); if (purpose === "one_off") setPurpose("recurring"); }}>{t("Monthly")}</Chip>
              <Chip on={cadence === "yearly"} onClick={() => { setCadence("yearly"); if (purpose === "one_off") setPurpose("recurring"); }}>{t("Yearly")}</Chip>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Input className="h-11 w-16" inputMode="numeric" aria-label={t("Every")} value={interval} onChange={(event) => { setInterval(event.target.value); setCadence(intervalCadence(unit)); if (purpose === "one_off") setPurpose("recurring"); }} />
              {(["day", "week", "month", "year"] as const).map((id) => (
                <Chip key={id} on={cadence === intervalCadence(id)} onClick={() => { setUnit(id); setCadence(intervalCadence(id)); if (purpose === "one_off") setPurpose("recurring"); }}>{t(unitLabel(id))}</Chip>
              ))}
            </div>
          </Field>
          {repeating ? (
            <div className="space-y-3">
              <p className="fin-kicker">{t("How long")}</p>
              <div className="flex flex-col gap-2">
                <Chip wide on={endKind === "after_count"} onClick={() => setEndKind("after_count")}>{t("A set number of times")}</Chip>
                <Chip wide on={endKind === "on_date"} onClick={() => setEndKind("on_date")}>{t("Until a date")}</Chip>
                <Chip wide on={endKind === "none"} onClick={() => setEndKind("none")}>{t("Until I stop it")}</Chip>
              </div>
              {endKind === "after_count" ? (
                <Field label={t("Times")}>
                  <Input inputMode="numeric" value={times} onChange={(event) => setTimes(event.target.value)} />
                </Field>
              ) : null}
              {endKind === "on_date" ? (
                <Field label={t("Until a date")}>
                  <Input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
                </Field>
              ) : null}
              {endKind === "none" ? <p className="fin-muted text-sm leading-5">{t("No end date. The next 12 months are shown, not a lifetime total.")}</p> : null}
            </div>
          ) : (
            <p className="text-base">{t("One time")}</p>
          )}
          <PayWith accounts={finance.snapshot.accounts} value={accountId} onChange={setAccountId} mode={payMode} />
          <Field label={t("Category")}>
            <Input value={category} onChange={(event) => setCategory(event.target.value)} />
          </Field>
          <Field label={t("Remind me")}>
            <div className="chip-scroller">
              {[0, 1, 2, 7].map((days) => (
                <Chip key={days} on={leadDays === days} onClick={() => setLeadDays(days)}>{leadText(days, t)}</Chip>
              ))}
            </div>
          </Field>
          <Field label={t("Notes")}>
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
          </Field>
        </div>
      )}
    </Sheet>
  );
}

export function intervalCadence(unit: string): string {
  if (unit === "week") return "every_n_weeks";
  if (unit === "month") return "every_n_months";
  if (unit === "year") return "every_n_years";
  return "every_n_days";
}

export function unitOfCadence(cadence: string): string {
  if (cadence === "every_n_weeks") return "week";
  if (cadence === "every_n_months") return "month";
  if (cadence === "every_n_years") return "year";
  return "day";
}

function unitLabel(unit: string): string {
  if (unit === "week") return "Weeks";
  if (unit === "month") return "Months";
  if (unit === "year") return "Years";
  return "Days";
}

function Chip({ on, onClick, wide, children }: { on: boolean; onClick: () => void; wide?: boolean; children: string }) {
  return (
    <button type="button" aria-pressed={on} className={cn("fin-chip min-h-12 shrink-0 whitespace-nowrap", wide && "w-full whitespace-normal")} onClick={onClick}>
      {children}
    </button>
  );
}

function leadText(days: number, t: (text: string) => string): string {
  if (days === 0) return t("On the day");
  if (days === 1) return t("1 day before");
  if (days === 2) return t("2 days before");
  if (days === 7) return t("A week before");
  return String(days);
}

function presetOf(rule: FinanceRule | null): Preset {
  if (!rule) return "course";
  if (rule.purpose === "investment_payout") return "payout";
  if (rule.purpose === "subscription") return "subscription";
  if (rule.purpose === "one_off" || !rule.cadence) return "once";
  if (rule.endKind === "after_count") return "course";
  if (rule.direction === "income") return "income";
  return "rent";
}

function presetTitle(id: Preset): string {
  if (id === "course") return "Course or fixed run";
  if (id === "rent") return "Open-ended";
  if (id === "subscription") return "Subscription";
  if (id === "income") return "Money coming in";
  if (id === "payout") return "Investment payout";
  return "One time";
}

function presetBody(id: Preset): string {
  if (id === "course") return "It ends after a number of payments.";
  if (id === "rent") return "It keeps going until you pause or stop it.";
  if (id === "subscription") return "Monthly or yearly, until you stop it.";
  if (id === "income") return "A payday, or income on a schedule.";
  if (id === "payout") return "The payout only. The principal stays what you entered.";
  return "A single expense, or income not received yet.";
}
