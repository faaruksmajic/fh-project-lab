"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useActionState, useEffect, useRef, useState, useTransition } from "react";
import type { ActionState } from "@/app/actionState";
import { deleteEntryAction, importAction, removeRateAction, saveEntryAction, setRateAction, type ImportState } from "@/app/timesheet/actions";
import { formatMoney } from "@/domain/money";
import {
  CURRENCIES,
  entryAmountMinor,
  formatDate,
  formatHours,
  isWeekend,
  monthLabel,
  monthRange,
  rateOn,
  timesheetExportUrl,
  weekdayShort,
  type HourlyRate,
  type MonthTotals,
  type TimeEntry,
} from "@/domain/timesheet";
import { ActionError } from "../ActionError";
import { ConfirmButton } from "../ConfirmButton";
import { DialogFrame, Modal, useOnSuccess } from "../partners/PartnerForms";
import { Alert } from "../ui/Alert";
import { Button, buttonClasses } from "../ui/Button";
import { Card } from "../ui/Card";
import { cn } from "../ui/cn";
import { Field, Input, Select } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { StatTile } from "../ui/StatTile";

export interface SheetOwner {
  id: string;
  name: string;
}

interface Props {
  owner: SheetOwner;
  /** The admin's list of people to switch between; absent for everyone else. */
  people?: SheetOwner[];
  isOwn: boolean;
  months: string[];
  month: string;
  /** First day the period shows: the month's first, or the first day of work in the person's first month. */
  periodFrom: string;
  entries: TimeEntry[];
  rates: HourlyRate[];
  totals: MonthTotals;
  /** Every row the person has, not just this month's. */
  allTime: MonthTotals & { from?: string };
  today: string;
}

const amountText = (t: MonthTotals): string => {
  const amounts = Object.entries(t.amounts) as [string, number][];
  return amounts.length ? amounts.map(([c, m]) => `${formatMoney(m)} ${c}`).join(" + ") : "0,00";
};

const Icon = ({ d, className }: { d: string; className?: string }) => (
  <svg viewBox="0 0 20 20" className={cn("size-4", className)} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d={d} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const UPLOAD = "M10 13V3.5m0 0L6.5 7M10 3.5 13.5 7M4 13.5v2.5h12v-2.5";
const DOWNLOAD = "M10 3.5V13m0 0-3.5-3.5M10 13l3.5-3.5M4 13.5v2.5h12v-2.5";
const COINS = "M10 4.5c3 0 5.5 1 5.5 2.25S13 9 10 9 4.5 8 4.5 6.75 7 4.5 10 4.5zM4.5 6.75v6.5C4.5 14.5 7 15.5 10 15.5s5.5-1 5.5-2.25v-6.5M4.5 10c0 1.25 2.5 2.25 5.5 2.25s5.5-1 5.5-2.25";

const sheetHref = (owner: string, month: string) => `/timesheet?korisnik=${encodeURIComponent(owner)}&mjesec=${month}`;

/** The day after the last row, skipping the weekend; today when that falls outside the month. */
function nextDate(entries: TimeEntry[], month: string, today: string): string {
  const last = entries[entries.length - 1]?.date;
  if (!last) return today.startsWith(month) ? today : monthRange(month).from;
  const [y, m, d] = last.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  do dt.setUTCDate(dt.getUTCDate() + 1);
  while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6);
  const next = dt.toISOString().slice(0, 10);
  return next.startsWith(month) ? next : last;
}

const cellInput =
  "w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-sm text-slate-900 outline-none transition-colors " +
  "hover:border-black/[0.1] focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/15";

/**
 * One row of the grid, edited in place like a spreadsheet: the change is saved
 * when focus leaves the row or on Enter. The empty row at the bottom adds.
 */
