"use client";

import * as React from "react";
import {
  ShieldCheck,
  RefreshCw,
  Download,
  Search,
  Plus,
  Pencil,
  Trash2,
  RotateCcw,
  Truck,
  ChevronDown,
  ChevronUp,
  User,
  Clock,
  Activity,
  Sparkles,
  Filter,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import { getAuditTrail } from "@/modules/audit/audit.service";
import {
  AuditAction,
  AuditEventRecord,
  AuditSummaryStats,
  formatAuditValue,
  formatFieldLabel,
} from "@/modules/audit/audit.types";

const ACTION_STYLE: Record<
  AuditAction,
  {
    label: string;
    badge: string;
    stripe: string;
    iconBg: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  INSERT: {
    label: "Created",
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    stripe: "border-l-emerald-500",
    iconBg: "bg-gradient-to-br from-emerald-500 to-teal-500 text-white",
    icon: Plus,
  },
  UPDATE: {
    label: "Updated",
    badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    stripe: "border-l-sky-500",
    iconBg: "bg-gradient-to-br from-sky-500 to-blue-600 text-white",
    icon: Pencil,
  },
  DELETE: {
    label: "Deleted",
    badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
    stripe: "border-l-rose-500",
    iconBg: "bg-gradient-to-br from-rose-500 to-pink-600 text-white",
    icon: Trash2,
  },
  REVERSAL: {
    label: "Reversed",
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    stripe: "border-l-amber-500",
    iconBg: "bg-gradient-to-br from-amber-500 to-orange-500 text-white",
    icon: RotateCcw,
  },
  DISPATCH: {
    label: "Dispatched",
    badge: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30",
    stripe: "border-l-indigo-500",
    iconBg: "bg-gradient-to-br from-indigo-500 to-purple-600 text-white",
    icon: Truck,
  },
};

const MODULE_PILLS = [
  { id: "ALL", label: "All Modules" },
  { id: "orders", label: "Orders" },
  { id: "customers", label: "Customers" },
  { id: "inventory_balances", label: "Stock" },
  { id: "stock_movements", label: "Movements" },
  { id: "products", label: "SKUs" },
  { id: "customer_payments", label: "Payments" },
  { id: "pos_sales", label: "POS" },
  { id: "expenses", label: "Expenses" },
  { id: "profiles", label: "Staff" },
  { id: "suppliers", label: "Suppliers" },
  { id: "purchases", label: "Purchases" },
];

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function formatFullTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AuditLogsPage() {
  const { addToast } = useToast();
  const [events, setEvents] = React.useState<AuditEventRecord[]>([]);
  const [stats, setStats] = React.useState<AuditSummaryStats>({
    total: 0,
    today: 0,
    inserts: 0,
    updates: 0,
    deletes: 0,
    uniqueActors: 0,
  });
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = React.useState("");
  const [moduleFilter, setModuleFilter] = React.useState("ALL");
  const [actionFilter, setActionFilter] = React.useState<"ALL" | AuditAction>("ALL");
  const [dateFilter, setDateFilter] = React.useState<"ALL" | "TODAY" | "7D" | "30D">("ALL");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  const loadAudit = React.useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await getAuditTrail(250);
      if (!res.success || !res.data) {
        setError(res.error || "Failed to load audit trail.");
        return;
      }
      setEvents(res.data.events);
      setStats(res.data.stats);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load audit trail.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadAudit();
  }, [loadAudit]);

  const filteredEvents = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const todayStr = new Date().toISOString().split("T")[0];

    return events.filter((ev) => {
      if (moduleFilter !== "ALL" && ev.table_name !== moduleFilter) return false;
      if (actionFilter !== "ALL" && ev.action !== actionFilter) return false;

      if (dateFilter === "TODAY" && !ev.created_at.startsWith(todayStr)) return false;
      if (dateFilter === "7D" && now - new Date(ev.created_at).getTime() > 7 * 86400000) return false;
      if (dateFilter === "30D" && now - new Date(ev.created_at).getTime() > 30 * 86400000) return false;

      if (q) {
        const hay = `${ev.summary} ${ev.module_label} ${ev.actor_name} ${ev.action} ${ev.record_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, searchQuery, moduleFilter, actionFilter, dateFilter]);

  const [currentPage, setCurrentPage] = React.useState(1);
  const PAGE_SIZE = 20;

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, moduleFilter, actionFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredEvents.length / PAGE_SIZE));
  const paginatedEvents = React.useMemo(
    () => filteredEvents.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [filteredEvents, currentPage]
  );

  const handleExportCsv = () => {
    if (filteredEvents.length === 0) {
      addToast({ type: "info", title: "Nothing to Export", message: "No audit events match your current filters." });
      return;
    }
    const headers = ["Timestamp", "Action", "Module", "Summary", "Performed By", "Role", "Record ID"];
    const rows = filteredEvents.map((ev) => [
      formatFullTime(ev.created_at),
      ev.action,
      ev.module_label,
      ev.summary.replace(/"/g, '""'),
      ev.actor_name.replace(/"/g, '""'),
      ev.actor_role,
      ev.record_id,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.map((v) => `"${v}"`).join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aquatrack-audit-trail-${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    addToast({ type: "success", title: "CSV Exported", message: `Exported ${filteredEvents.length} audit events.` });
  };

  if (isLoading && events.length === 0) {
    return <LoadingState fullPage message="Loading Audit Trail..." />;
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Uniform Orders-Matched Sky→Blue→Indigo Header */}
      <div className="rounded-2xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white p-3.5 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center shadow-md shrink-0">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                Audit Trail & Activity Log
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/25 text-emerald-300 border border-emerald-400/40">
                <Sparkles className="h-3 w-3" />
                AUTO-TRACKING LIVE
              </span>
            </div>
            <p className="text-xs sm:text-sm text-sky-100/85 mt-0.5">
              Complete history of every order, customer, stock change, payment, expense, and staff action across your business.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={loadAudit}
            disabled={isLoading}
            className="gap-1.5 text-xs font-bold bg-white/10 hover:bg-white/20 text-white border-white/20 hover:text-white cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={handleExportCsv}
            className="gap-1.5 text-xs font-bold bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 text-slate-950 shadow-sm cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* 4 Colorful KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl p-4 bg-gradient-to-br from-indigo-500/15 to-sky-500/10 border border-indigo-500/25 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              Total Events
            </span>
            <Activity className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-black text-foreground mt-1">{stats.total}</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {stats.uniqueActors > 0 ? `${stats.uniqueActors} active user(s)` : "All tracked actions"}
          </div>
        </div>

        <div className="rounded-2xl p-4 bg-gradient-to-br from-cyan-500/15 to-blue-500/10 border border-cyan-500/25 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
              Today&apos;s Activity
            </span>
            <Clock className="h-4 w-4 text-cyan-500" />
          </div>
          <div className="text-2xl font-black text-foreground mt-1">{stats.today}</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">Actions logged today</div>
        </div>

        <div className="rounded-2xl p-4 bg-gradient-to-br from-emerald-500/15 to-teal-500/10 border border-emerald-500/25 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
              Created / Added
            </span>
            <Plus className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-black text-foreground mt-1">{stats.inserts}</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">New records created</div>
        </div>

        <div className="rounded-2xl p-4 bg-gradient-to-br from-amber-500/15 to-rose-500/10 border border-amber-500/25 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Edits & Deletes
            </span>
            <Pencil className="h-4 w-4 text-amber-500" />
          </div>
          <div className="text-2xl font-black text-foreground mt-1">
            {stats.updates + stats.deletes}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {stats.updates} edited • {stats.deletes} deleted
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="rounded-2xl border border-border bg-card p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search orders, customers, stock changes, users..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 text-xs h-9"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(["ALL", "INSERT", "UPDATE", "DELETE"] as const).map((act) => (
              <button
                key={act}
                type="button"
                onClick={() => setActionFilter(act)}
                className={`px-3 h-9 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  actionFilter === act
                    ? act === "INSERT"
                      ? "bg-emerald-600 text-white shadow-xs"
                      : act === "UPDATE"
                      ? "bg-sky-600 text-white shadow-xs"
                      : act === "DELETE"
                      ? "bg-rose-600 text-white shadow-xs"
                      : "bg-indigo-600 text-white shadow-xs"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                }`}
              >
                {act === "ALL" ? "All Actions" : ACTION_STYLE[act].label}
              </button>
            ))}

            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value as "ALL" | "TODAY" | "7D" | "30D")}
              className="h-9 rounded-xl border border-border bg-background px-2.5 text-xs font-bold text-foreground cursor-pointer"
            >
              <option value="ALL">All Time</option>
              <option value="TODAY">Today</option>
              <option value="7D">Last 7 Days</option>
              <option value="30D">Last 30 Days</option>
            </select>
          </div>
        </div>

        {/* Module Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pt-1 border-t border-border/50">
          <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0 mr-1" />
          {MODULE_PILLS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setModuleFilter(m.id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 transition-all cursor-pointer ${
                moduleFilter === m.id
                  ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-xs"
                  : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Activity Timeline */}
      {isLoading ? (
        <LoadingState message="Loading complete audit trail..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadAudit} />
      ) : filteredEvents.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center space-y-2">
          <ShieldCheck className="h-10 w-10 text-muted-foreground/50 mx-auto" />
          <p className="text-sm font-bold text-foreground">No matching activity found</p>
          <p className="text-xs text-muted-foreground">
            All new orders, customer edits, stock updates, payments, and staff changes are automatically logged here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {paginatedEvents.map((ev) => {
            const st = ACTION_STYLE[ev.action] || ACTION_STYLE.UPDATE;
            const Icon = st.icon;
            const isExpanded = expandedId === ev.id;
            const snapshot = ev.new_data || ev.old_data;

            return (
              <div
                key={ev.id}
                className={`rounded-2xl border border-border border-l-4 ${st.stripe} bg-card shadow-xs hover:shadow-md transition-all overflow-hidden`}
              >
                <div className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className={`h-9 w-9 rounded-xl ${st.iconBg} flex items-center justify-center shrink-0 shadow-xs`}
                    >
                      <Icon className="h-4 w-4 stroke-[2.5]" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${st.badge}`}
                        >
                          {st.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-muted text-foreground">
                          {ev.module_label}
                        </span>
                        {ev.changed_fields.length > 0 && (
                          <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
                            • {ev.changed_fields.length} field(s) changed
                          </span>
                        )}
                      </div>

                      <p className="text-xs sm:text-sm font-bold text-foreground break-words">
                        {ev.summary}
                      </p>

                      <div className="flex items-center gap-3 text-[11px] text-muted-foreground flex-wrap">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <User className="h-3 w-3 text-indigo-500" />
                          {ev.actor_name}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-sky-500" />
                          {formatRelativeTime(ev.created_at)} • {formatFullTime(ev.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : ev.id)}
                    className="self-start sm:self-center shrink-0 px-3 py-1.5 rounded-xl border border-border bg-muted/40 hover:bg-muted text-xs font-bold text-foreground flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <span>{isExpanded ? "Hide Details" : "View Details"}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>

                {isExpanded && (
                  <div className="border-t border-border bg-muted/25 p-3.5 sm:p-4 space-y-3">
                    {ev.changed_fields.length > 0 ? (
                      <div className="overflow-x-auto rounded-xl border border-border bg-card">
                        <table className="w-full text-xs">
                          <thead className="bg-muted/60 text-muted-foreground">
                            <tr>
                              <th className="text-left py-2 px-3 font-bold">Field</th>
                              <th className="text-left py-2 px-3 font-bold">Before</th>
                              <th className="text-left py-2 px-3 font-bold">After</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {ev.changed_fields.map((d) => (
                              <tr key={d.field}>
                                <td className="py-2 px-3 font-bold text-foreground">{d.label}</td>
                                <td className="py-2 px-3 text-rose-600 dark:text-rose-400">
                                  {d.before}
                                </td>
                                <td className="py-2 px-3 text-emerald-600 dark:text-emerald-400 font-semibold">
                                  {d.after}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : snapshot ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {Object.entries(snapshot)
                          .filter(([k]) => !["id", "idempotency_key", "login_pin"].includes(k))
                          .slice(0, 12)
                          .map(([k, v]) => (
                            <div
                              key={k}
                              className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="text-muted-foreground block font-semibold">
                                {formatFieldLabel(k)}
                              </span>
                              <span className="text-foreground font-bold break-words">
                                {formatAuditValue(v)}
                              </span>
                            </div>
                          ))}
                      </div>
                    ) : null}

                    <div className="text-[10px] font-mono text-muted-foreground">
                      Record ID: {ev.record_id} • Table: public.{ev.table_name}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {filteredEvents.length > PAGE_SIZE && (
            <div className="pt-2">
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filteredEvents.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
