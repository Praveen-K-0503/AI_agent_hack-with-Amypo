import type { ReactNode } from "react";
import { Activity, Users, Bot, Layers, ShieldCheck } from "lucide-react";

export type AdminTabId = "monitor" | "people" | "agents" | "models" | "security";

interface AdminShellProps {
  activeTab: AdminTabId;
  onNavigate: (tab: AdminTabId) => void;
  availableTabs: AdminTabId[];
  systemHealthy: boolean;
  pendingCount: number;
  children: ReactNode;
}

const ADMIN_NAV: { id: AdminTabId; label: string; group: string; icon: typeof Activity }[] = [
  { id: "monitor",  label: "Monitor",  group: "Operations", icon: Activity },
  { id: "people",   label: "People",   group: "Operations", icon: Users },
  { id: "agents",   label: "Agents",   group: "Controls",   icon: Bot },
  { id: "models",   label: "Models",   group: "Controls",   icon: Layers },
  { id: "security", label: "Security", group: "Controls",   icon: ShieldCheck },
];

export function AdminShell({
  activeTab,
  onNavigate,
  availableTabs,
  systemHealthy,
  pendingCount,
  children,
}: AdminShellProps) {
  const items = ADMIN_NAV.filter((item) => availableTabs.includes(item.id));
  const groups = ["Operations", "Controls"] as const;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* ── Persistent Left Admin Rail ─────────────────────────────── */}
        <aside className="w-full lg:w-[216px] flex-shrink-0 lg:sticky lg:top-[84px]">
          <div className="bg-white rounded-xl border border-[#DDD6C8] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#ECE8E1] flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.09em] text-[#5E706A]">
                Admin Console
              </span>
              <span
                className={`w-2 h-2 rounded-full ${systemHealthy ? "bg-[#0F6B5B] pulse-live" : "bg-[#B45F06]"}`}
                title={systemHealthy ? "All services healthy" : "Degraded"}
              />
            </div>

            {/* Desktop vertical rail */}
            <nav className="hidden lg:block p-2 space-y-4" aria-label="Admin console navigation">
              {groups.map((group) => {
                const groupItems = items.filter((i) => i.group === group);
                if (groupItems.length === 0) return null;
                return (
                  <div key={group} className="space-y-0.5">
                    <div className="px-2.5 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#83918B]">
                      {group}
                    </div>
                    {groupItems.map((item) => {
                      const active = activeTab === item.id;
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          onClick={() => onNavigate(item.id)}
                          className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-[13px] transition-all duration-150 ${
                            active
                              ? "bg-[#122620] text-[#F4F1EA] font-semibold shadow-xs"
                              : "text-[#3E524C] hover:bg-[#F4F1EA] hover:text-[#122620] font-medium"
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="w-4 h-4 flex-shrink-0" strokeWidth={active ? 2 : 1.75} />
                            <span>{item.label}</span>
                          </span>
                          {item.id === "monitor" && pendingCount > 0 && (
                            <span
                              className={`text-[10.5px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                                active ? "bg-[#0F6B5B] text-white" : "bg-[#FEF3E2] text-[#8A4704]"
                              }`}
                            >
                              {pendingCount}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>

            {/* Mobile horizontal strip */}
            <nav className="lg:hidden flex overflow-x-auto gap-1 p-2" aria-label="Admin console navigation mobile">
              {items.map((item) => {
                const active = activeTab === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => onNavigate(item.id)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12.5px] whitespace-nowrap transition-colors ${
                      active
                        ? "bg-[#122620] text-[#F4F1EA] font-semibold"
                        : "text-[#3E524C] hover:bg-[#F4F1EA] font-medium"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="hidden lg:flex items-center justify-between px-4 py-2.5 border-t border-[#ECE8E1] bg-[#FAF8F4] text-[11px] text-[#5E706A]">
              <span>System</span>
              <span className="font-semibold" style={{ color: systemHealthy ? "#0B5D40" : "#8A4704" }}>
                {systemHealthy ? "Operational" : "Reconnecting"}
              </span>
            </div>
          </div>
        </aside>

        {/* ── Crisp Main Workspace Sheet ─────────────────────────────── */}
        <section
          key={activeTab}
          className="page-enter flex-1 min-w-0 w-full bg-white rounded-xl border border-[#DDD6C8] p-5 sm:p-7 lg:p-8"
          style={{
            boxShadow: "0 1px 2px rgba(18, 38, 32, 0.03), 0 12px 32px -24px rgba(18, 38, 32, 0.14)",
          }}
        >
          {children}
        </section>
      </div>
    </div>
  );
}