function EntryRow({
  entry,
  no,
  owner,
  rates,
  month,
  defaultDate,
  onError,
}: {
  entry?: TimeEntry;
  no: number;
  owner: string;
  rates: HourlyRate[];
  month: string;
  defaultDate: string;
  onError: (message?: string) => void;
}) {
  const router = useRouter();
  const blank = { date: defaultDate, hours: "", activity: "" };
  const initial = entry ? { date: entry.date, hours: formatHours(entry.hours), activity: entry.activity } : blank;
  const [values, setValues] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const row = useRef<HTMLTableRowElement>(null);
  const saved = useRef(initial);

  // A new empty row follows the sheet: after an add, its date moves on.
  useEffect(() => {
    if (!entry) {
      setValues((v) => (v.hours || v.activity ? v : { ...v, date: defaultDate }));
      saved.current = { ...blank };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultDate, entry]);

  const dirty = values.date !== saved.current.date || values.hours !== saved.current.hours || values.activity !== saved.current.activity;
  const isBlankNew = !entry && !values.hours.trim() && !values.activity.trim();

  const save = () => {
    if (!dirty || isBlankNew || pending) return;
    setStatus("saving");
    startTransition(async () => {
      const result = await saveEntryAction({ owner, id: entry?.id, ...values });
      if (!result.ok) {
        setStatus("error");
        setFieldErrors(result.fieldErrors ?? {});
        onError(result.error);
        return;
      }
      setFieldErrors({});
      onError(undefined);
      if (entry) {
        saved.current = values;
        setStatus("saved");
      } else {
        // The new row comes back from the server; this one empties for the next day.
        setValues({ date: defaultDate, hours: "", activity: "" });
        setStatus("idle");
        row.current?.querySelector<HTMLInputElement>("input[name=hours]")?.focus();
      }
      router.refresh();
    });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement && e.shiftKey)) {
      e.preventDefault();
      save();
    }
    if (e.key === "Escape") {
      setValues(saved.current);
      setFieldErrors({});
      setStatus("idle");
    }
  };

  const amount = values.hours && values.date ? entryAmountMinor({ date: values.date, hours: Number(values.hours.replace(",", ".")) || 0 }, rates) : undefined;
  const weekend = values.date && isWeekend(values.date);
  const outside = values.date && !values.date.startsWith(month);
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    if (status === "saved") setStatus("idle");
  };

  return (
    <tr
      ref={row}
      onBlur={(e) => {
        if (!row.current?.contains(e.relatedTarget as Node | null)) save();
      }}
      onKeyDown={onKeyDown}
      className={cn("group align-top", weekend && "bg-slate-50/80", !entry && "bg-brand-50/30")}
    >
      <td className="w-12 px-3 py-2.5 text-right text-xs tnum text-slate-400">{entry ? no : "+"}</td>
      <td className="w-[11.5rem] px-1 py-1">
        <div className="flex items-center gap-1">
          <input
            type="date"
            name="date"
            aria-label={`Datum, red ${no}`}
            value={values.date}
            min={monthRange(month).from}
            max={monthRange(month).to}
            onChange={set("date")}
            aria-invalid={fieldErrors.date ? true : undefined}
            className={cn(cellInput, "tnum", fieldErrors.date && "border-danger-600")}
          />
          {values.date && <span className={cn("w-7 shrink-0 text-xs", weekend ? "text-warning-800" : "text-slate-400")}>{weekdayShort(values.date)}</span>}
        </div>
        {outside && <p className="px-2 text-[11px] text-warning-800">Prelazi u {monthLabel(values.date.slice(0, 7))}</p>}
      </td>
      <td className="w-24 px-1 py-1">
        <input
          name="hours"
          inputMode="decimal"
          aria-label={`Sati, red ${no}`}
          placeholder={entry ? "" : "Sati"}
          value={values.hours}
          onChange={set("hours")}
          aria-invalid={fieldErrors.hours ? true : undefined}
          className={cn(cellInput, "tnum text-right", fieldErrors.hours && "border-danger-600")}
        />
      </td>
      <td className="min-w-[22rem] px-1 py-1">
        <textarea
          name="activity"
          rows={1}
          aria-label={`Aktivnost, red ${no}`}
          placeholder={entry ? "" : "Šta je rađeno (Enter sprema, Shift+Enter novi red)"}
          value={values.activity}
          onChange={set("activity")}
          className={cn(cellInput, "field-sizing-content min-h-9 resize-none leading-relaxed")}
        />
      </td>
      {rates.length > 0 && (
        <td className="w-32 whitespace-nowrap px-3 py-2.5 text-right tnum text-slate-700">{amount ? `${formatMoney(amount.minor)} ${amount.currency}` : ""}</td>
      )}
      <td className="w-20 px-2 py-2 text-right">
        <span className="inline-flex items-center gap-1">
          <span className="w-4 text-xs" aria-live="polite">
            {status === "saving" && <span className="text-slate-400">…</span>}
            {status === "saved" && <span className="text-success-700" title="Spremljeno">✓</span>}
            {status === "error" && <span className="text-danger-700" title="Nije spremljeno">!</span>}
          </span>
          {entry ? (
            <ConfirmButton
              label="Obriši"
              tone="danger"
              title="Obrisati red?"
              message={`${formatDate(entry.date)} · ${formatHours(entry.hours)} h. Ovo se ne može poništiti.`}
              confirmLabel="Obriši"
              onConfirm={() => deleteEntryAction(owner, entry.id)}
              onResult={(r) => (r.ok ? router.refresh() : onError(r.error))}
              trigger={(open) => (
                <button
                  type="button"
                  onClick={open}
                  aria-label={`Obriši red ${no}`}
                  className="rounded-md p-1 text-slate-300 opacity-0 transition hover:bg-danger-50 hover:text-danger-600 focus:opacity-100 group-hover:opacity-100"
                >
                  <Icon d="M5 6h10M8.5 6V4.5h3V6M6.5 6l.6 9.5h5.8l.6-9.5" />
                </button>
              )}
            />
          ) : (
            <button
              type="button"
              onClick={save}
              disabled={isBlankNew || pending}
              aria-label="Dodaj red"
              className="rounded-md p-1 text-brand-700 hover:bg-brand-50 disabled:text-slate-300 disabled:hover:bg-transparent"
            >
              <Icon d="M10 5v10M5 10h10" />
            </button>
          )}
        </span>
      </td>
    </tr>
  );
}

