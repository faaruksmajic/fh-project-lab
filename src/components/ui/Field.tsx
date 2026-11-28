import type {
  InputHTMLAttributes,
  LabelHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "./cn";

const control =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 md:text-sm " +
  "placeholder:text-slate-400 transition-[border-color,box-shadow] hover:border-slate-400 " +
  "focus:border-brand-500 focus:outline-none focus:ring-[3px] focus:ring-brand-500/20 " +
  "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 " +
  "aria-invalid:border-danger-600 aria-invalid:focus:ring-danger-600/20";

// `:read-only` also matches <select>, so the read-only look is limited to text controls.
const readOnly = "read-only:bg-slate-50 read-only:text-slate-500 read-only:hover:border-slate-300";

export const inputClasses = cn(control, readOnly, "h-10");
export const selectClasses = cn(control, "select-chevron h-10 cursor-pointer appearance-none pr-9");
export const textareaClasses = cn(control, readOnly, "min-h-10 py-2 leading-relaxed");

export function Label({ className, children, ...rest }: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label className={cn("mb-1.5 block text-[13px] font-medium text-slate-700", className)} {...rest}>
      {children}
    </label>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inputClasses, className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(selectClasses, className)} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(textareaClasses, className)} {...rest} />;
}

/** Inline validation message under a control; renders nothing without a message. */
export function FieldError({ id, message }: { id?: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="mt-1.5 text-xs text-danger-700">
      {message}
    </p>
  );
}

export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mt-1.5 text-xs leading-relaxed text-slate-500", className)}>{children}</p>;
}

interface FieldProps {
  label: ReactNode;
  htmlFor: string;
  error?: string;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Label + control + hint/error in the standard vertical rhythm. */
export function Field({ label, htmlFor, error, hint, className, children }: FieldProps) {
  return (
    <div className={cn("min-w-0", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      <FieldError id={`${htmlFor}-error`} message={error} />
      {hint && !error && <Hint>{hint}</Hint>}
    </div>
  );
}

interface ChoiceProps extends InputHTMLAttributes<HTMLInputElement> {
  label: ReactNode;
}

/** A radio or checkbox with its label as one click target. */
export function Choice({ label, className, type = "radio", ...rest }: ChoiceProps) {
  return (
    <label className={cn("inline-flex cursor-pointer items-center gap-2 text-sm text-slate-800", className)}>
      <input type={type} className="size-4 shrink-0 cursor-pointer" {...rest} />
      {label}
    </label>
  );
}
