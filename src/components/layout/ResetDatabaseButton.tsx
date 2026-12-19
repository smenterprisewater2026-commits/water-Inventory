"use client";

import * as React from "react";
import { RotateCcw, AlertTriangle } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useAppSession } from "@/components/providers/AppSessionProvider";
import { resetDatabaseToZero } from "@/modules/settings/reset-database.service";

interface ResetDatabaseButtonProps {
  collapsed?: boolean;
  onBeforeOpen?: () => void;
  className?: string;
}

export function ResetDatabaseButton({
  collapsed = false,
  onBeforeOpen,
  className = "",
}: ResetDatabaseButtonProps) {
  const { user } = useAppSession();
  const { addToast } = useToast();
  const [isOpen, setIsOpen] = React.useState(false);
  const [confirmText, setConfirmText] = React.useState("");
  const [isResetting, setIsResetting] = React.useState(false);

  if (user.role !== "owner") {
    return null;
  }

  const canConfirm = confirmText.trim().toUpperCase() === "RESET";

  const handleOpen = () => {
    onBeforeOpen?.();
    setConfirmText("");
    setIsOpen(true);
  };

  const handleReset = async () => {
    if (!canConfirm || isResetting) return;
    setIsResetting(true);
    try {
      const res = await resetDatabaseToZero();
      if (!res.success) {
        addToast({
          type: "error",
          title: "Reset Failed",
          message: res.error || "Could not reset database.",
        });
        return;
      }

      // Clear local UI caches so zeroed counts show immediately
      if (typeof window !== "undefined") {
        Object.keys(localStorage)
          .filter((k) => k.startsWith("aquatrack_"))
          .forEach((k) => localStorage.removeItem(k));
      }

      addToast({
        type: "success",
        title: "Database Reset Complete",
        message: "All stock, staff, customers, orders, and ledger records have been reset to zero.",
      });
      setIsOpen(false);
      window.location.assign("/dashboard");
    } catch (err: unknown) {
      addToast({
        type: "error",
        title: "Reset Failed",
        message: err instanceof Error ? err.message : "Network error while resetting database.",
      });
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        title="Reset Database to Zero (keeps Owner & Catalog SKUs)"
        className={`flex items-center gap-2 rounded-lg text-xs font-bold text-rose-400 hover:text-rose-200 hover:bg-rose-500/15 border border-rose-500/25 transition-colors cursor-pointer ${
          collapsed ? "h-8 w-8 justify-center p-0" : "px-2.5 py-2 w-full justify-center"
        } ${className}`}
      >
        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
        {!collapsed && <span>Reset Database</span>}
      </button>

      <Dialog
        isOpen={isOpen}
        onClose={() => !isResetting && setIsOpen(false)}
        className="max-w-md"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-rose-500/15 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-foreground">
                Reset Database to Zero?
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Start completely fresh from zero. This action cannot be undone.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3 text-xs space-y-1.5">
            <p className="font-bold text-rose-700 dark:text-rose-300">
              Will be reset to 0 / deleted:
            </p>
            <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
              <li>All Staff accounts & sign-ins</li>
              <li>All Customers & Suppliers</li>
              <li>All Orders, Deliveries, Invoices & Payments</li>
              <li>All Stock quantities & Asset Value (set to 0 / ₹0)</li>
              <li>All POS sales, Expenses, Salaries & Ledger entries</li>
            </ul>
            <p className="font-bold text-emerald-700 dark:text-emerald-300 pt-1">
              Kept safely: Owner login, Business Settings, and Product Catalog SKUs.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-foreground">
              Type <span className="font-mono text-rose-600">RESET</span> to confirm:
            </label>
            <Input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="RESET"
              className="text-xs font-mono uppercase"
              disabled={isResetting}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsOpen(false)}
              disabled={isResetting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleReset}
              disabled={!canConfirm || isResetting}
              className="bg-rose-600 hover:bg-rose-700 text-white font-bold gap-1.5"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${isResetting ? "animate-spin" : ""}`} />
              {isResetting ? "Resetting..." : "Reset Everything to Zero"}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
