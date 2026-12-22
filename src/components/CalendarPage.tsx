import { useEffect, useMemo, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Trash2, X } from "lucide-react";
import { Notice, PageChrome, RowButton } from "@/components/PageChrome";
import { ShareButton } from "@/components/ShareButton";
import { Sheet, SheetFooter } from "@/components/Sheet";
import { Field } from "@/components/Field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AgendaState } from "@/hooks/useAgenda";
import { formatClock, formatSpan, fromLocalInput, toLocalInput } from "@/hooks/useAgenda";
import { RepeatFields, endOfDay, untilInput, type RepeatChoice } from "@/components/RepeatFields";
import { api, type CalEvent } from "@/lib/api";
import { intlLocale, useT } from "@/lib/i18n";

export function CalendarPage({ agenda, chrome = true }: { agenda: AgendaState; active?: boolean; chrome?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CalEvent | null>(null);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(() => toLocalInput(Date.now() + 3_600_000));
  const [end, setEnd] = useState(() => toLocalInput(Date.now() + 7_200_000));
  const [location, setLocation] = useState("");
  const [repeat, setRepeat] = useState<RepeatChoice>("none");
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [until, setUntil] = useState("");
  const [calendarNote, setCalendarNote] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [cursor, setCursor] = useState(() => new Date());
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const [monthEvents, setMonthEvents] = useState<CalEvent[]>([]);
  const [monthCalendar, setMonthCalendar] = useState(agenda.agenda.calendar);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const cells = useMemo(() => monthCells(year, month), [year, month]);

  useEffect(() => {
    if (!agenda.inApp) return;
    const from = new Date(year, month, 1).getTime();
    const to = new Date(year, month + 1, 1).getTime();
    let cancel = false;
    void api.monthEvents(from, to).then(
      (view) => {
        if (cancel) return;
        setMonthEvents(view.events);
        setMonthCalendar(view.calendar);
      },
      () => {
        if (!cancel) setMonthEvents([]);
      },
    );
    return () => {
      cancel = true;
    };
  }, [agenda.inApp, agenda.agenda, year, month]);

  const selectedEvents = useMemo(
    () => monthEvents.filter((event) => overlapsDay(event, selected)),
    [monthEvents, selected],
  );

  const openNew = () => {
    setEditing(null);
    setTitle("");
    const base = new Date(selected);
    base.setHours(new Date().getHours() + 1, 0, 0, 0);
    setStart(toLocalInput(base.getTime()));
    setEnd(toLocalInput(base.getTime() + 3_600_000));
    setLocation("");
    setRepeat("none");
    setWeekdays([]);
    setUntil("");
    setConfirmDelete(false);
    setOpen(true);
  };

  const openEdit = (event: CalEvent) => {
    setEditing(event);
    setTitle(event.title);
    setStart(toLocalInput(event.startMs));
    setEnd(toLocalInput(event.endMs || event.startMs + 3_600_000));
    setLocation(event.location || "");
    const next = (event.recurrence || "none") as RepeatChoice;
    setRepeat(next === "daily" || next === "weekly" || next === "monthly" || next === "yearly" ? next : "none");
    setWeekdays(event.weekdays ?? []);
    setUntil(untilInput(event.untilMs));
    setConfirmDelete(false);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setEditing(null);
    setConfirmDelete(false);
  };

  const save = () => {
    const next = title.trim();
    if (!next) return;
    const startMs = fromLocalInput(start);
    const endMs = Math.max(fromLocalInput(end), startMs + 60_000);
    void agenda.run(async () => {
      const snap = await api.saveEvent({
        title: next,
        startMs,
        endMs,
        location: location.trim(),
        id: editing?.id,
        recurrence: repeat,
        weekdays: repeat === "weekly" ? weekdays : [],
        untilMs: repeat !== "none" && until ? endOfDay(until) : 0,
      });
      close();
      return snap;
    });
  };

  const remove = () => {
    if (!editing?.id) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    void agenda.run(async () => {
      const snap = await api.deleteEvent(editing.id);
      close();
      return snap;
    });
  };

  return (
    <>
      <PageChrome title={t("Calendar")} bare={!chrome}>
        {monthCalendar !== "granted" && calendarNote ? (
          <div className="banner-slim gap-2">
            <p className="min-w-0 flex-1 text-sm text-foreground">
              <CalendarDays className="me-2 inline size-5 align-text-top" aria-hidden />
              {t("Connect your calendar")}
            </p>
            <span className="banner-actions">
              <button type="button" className="min-h-12 shrink-0 px-2 text-sm text-foreground underline underline-offset-4" disabled={agenda.busy || !agenda.inApp} onClick={() => void agenda.requestCalendar()}>
                {t("Allow")}
              </button>
              <button type="button" className="icon-hit" aria-label={t("Hide")} onClick={() => setCalendarNote(false)}>
                <X className="size-5" strokeWidth={1.5} />
              </button>
            </span>
          </div>
        ) : null}
        {agenda.error && <Notice title={t(agenda.error)} />}

        <div>
          <button type="button" className="add-row" onClick={openNew}>{t("New event")}</button>
          <div className="month-bar mb-3 px-1">
            <p className="min-w-0 text-lg leading-6 font-medium text-foreground">
              {cursor.toLocaleDateString(intlLocale(), { month: "long", year: "numeric" })}
            </p>
            <div className="flex shrink-0 gap-2">
              <Button
                size="icon"
                variant="outline"
                aria-label={t("Previous")}
                onClick={() => {
                  const next = new Date(year, month - 1, 1);
                  setCursor(next);
                  setSelected(next);
                }}
              >
                <ChevronLeft />
              </Button>
              <Button
                size="icon"
                variant="outline"
                aria-label={t("Next")}
                onClick={() => {
                  const next = new Date(year, month + 1, 1);
                  setCursor(next);
                  setSelected(next);
                }}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
          <div className="month-grid px-1 text-center text-xs text-muted-foreground">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((label) => (
              <span key={label}>{t(label)}</span>
            ))}
          </div>
          <div className="month-grid mt-1">
            {cells.map((day, i) => {
              if (!day) return <span key={`pad-${i}`} />;
              const on = sameDay(day, selected);
              const dayEvents = monthEvents.filter((event) => overlapsDay(event, day));
              const count = dayEvents.length;
              const today = sameDay(day, new Date());
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  onClick={() => setSelected(day)}
                  aria-label={`${day.toLocaleDateString(intlLocale(), { weekday: "long", month: "long", day: "numeric" })}, ${count} ${count === 1 ? t("event") : t("events")}`}
                  aria-pressed={on}
                  className={`month-day flex flex-col items-center justify-center text-sm tabular-nums ${
                    on ? "bg-foreground text-background" : "text-foreground"
                  } ${today && !on ? "day-today" : ""}`}
                >
                  {day.getDate()}
                  <span className="text-[13px] leading-4">{count > 0 ? count : ""}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-4 mb-2 px-1 text-sm text-muted-foreground">
            {selected.toLocaleDateString(intlLocale(), { weekday: "long", month: "long", day: "numeric" })}
          </p>
          {selectedEvents.length === 0 ? (
            <p className="px-1 text-base text-foreground">{t("Nothing this day")}</p>
          ) : (
            <EventList events={selectedEvents} onOpen={openEdit} />
          )}
        </div>
      </PageChrome>

      <Sheet
        open={open}
        title={editing ? t("Edit event") : t("New event")}
        onClose={close}
        footer={
          <SheetFooter
            primaryLabel={t("Save")}
            onPrimary={save}
            primaryDisabled={agenda.busy || !title.trim()}
            secondary={
              <>
                <ShareButton title={title} text={[start, end, location].filter(Boolean).join("\n")} />
                <Button type="button" variant="outline" onClick={close}>{t("Cancel")}</Button>
              </>
            }
            destructive={editing?.id ? (
              <Button type="button" variant="destructive" disabled={agenda.busy} onClick={remove}>
                <Trash2 /> {confirmDelete ? t("Delete this") : t("Delete")}
              </Button>
            ) : null}
          />
        }
      >
        <div className="space-y-4">
          <Field label={t("Title")} error={open && agenda.error ? t(agenda.error) : null}>
            <Input
              autoFocus
              value={title}
              aria-invalid={Boolean(agenda.error) || undefined}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("Zurich meetup")}
            />
          </Field>
          <Field label={t("Starts")}>
            <Input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label={t("Ends")}>
            <Input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
          <Field label={t("Location")}>
            <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t("Cafe, or leave blank")} />
          </Field>
          <RepeatFields repeat={repeat} weekdays={weekdays} until={until} onRepeat={setRepeat} onWeekdays={setWeekdays} onUntil={setUntil} />
          {repeat !== "none" && (
            <p className="text-sm leading-5 text-muted-foreground">{t("Saving changes the whole series.")}</p>
          )}
        </div>
      </Sheet>
    </>
  );
}

function EventList({ events, onOpen }: { events: CalEvent[]; onOpen: (event: CalEvent) => void }) {
  const t = useT();
  return (
    <div className="divide-y divide-border border-y border-border">
      {events.map((event, i) => {
        const finance = event.source === "finance";
        return (
          <RowButton key={`${event.id || event.startMs}-${i}`} onClick={finance ? undefined : () => onOpen(event)} className="gap-4">
            <div className="w-16 shrink-0 pt-0.5 text-right">
              <p className="text-sm leading-5 tabular-nums text-foreground">
                {finance ? t("Scheduled") : event.allDay ? t("All day") : formatClock(event.startMs)}
              </p>
            </div>
            <div className="min-w-0 flex-1 border-l border-border pl-4">
              <p className="truncate text-base leading-6 text-foreground">{event.title || t("Untitled")}</p>
              <p className="mt-1 text-sm leading-5 break-words text-muted-foreground">
                {finance ? (
                  <>
                    {event.location ? `${event.location} · ` : ""}
                    {t("From Finance")}
                  </>
                ) : (
                  <>
                    {event.allDay ? t("All day") : formatSpan(event.startMs, event.endMs, false)}
                    {event.location ? ` · ${event.location}` : ""}
                    {event.recurrence && event.recurrence !== "none" ? ` · ${repeatName(event.recurrence, t)}` : ""}
                    {event.source === "local" ? ` · ${t("in app")}` : ""}
                  </>
                )}
              </p>
            </div>
          </RowButton>
        );
      })}
    </div>
  );
}

function repeatName(value: string, t: (english: string) => string) {
  if (value === "daily") return t("Daily");
  if (value === "weekly") return t("Weekly");
  if (value === "monthly") return t("Monthly");
  if (value === "yearly") return t("Yearly");
  if (value === "once") return t("Once");
  return value;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function overlapsDay(event: CalEvent, day: Date): boolean {
  const start = day.getTime();
  const end = start + 86_400_000;
  const eventEnd = event.endMs || event.startMs + 3_600_000;
  return event.startMs < end && eventEnd > start;
}

function monthCells(year: number, month: number): Array<Date | null> {
  const first = new Date(year, month, 1);
  const pad = (first.getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const cells: Array<Date | null> = Array.from({ length: pad }, () => null);
  for (let day = 1; day <= count; day += 1) cells.push(new Date(year, month, day));
  return cells;
}

