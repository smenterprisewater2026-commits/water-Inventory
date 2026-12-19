"use client";

import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Dashboard route error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border-2 border-rose-500/30 bg-card p-6 text-center shadow-xl space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-md">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-base font-black text-foreground">
            Something went wrong (সমস্যা হয়েছে)
          </h2>
          <p className="text-xs text-muted-foreground">
            {error.message || "The page encountered a temporary error. Please retry or reload."}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 pt-2">
          <Button
            onClick={() => reset()}
            className="flex-1 gap-1.5 bg-gradient-to-r from-violet-600 to-purple-600 text-white font-bold"
          >
            <RefreshCw className="h-4 w-4" />
            Try Again (আবার চেষ্টা)
          </Button>
          <Button
            variant="outline"
            onClick={() => window.location.reload()}
            className="flex-1 font-bold"
          >
            Reload App (রিলোড)
          </Button>
        </div>
      </div>
    </div>
  );
}
