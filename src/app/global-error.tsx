"use client";

import * as React from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Global app error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="min-h-screen flex items-center justify-center bg-slate-50 p-4 font-sans">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-lg space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            App Reload Required (অ্যাপ রিলোড প্রয়োজন)
          </h2>
          <p className="text-xs text-slate-600">
            A new update or network interruption paused this screen. Tap below to continue.
          </p>
          <div className="flex gap-2 justify-center">
            <button
              type="button"
              onClick={() => reset()}
              className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold cursor-pointer"
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl border border-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
