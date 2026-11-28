import { STAMPS, type StampKey } from "@/assets/pecati";
import { buttonClasses } from "./ui/Button";
import { Card, CardHeader } from "./ui/Card";

/** Pečat i potpis: transparent PNGs to download and place on documents. */
export function StampsCard() {
  return (
    <Card className="print:hidden">
      <CardHeader title="Pečat i potpis" description="PNG s prozirnom pozadinom, spreman za ubacivanje u PDF ili Word." />
      <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
        {(Object.keys(STAMPS) as StampKey[]).map((key) => (
          <figure key={key} className="flex flex-col items-center gap-3 rounded-md border border-slate-200 p-4">
            {/* Plain img: the file comes from an authenticated route, not the image optimizer. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/pecati/${key}`} alt={STAMPS[key].label} className="h-32 w-auto object-contain" />
            <figcaption className="text-sm font-medium text-slate-900">{STAMPS[key].label}</figcaption>
            <a
              href={`/api/pecati/${key}?download=1`}
              download={STAMPS[key].downloadName}
              className={buttonClasses()}
            >
              Preuzmi PNG
            </a>
          </figure>
        ))}
      </div>
    </Card>
  );
}
