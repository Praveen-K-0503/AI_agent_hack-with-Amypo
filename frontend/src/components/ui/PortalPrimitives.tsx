import type React from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

export function formatApiError(err: unknown, fallback: string): string {
  const anyErr = err as { response?: { data?: { detail?: string } }; message?: string };
  return anyErr?.response?.data?.detail || anyErr?.message || fallback;
}

export function StatusBanner({
  banner,
  onClose,
}: {
  banner: { type: "success" | "error"; text: string } | null;
  onClose: () => void;
}) {
  if (!banner) return null;
  const ok = banner.type === "success";
  return (
    <div
      className="animate-scale-in flex items-start justify-between gap-3 px-4 py-3 rounded-lg text-[13px] mb-5"
      style={{
        background: ok ? "#E3F4ED" : "#FBEAEA",
        border: `1px solid ${ok ? "#B7DEC9" : "#EBC2C2"}`,
        color: ok ? "#0B5D40" : "#962626",
      }}
    >
      <div className="flex items-start gap-2">
        {ok ? (
          <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" />
        ) : (
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
        )}
        <span>{banner.text}</span>
      </div>
      <button onClick={onClose} aria-label="Dismiss message" className="opacity-70 hover:opacity-100">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-dashed border-[#DDD6C8] bg-[#FAF8F4] px-6 py-8 text-center">
      <p className="text-[14px] font-semibold text-[#122620]">{title}</p>
      <p className="text-[12.5px] text-[#5C6E68] mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Card({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`bg-white border border-[#DDD6C8] rounded-xl p-5 shadow-sm ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            {title && <h2 className="text-[15px] font-semibold text-[#122620]">{title}</h2>}
            {subtitle && <p className="text-[12px] text-[#5C6E68] mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function SkeletonCard({ rows = 3 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#DDD6C8] rounded-xl p-5 shadow-sm space-y-3" aria-busy="true">
      <div className="skeleton h-4 w-40" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-3 w-full" style={{ width: `${92 - i * 11}%` }} />
      ))}
    </div>
  );
}

export interface SubTabOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

export function WorkspaceSubNav<T extends string>({
  tabs,
  activeTab,
  onSelect,
}: {
  tabs: SubTabOption<T>[];
  activeTab: T;
  onSelect: (tab: T) => void;
}) {
  if (tabs.length <= 1) return null;
  return (
    <div
      className="flex flex-wrap items-center gap-1.5 pb-4 mb-5 border-b border-[#DDD6C8]"
      role="tablist"
      aria-label="Workspace sections"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(tab.id)}
            className="nav-pill inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px]"
            style={{
              background: active ? "#122620" : "#FFFFFF",
              color: active ? "#F4F1EA" : "#3E524C",
              border: `1px solid ${active ? "#122620" : "#DDD6C8"}`,
              fontWeight: active ? 600 : 500,
            }}
          >
            {Icon && <Icon className="w-3.5 h-3.5 flex-shrink-0" />}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
}
