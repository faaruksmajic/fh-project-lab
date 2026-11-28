"use client";

import Link from "next/link";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type ButtonVariant, buttonClasses } from "./Button";
import { cn } from "./cn";

interface MenuProps {
  /** Accessible name of the trigger, e.g. "Više radnji". */
  label: string;
  /** What the trigger shows: an icon, a badge. */
  trigger: ReactNode;
  triggerClassName?: string;
  /** The button variant the trigger looks like (kept on the element as data-variant). */
  triggerVariant?: string;
  /** Panel width as a Tailwind class. */
  widthClassName?: string;
  onOpen?: () => void;
  /** `top` opens the panel above the trigger, aligned to its left edge (for a sidebar footer). */
  placement?: "bottom" | "top";
  children: (close: () => void) => ReactNode;
}

/**
 * A button that opens a small panel of actions under it. The panel is portaled
 * to <body> with fixed positioning, so a card with overflow-hidden (the page
 * header) cannot clip it and its styles do not leak in.
 */
export function Menu({ label, trigger, triggerClassName, triggerVariant, widthClassName = "w-56", onOpen, placement = "bottom", children }: MenuProps) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left?: number; right?: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const open = pos !== null;
  const close = () => setPos(null);

  const toggle = () => {
    if (open) return close();
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos(
      placement === "top"
        ? { bottom: window.innerHeight - rect.top + 6, left: Math.max(8, rect.left) }
        : { top: rect.bottom + 6, right: Math.max(8, window.innerWidth - rect.right) },
    );
    onOpen?.();
  };

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !triggerRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      triggerRef.current?.focus();
    };
    // The panel is fixed, so it would drift away from its trigger on scroll.
    const onMove = (e: Event) => {
      if (!panelRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="true"
        data-variant={triggerVariant}
        onClick={toggle}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={pos}
            className={cn(
              "fixed z-50 max-w-[calc(100vw-1rem)] rounded-xl bg-white/90 p-1 text-slate-900 shadow-pop backdrop-blur-xl backdrop-saturate-150",
              widthClassName,
            )}
          >
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}

const itemClasses = (tone?: "danger") =>
  cn(
    "flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors",
    tone === "danger" ? "text-danger-700 hover:bg-danger-50" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
  );

/**
 * A menu action; clicking it closes the menu. `keepOpen` is for an item that
 * opens a ConfirmButton dialog, which lives inside the menu and would vanish with it.
 */
export function MenuItem({ tone, keepOpen, className, ...rest }: ComponentProps<"button"> & { tone?: "danger"; keepOpen?: boolean }) {
  return <button type="button" data-menu-close={keepOpen ? undefined : ""} className={cn(itemClasses(tone), className)} {...rest} />;
}

export function MenuLink({ className, ...rest }: ComponentProps<typeof Link>) {
  return <Link data-menu-close className={cn(itemClasses(), className)} {...rest} />;
}

/** "⋯" button with a menu of the rarer and destructive actions. */
export function MoreMenu({ variant = "secondary", children }: { variant?: ButtonVariant; children: ReactNode }) {
  return (
    <Menu
      label="Više radnji"
      triggerVariant={variant}
      triggerClassName={buttonClasses(variant, "icon")}
      trigger={
        <svg viewBox="0 0 20 20" className="size-5" fill="currentColor" aria-hidden="true">
          <circle cx="4" cy="10" r="1.75" />
          <circle cx="10" cy="10" r="1.75" />
          <circle cx="16" cy="10" r="1.75" />
        </svg>
      }
    >
      {(close) => (
        // Items that open a confirm dialog live inside the menu, so only plain items close it.
        <div className="flex flex-col" onClick={(e) => (e.target as HTMLElement).closest("[data-menu-close]") && close()}>
          {children}
        </div>
      )}
    </Menu>
  );
}
