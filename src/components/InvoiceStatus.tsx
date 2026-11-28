"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import type { ActionState } from "@/app/actionState";
import { setBfAction, setFiscalScanAction, setHandedOverAction, setPartnerAction, setPaymentAction } from "@/app/fakture/actions";
import { formatMoney } from "@/domain/money";
import type { Partner } from "@/domain/partners";
import type { InvoiceState, PaymentStatus } from "@/domain/types";
import { ActionError } from "./ActionError";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";
import { cn } from "./ui/cn";
import { Input, Label, Select } from "./ui/Field";

interface Props {
  id: string;
  state: InvoiceState;
  paymentStatus: PaymentStatus;
  /** Off when payment tracking is switched off in Postavke. */
  showPayment: boolean;
  /** Off when the Predaja klijentu switch in Postavke is off. */
  showHandedOver: boolean;
  bf: string;
  fiscalScan: boolean;
  handedOver: boolean;
  /** Imported history never carried a BF, so its absence is not flagged. */
  imported: boolean;
  /** Obračun partners the invoice can be assigned to. */
  partners: Partner[];
  partnerId?: string;
  /** BAM amount that lands on the partner's card. */
  amountBam: number;
}

function Step({ done, label, hint }: { done: boolean; label: string; hint?: string }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border",
          done ? "border-success-600 bg-success-600 text-white" : "border-slate-300 bg-white",
        )}
      >
        {done && (
          <svg viewBox="0 0 20 20" className="size-3" fill="none" stroke="currentColor" strokeWidth="3">
            <path d="M5 10.5l3 3 7-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className="min-w-0">
        <span className={cn("block text-sm font-medium", done ? "text-slate-900" : "text-slate-500")}>
          {label}
          <span className="sr-only">{done ? " (urađeno)" : " (nije još)"}</span>
        </span>
        {hint && <span className="block text-xs text-slate-500">{hint}</span>}
      </span>
    </li>
  );
}

const PAYMENT_OPTIONS: PaymentStatus[] = ["Nije plaćena", "Plaćena"];