function ImportDialog({ owner, ownerName, isOwn, onDone }: { owner: string; ownerName: string; isOwn: boolean; onDone: (month?: string) => void }) {
  const [state, formAction, pending] = useActionState<ImportState, FormData>(importAction, {});
  useOnSuccess(state, () => onDone(state.months?.[state.months.length - 1]));
  const fe = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title="Uvezi sihtericu iz Excela"
        description={isOwn ? undefined : `U sihtericu korisnika ${ownerName}.`}
        pending={pending}
        submitLabel="Uvezi"
        onCancel={() => onDone()}
      >
        <ActionError state={state} />
        <input type="hidden" name="owner" value={owner} />
        <Field
          label="Excel fajl (Record of work)"
          htmlFor="import-file"
          error={fe.file}
          hint="Svaki list (mjesec) iz fajla zamjenjuje taj mjesec u sihterici. Mjeseci kojih nema u fajlu ostaju kakvi jesu."
        >
          <input
            id="import-file"
            name="file"
            type="file"
            required
            data-autofocus
            accept=".xlsx,.xlsm,.xls,.ods,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            aria-invalid={fe.file ? true : undefined}
            className="block w-full text-sm text-slate-600 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-slate-800 hover:file:bg-slate-200"
          />
        </Field>
      </DialogFrame>
    </form>
  );
}

