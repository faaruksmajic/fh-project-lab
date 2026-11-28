import Image from "next/image";
import logo from "@/assets/logo.png";
import { cn } from "./cn";

/** The full company logo (symbol and "FH PROJECT LAB"), on a transparent background. */
export function Logo({ className, priority }: { className?: string; priority?: boolean }) {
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