/** Where the invoice stands: issued/sent steps, payment as a two-way switch, and the BF number. */
export function InvoiceStatus({
  id,
  state,
  paymentStatus,
  showPayment,
  showHandedOver,
  bf,
  fiscalScan,
  handedOver,
  imported,
  partners,
  partnerId,
  amountBam,
}: Props) {
  const [result, setResult] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();
  const [bfState, bfAction, bfPending] = useActionState(setBfAction.bind(null, id), {});
  const [bfValue, setBfValue] = useState(bf);
  const [scanResult, setScanResult] = useState<ActionState>({});
  const [scanPending, startScanTransition] = useTransition();
  const [handResult, setHandResult] = useState<ActionState>({});
  const [handPending, startHandTransition] = useTransition();
  const storno = state === "Stornirana";
  const [partnerResult, setPartnerResult] = useState<ActionState>({});
  const [partnerPending, startPartnerTransition] = useTransition();
  const partner = partners.find((p) => p.id === partnerId);

  const setPartner = (value: string) => startPartnerTransition(async () => setPartnerResult(await setPartnerAction(id, value)));

  const setHanded = (value: boolean) =>
    startHandTransition(async () => setHandResult(await setHandedOverAction(id, value)));

  const setScan = (value: boolean) =>
    startScanTransition(async () => setScanResult(await setFiscalScanAction(id, value)));

  const setPayment = (status: PaymentStatus) => {
    if (status === paymentStatus) return;
    startTransition(async () => setResult(await setPaymentAction(id, status)));
  };

  return (
    <Card className="divide-y divide-slate-100">
      <section aria-labelledby="status-heading" className="px-5 py-4">
        <h2 id="status-heading" className="text-xs font-medium tracking-wide text-slate-500 uppercase">
          Status
        </h2>
        {storno ? (
          <p className="mt-3 text-sm text-slate-700">
            <span className="font-medium text-danger-700">Stornirana.</span> Broj ostaje potrošen; faktura ne ulazi u zbirove.
          </p>
        ) : (
          <ol className="mt-3 space-y-3">
            <Step done label="Izdata" hint={state === "Izdata" ? "Može se još mijenjati." : undefined} />
            <Step done={state === "Poslana"} label="Poslana" hint={state === "Poslana" ? "Zaključana; jedina izmjena je storno." : "Označi kad je pošalješ klijentu."} />
            {!imported && (
              <Step
                done={Boolean(bf.trim())}
                label={bf.trim() ? `BF unesen: ${bf}` : "BF nije unesen"}
                hint={bf.trim() ? undefined : "Upiši broj fiskalnog računa ispod."}
              />
            )}
          </ol>
        )}
      </section>

      {!storno && showPayment && (
        <section aria-labelledby="payment-heading" className="px-5 py-4">
          <h2 id="payment-heading" className="text-xs font-medium tracking-wide text-slate-500 uppercase">
            Plaćanje
          </h2>
          <div role="radiogroup" aria-labelledby="payment-heading" className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            {PAYMENT_OPTIONS.map((option) => {
              const active = option === paymentStatus;
              return (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={pending}
                  onClick={() => setPayment(option)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60",
                    active
                      ? option === "Plaćena"
                        ? "bg-white text-success-700 shadow-sm"
                        : "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500 hover:text-slate-800",
                  )}
                >
                  {option}
                </button>
              );
            })}
          </div>
          <ActionError state={result} />
        </section>
      )}

      <section className="px-5 py-4">
        <form action={bfAction}>
          <Label htmlFor="bf">BF (broj fiskalnog računa)</Label>
          <div className="flex gap-2">
            <Input id="bf" name="bf" value={bfValue} onChange={(e) => setBfValue(e.target.value)} className="tnum" placeholder="npr. 12345" />
            <Button type="submit" variant="secondary" pending={bfPending} disabled={bfValue === bf && !bfState.ok}>
              {bfPending ? "Spremam…" : "Sačuvaj BF"}
            </Button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">Samo u evidenciji; ne štampa se na PDF-u.</p>
          <ActionError state={bfState} />
          {bfState.ok && !bfState.error && (
            <p className="mt-1 text-xs font-medium text-success-700" role="status">
              BF sačuvan.
            </p>
          )}
        </form>
        <label className="mt-4 flex cursor-pointer items-start gap-2 text-sm text-slate-800">
          <input
            type="checkbox"
            className="mt-0.5 size-4 shrink-0 cursor-pointer"
            checked={fiscalScan}
            disabled={scanPending}
            onChange={(e) => setScan(e.target.checked)}
          />
          <span>
            Sken sa fiskalnim je na Google Driveu
            <span className="block text-xs text-slate-500">Faktura skenirana zajedno s fiskalnim računom.</span>
          </span>
        </label>
        <ActionError state={scanResult} />
        {showHandedOver && (
          <>
            <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm text-slate-800">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 cursor-pointer"
                checked={handedOver}
                disabled={handPending}
                onChange={(e) => setHanded(e.target.checked)}
              />
              <span>
                Predata klijentu s fiskalnim
                <span className="block text-xs text-slate-500">Faktura i fiskalni račun su kod klijenta.</span>
              </span>
            </label>
            <ActionError state={handResult} />
          </>
        )}
      </section>

      {(partners.length > 0 || partner) && (
        <section className="px-5 py-4">
          <Label htmlFor="partner">Obračun</Label>
          <Select id="partner" value={partnerId ?? ""} disabled={partnerPending} onChange={(e) => setPartner(e.target.value)}>
            <option value="">Nije dodijeljena</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
          <p className="mt-1.5 text-xs text-slate-500">
            {!partner ? (
              "Čija je faktura: iznos u BAM ide na karticu partnera kao uplata."
            ) : storno ? (
              "Stornirana faktura ne ulazi u obračun."
            ) : (
              <>
                Na kartici{" "}
                <Link href={`/obracun/${partner.id}`} className="font-medium text-brand-700 underline underline-offset-2">
                  {partner.name}
                </Link>{" "}
                kao uplata od {formatMoney(amountBam)} BAM: toliko novca firma drži za partnera.
              </>
            )}
          </p>
          <ActionError state={partnerResult} />
        </section>
      )}
    </Card>
  );
}