function RateDialog({ rates, today, onDone }: { rates: HourlyRate[]; today: string; onDone: () => void }) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(setRateAction, {});
  const [removeResult, setRemoveResult] = useState<ActionState>({});
  const fe = state.fieldErrors ?? {};
  const current = rateOn(rates, today);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={formAction} className="flex max-h-[inherit] flex-col">
      <DialogFrame
        title="Postavke sihterice"
        description="Satnica važi od dana koji upišeš. Raniji dani ostaju po staroj satnici."
        pending={pending}
        submitLabel="Spremi satnicu"
        onCancel={onDone}
      >
        <ActionError state={state.ok ? removeResult : state} />
        {state.ok && <Alert tone="success">Satnica je spremljena.</Alert>}
        <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
          <Field label="Satnica (po satu)" htmlFor="rate" error={fe.rate}>
            <Input
              id="rate"
              name="rate"
              inputMode="decimal"
              data-autofocus
              defaultValue={current ? formatMoney(current.rateMinor) : ""}
              className="tnum"
              aria-invalid={fe.rate ? true : undefined}
            />
          </Field>
          <Field label="Valuta" htmlFor="currency" error={fe.currency}>
            <Select id="currency" name="currency" defaultValue={current?.currency ?? "KM"}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Važi od" htmlFor="rate-from" error={fe.from} hint="Npr. prvi dan mjeseca od kojeg važi nova satnica.">
          <Input id="rate-from" name="from" type="date" defaultValue={current ? today.slice(0, 8) + "01" : `${today.slice(0, 4)}-01-01`} className="tnum" />
        </Field>
        {rates.length > 0 && (
          <div>
            <p className="mb-1.5 text-[13px] font-medium text-slate-700">Historija satnice</p>
            <ul className="divide-y divide-black/[0.06] rounded-xl border border-black/[0.08]">
              {[...rates].reverse().map((r) => (
                <li key={r.from} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="tnum text-slate-500">od {formatDate(r.from)}</span>
                  <span className="flex-1 font-medium tnum text-slate-900">
                    {formatMoney(r.rateMinor)} {r.currency}/h
                  </span>
                  <ConfirmButton
                    label="Ukloni"
                    tone="danger"
                    title="Ukloniti satnicu?"
                    message={`Satnica od ${formatDate(r.from)} se briše; dani od tada se računaju po prethodnoj satnici, ako postoji.`}
                    confirmLabel="Ukloni"
                    onConfirm={() => removeRateAction(r.from)}
                    onResult={(res) => {
                      setRemoveResult(res);
                      router.refresh();
                    }}
                    trigger={(open) => (
                      <button type="button" onClick={open} className="text-xs font-medium text-danger-700 hover:underline">
                        Ukloni
                      </button>
                    )}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogFrame>
    </form>
  );
}

/** Excel-style sheet tabs, one per month, and a way to open another month. */
function SheetTabs({ owner, months, current }: { owner: string; months: string[]; current: string }) {
  const router = useRouter();
  const [picking, setPicking] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <nav aria-label="Mjeseci (listovi)" className="-mx-4 flex max-w-full gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {[...months].reverse().map((m) => (
          <Link
            key={m}
            href={sheetHref(owner, m)}
            aria-current={m === current ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              m === current ? "border-brand-700 bg-white text-brand-800 shadow-card" : "border-transparent text-slate-600 hover:bg-black/[0.04]",
            )}
          >
            {monthLabel(m)}
          </Link>
        ))}
      </nav>
      {picking ? (
        <input
          type="month"
          autoFocus
          aria-label="Otvori mjesec"
          onChange={(e) => e.target.value && router.push(sheetHref(owner, e.target.value))}
          onBlur={() => setPicking(false)}
          className="h-8 rounded-lg border border-black/[0.1] bg-white px-2 text-sm tnum"
        />
      ) : (
        <button type="button" onClick={() => setPicking(true)} className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50">
          + Mjesec
        </button>
      )}
    </div>
  );
}

