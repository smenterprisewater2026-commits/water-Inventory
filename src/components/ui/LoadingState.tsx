import * as React from "react";
import { cn } from "@/lib/utils";
import { Loader2, Droplets } from "lucide-react";

export function LoadingSpinner({
  className,
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const sizes = {
    sm: "h-4 w-4",
    md: "h-6 w-6",
    lg: "h-10 w-10",
  };

  return (
    <Loader2
      className={cn("animate-spin text-sky-600 dark:text-sky-400", sizes[size], className)}
    />
  );
}

export function LoadingState({
  message = "Loading data...",
  subtitle = "তথ্য লোড হচ্ছে, অনুগ্রহ করে একটু অপেক্ষা করুন",
  fullPage = false,
  className,
}: {
  message?: string;
  subtitle?: string;
  fullPage?: boolean;
  className?: string;
}) {
  if (fullPage) {
    return (
      <div
        className={cn(
          "flex min-h-[58vh] flex-col items-center justify-center px-4 py-10 text-center space-y-5",
          className
        )}
        aria-busy="true"
        aria-live="polite"
      >
        {/* Branded glowing spinner badge matching Orders theme */}
        <div className="relative flex h-16 w-16 items-center justify-center">
          <div className="absolute inset-0 rounded-2xl bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 opacity-20 blur-md animate-pulse" />
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-sky-500 via-blue-600 to-indigo-600 text-white shadow-lg shadow-blue-500/30">
            <Droplets className="h-7 w-7 animate-bounce" />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-center gap-2">
            <LoadingSpinner size="sm" />
            <p className="text-sm font-black text-slate-900 dark:text-white tracking-tight">
              {message}
            </p>
          </div>
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            {subtitle}
          </p>
        </div>

        {/* Clean shimmering skeleton preview so layout feels instant */}
        <div className="w-full max-w-md space-y-2.5 pt-2">
          <div className="grid grid-cols-4 gap-2">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-14 rounded-2xl bg-white/90 dark:bg-slate-800/80 border border-sky-100 dark:border-slate-700 animate-pulse shadow-xs"
              />
            ))}
          </div>
          <div className="h-24 rounded-2xl bg-white/90 dark:bg-slate-800/80 border border-sky-100 dark:border-slate-700 animate-pulse shadow-xs" />
          <div className="h-20 rounded-2xl bg-white/75 dark:bg-slate-800/60 border border-sky-100 dark:border-slate-700 animate-pulse shadow-xs" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center p-10 text-center space-y-2",
        className
      )}
      aria-busy="true"
    >
      <LoadingSpinner size="lg" />
      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">{message}</p>
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{subtitle}</p>
    </div>
  );
}

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-xl bg-sky-100/70 dark:bg-slate-800", className)}
      {...props}
    />
  );
}
