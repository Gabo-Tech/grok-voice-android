import { useEffect, useState } from "react";
import { Sheet, SheetFooter } from "@/components/Sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FinanceState } from "@/hooks/useFinance";
import type { BillPrompt } from "@/lib/financeDebt";
import { api, errorText } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { useT } from "@/lib/i18n";

type Step = "paid" | "remind" | "when";

/** Asks about one overdue bill: paid, then a reminder, then when Talk should remind. */
export function BillPromptSheet({
  bill,
  finance,
  onDone,
  onClose,
}: {
  bill: BillPrompt | null;
  finance: FinanceState;
  onDone: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const [seen, setSeen] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("paid");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const [working, setWorking] = useState(false);
  const open = bill != null;
  const key = bill?.key || "";

  useEffect(() => {
    if (open) finance.setError(null);
  }, [open, key, finance.setError]);

  // Each step replaces the button that had focus. Move focus to the question so it is read out.
  useEffect(() => {
    if (!open) return;
    const title = document.querySelector<HTMLElement>('[role="dialog"] .sheet-title');
    if (title) title.focus({ preventScroll: true });
  }, [open, step, key]);

  if (!open && seen !== null) setSeen(null);
  if (open && seen !== key) {
    setSeen(key);
    setStep("paid");
    setWhen("");
    setNote("");
    setWorking(false);
  }

  const clear = () => {
    setNote("");
    finance.setError(null);
  };

  const markPaid = async () => {
    if (!bill || working) return;
    setWorking(true);
    clear();
    const saved = await finance.markPaid(bill.ruleId, bill.date);
    setWorking(false);
    if (saved) onDone();
  };

  const confirmNo = async () => {
    if (!bill || working) return;
    setWorking(true);
    clear();
    const saved = await finance.confirmUnpaid(bill.ruleId, bill.date);
    setWorking(false);
    if (saved) onDone();
  };

  const setReminder = async () => {
    if (!bill || working) return;
    const text = when.trim();
    if (!text) return;
    setWorking(true);
    clear();
    try {
      const before = await api.agendaSnapshot();
      const reply = await api.askText(`Remind me to pay ${bill.name} ${text}`);
      if (reply.error) {
        setNote(t(reply.error));
      } else if (!reply.accepted) {
        setNote(t("Could not set the reminder."));
      } else {
        const after = await api.agendaSnapshot();
        const existing = new Set(before.reminders.map((row) => row.id));
        if (!after.reminders.some((row) => !existing.has(row.id))) {
          setNote(reply.answer.trim() || t("Could not set the reminder."));
        } else {
          const saved = await finance.confirmUnpaid(bill.ruleId, bill.date);
          if (saved) onDone();
        }
      }
    } catch (err) {
      setNote(t(errorText(err)));
    } finally {
      setWorking(false);
    }
  };

  const title =
    step === "paid"
      ? t("Did you pay this bill?")
      : step === "remind"
        ? t("Would you like a reminder?")
        : t("When would you like to be reminded?");
  const alert = note || (finance.error ? t(finance.error) : "");
  const footer =
    step === "paid" ? (
      <SheetFooter
        primaryLabel={t("Yes, I paid it")}
        onPrimary={() => void markPaid()}
        primaryDisabled={working}
        secondary={
          <Button
            type="button"
            variant="outline"
            disabled={working}
            onClick={() => {
              clear();
              setStep("remind");
            }}
          >
            {t("No, I did not pay it")}
          </Button>
        }
      />
    ) : step === "remind" ? (
      <SheetFooter
        primaryLabel={t("Yes, remind me")}
        onPrimary={() => {
          clear();
          setStep("when");
        }}
        primaryDisabled={working}
        secondary={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={working}
              onClick={() => {
                clear();
                setStep("paid");
              }}
            >
              {t("Back")}
            </Button>
            <Button type="button" variant="outline" disabled={working} onClick={() => void confirmNo()}>
              {t("No reminder")}
            </Button>
          </>
        }
      />
    ) : (
      <SheetFooter
        primaryLabel={t("Set reminder")}
        onPrimary={() => void setReminder()}
        primaryDisabled={working || !when.trim()}
        secondary={
          <Button
            type="button"
            variant="outline"
            disabled={working}
            onClick={() => {
              clear();
              setStep("remind");
            }}
          >
            {t("Back")}
          </Button>
        }
      />
    );

  return (
    <Sheet open={open} title={title} onClose={onClose} className="finance" footer={bill ? footer : undefined}>
      {bill ? (
        <div className="space-y-5">
          <div className="space-y-1">
            <p className="text-xl leading-7 font-medium break-words">{bill.name}</p>
            <p className="fin-num text-2xl">{formatMoney(bill.amountMinor, bill.currency)}</p>
            <p className="fin-muted text-sm">
              {t("Due")} {bill.date}
            </p>
          </div>
          {step === "when" ? (
            <Input
              value={when}
              onChange={(event) => setWhen(event.target.value)}
              placeholder={t("e.g. tomorrow at 9:00")}
              aria-label={t("When would you like to be reminded?")}
              enterKeyHint="done"
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void setReminder();
                }
              }}
            />
          ) : null}
          {alert ? (
            <p role="alert" className="text-sm leading-5 break-words text-foreground">
              {alert}
            </p>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