export function TimesheetView({ owner, people, isOwn, months, month, periodFrom, entries, rates, totals, allTime, today }: Props) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"import" | "rate" | null>(null);
  const [error, setError] = useState<string>();
  const currentRate = rateOn(rates, today);
  const { to } = monthRange(month);
  const defaultDate = nextDate(entries, month, today);
  const showAmounts = rates.length > 0;

  return (
    <>
      <PageHeader
        title="Timesheet"
        description={isOwn ? "Tvoja sihterica. Klikni u ćeliju i piši kao u Excelu; red se sprema sam kad pređeš dalje." : `Sihterica korisnika ${owner.name}.`}
        actions={
          <>
            {isOwn && (
              <Button onClick={() => setDialog("rate")}>
                <Icon d={COINS} />
                Satnica
              </Button>
            )}
            <Button onClick={() => setDialog("import")}>
              <Icon d={UPLOAD} />
              Uvezi Excel
            </Button>
            {/* A file download, not a page: a plain link, never client-side navigation. */}
            <a href={timesheetExportUrl(owner.id)} download className={buttonClasses("primary", "md")}>
              <Icon d={DOWNLOAD} />
              Preuzmi Excel
            </a>
          </>
        }
      />

      {people && people.length > 1 && (
        <label className="mt-5 flex max-w-sm items-center gap-3 text-sm text-slate-600">
          <span className="shrink-0">Sihterica za</span>
          <Select value={owner.id} onChange={(e) => router.push(sheetHref(e.target.value, month))} aria-label="Korisnik">
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </label>
      )}

      <div className="mt-6">
        <SheetTabs owner={owner.id} months={months} current={month} />
      </div>

      <div className={cn("mt-4 grid grid-cols-2 gap-3", showAmounts ? "lg:grid-cols-4" : "sm:grid-cols-3")}>
        <StatTile label="Sati" note={monthLabel(month)} value={formatHours(totals.hours)} unit="h" />
        {showAmounts && <StatTile label="Iznos" note={monthLabel(month)} value={amountText(totals)} />}
        <StatTile
          label="Ukupno"
          note={allTime.from ? `od ${formatDate(allTime.from)}, svi mjeseci` : "Svi mjeseci"}
          value={showAmounts ? amountText(allTime) : formatHours(allTime.hours)}
          unit={showAmounts ? `· ${formatHours(allTime.hours)} h` : "h"}
        />
        <StatTile
          label="Satnica"
          note={currentRate ? `od ${formatDate(currentRate.from)}` : isOwn ? "Postavi je pod Satnica" : "Nije postavljena"}
          value={currentRate ? formatMoney(currentRate.rateMinor) : "—"}
          unit={currentRate ? `${currentRate.currency}/h` : undefined}
        />
      </div>

      {error && (
        <Alert tone="danger" className="mt-4">
          {error}
        </Alert>
      )}

      <Card className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-black/[0.06] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-slate-900">Record of work · {monthLabel(month)}</h2>
            <p className="mt-0.5 text-xs text-slate-500 tnum">
              {owner.name} · Period : {formatDate(periodFrom)} – {formatDate(to)}
            </p>
          </div>
          <a href={timesheetExportUrl(owner.id, month)} download className="text-xs font-medium text-brand-700 hover:underline">
            Preuzmi samo ovaj mjesec
          </a>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium text-slate-500">
              <tr className="border-b border-slate-200">
                <th scope="col" className="px-3 py-2.5 text-right font-medium">
                  No.
                </th>
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Datum
                </th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">
                  Sati
                </th>
                <th scope="col" className="px-3 py-2.5 font-medium">
                  Aktivnost
                </th>
                {showAmounts && (
                  <th scope="col" className="px-3 py-2.5 text-right font-medium">
                    Iznos
                  </th>
                )}
                <th scope="col">
                  <span className="sr-only">Radnje</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((e, i) => (
                <EntryRow key={e.id} entry={e} no={i + 1} owner={owner.id} rates={rates} month={month} defaultDate={defaultDate} onError={setError} />
              ))}
              <EntryRow key={`new-${month}`} no={entries.length + 1} owner={owner.id} rates={rates} month={month} defaultDate={defaultDate} onError={setError} />
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <td colSpan={2} className="px-3 py-3 pl-5">
                  Total
                </td>
                <td className="px-3 py-3 text-right tnum">{formatHours(totals.hours)}</td>
                <td />
                {showAmounts && <td className="whitespace-nowrap px-3 py-3 text-right tnum">{Object.keys(totals.amounts).length ? amountText(totals) : ""}</td>}
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
      {entries.length === 0 && (
        <p className="mt-3 text-sm text-slate-500">
          Ovaj mjesec je prazan. Upiši prvi red u tabelu, uvezi postojeći Excel{isOwn ? " ili pusti Claude Code da upisuje (Moj profil → Claude Code)" : ""}.
        </p>
      )}

      <Modal open={dialog !== null} onClose={() => setDialog(null)}>
        {dialog === "import" && (
          <ImportDialog
            owner={owner.id}
            ownerName={owner.name}
            isOwn={isOwn}
            onDone={(landed) => {
              setDialog(null);
              if (landed) router.push(sheetHref(owner.id, landed));
            }}
          />
        )}
        {dialog === "rate" && <RateDialog rates={rates} today={today} onDone={() => setDialog(null)} />}
      </Modal>
    </>
  );
}
