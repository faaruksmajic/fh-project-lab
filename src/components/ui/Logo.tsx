import Image from "next/image";
import logo from "@/assets/logo.png";
import { cn } from "./cn";

/** The company logo: the one uploaded in Podešavanje firme (`src`), else the bundled placeholder. */
export function Logo({ className, priority, src }: { className?: string; priority?: boolean; src?: string }) {
  if (src) {
    // An uploaded image of unknown size, served by /api/logo; next/image would need its dimensions.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="FH Project Lab" className={cn("h-10 w-auto max-w-[180px] object-contain object-left", className)} />;
  }
  return (
    <Image
      src={logo}
      alt="FH Project Lab"
      priority={priority}
      className={cn("h-10 w-auto", className)}
      sizes="160px"
    />
  );
}
