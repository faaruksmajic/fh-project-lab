import Image from "next/image";
import mark from "@/assets/logo-mark.png";
import { cn } from "./cn";

/**
 * The company logo. An image uploaded in Podešavanje firme (`src`) wins;
 * otherwise the FH mark with the name set beside it, so the lockup stays sharp
 * at sidebar size (the full stacked logo only reads at print size, on invoices).
 * `className` sets the height of the mark.
 */
export function Logo({ className, priority, src }: { className?: string; priority?: boolean; src?: string }) {
  if (src) {
    // An uploaded image of unknown size, served by /api/logo; next/image would need its dimensions.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="FH Project Lab" className={cn("h-10 w-auto max-w-[180px] object-contain object-left", className)} />;
  }
  return (
    <span className="inline-flex items-center gap-2.5">
      <Image src={mark} alt="" priority={priority} className={cn("h-10 w-auto", className)} sizes="64px" />
      <span className="whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em] text-slate-800">FH Project Lab</span>
    </span>
  );
}
