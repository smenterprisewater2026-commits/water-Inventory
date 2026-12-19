import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      type = "text",
      label,
      error,
      helperText,
      leftIcon,
      rightIcon,
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;

    return (
      <div className="w-full space-y-1">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-[11px] font-black uppercase tracking-wider text-blue-900 dark:text-sky-200"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <div className="pointer-events-none absolute left-3 flex items-center text-sky-600 dark:text-sky-400">
              {leftIcon}
            </div>
          )}
          <input
            id={inputId}
            type={type}
            ref={ref}
            aria-invalid={Boolean(error)}
            inputMode={props.inputMode || (type === "number" ? "decimal" : undefined)}
            className={cn(
              "flex min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 w-full rounded-xl border-2 border-sky-300/90 dark:border-sky-600/60 bg-white dark:bg-slate-950 px-3.5 py-2 text-[16px] sm:text-sm font-bold text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:font-normal focus-visible:outline-none focus-visible:border-blue-600 focus-visible:ring-4 focus-visible:ring-sky-500/25 disabled:cursor-not-allowed disabled:opacity-50 transition-all shadow-sm",
              leftIcon && "pl-9",
              rightIcon && "pr-9",
              error && "border-rose-500 ring-2 ring-rose-500/25 bg-rose-50 dark:bg-rose-950/40 focus-visible:border-rose-600 focus-visible:ring-rose-500/30",
              className
            )}
            {...props}
          />
          {rightIcon && (
            <div className="absolute right-3 flex items-center text-sky-600">
              {rightIcon}
            </div>
          )}
        </div>
        {error && <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}
        {helperText && !error && (
          <p className="text-[11px] font-semibold text-blue-800/75 dark:text-sky-300/80">{helperText}</p>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";
