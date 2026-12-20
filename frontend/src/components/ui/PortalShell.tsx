import type React from "react";
import { useState } from "react";
import { Bell, LogOut, Menu, MessageSquare, Settings, X } from "lucide-react";
import { AuraLogo } from "../AuraLogo";

export interface PortalNavItem<T extends string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeCount?: number;
}

export interface PortalNavGroup<T extends string> {
  heading: string;
  items: PortalNavItem<T>[];
}

interface PortalShellProps<T extends string> {
  portalLabel: string;
  pageTitle: string;
  groups: PortalNavGroup<T>[];
  isItemActive: (itemId: T) => boolean;
  onSelectItem: (itemId: T) => void;
  onLogoClick: () => void;
  onOpenNotifications?: () => void;
  onOpenSettings: () => void;
  onQuickAskAI?: () => void;
  showQuickAskAI?: boolean;
  headerActions?: React.ReactNode;
  unreadCount?: number;
  userName?: string;
  userSubtitle?: string;
  onLogout: () => void;
  fullBleed?: boolean;
  children: React.ReactNode;
}

export function PortalShell<T extends string>({
  portalLabel,
  pageTitle,
  groups,
  isItemActive,
  onSelectItem,
  onLogoClick,
  onOpenNotifications,
  onOpenSettings,
  onQuickAskAI,
  showQuickAskAI = false,
  headerActions,
  unreadCount = 0,
  userName,
  userSubtitle,
  onLogout,
  fullBleed = false,
  children,
}: PortalShellProps<T>) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (id: T) => {
    setMobileOpen(false);
    onSelectItem(id);
  };

  const renderSidebar = () => (
    <div className="flex flex-col h-full bg-white border-r border-[#DDD6C8]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#DDD6C8]">
        <button
          onClick={() => {
            setMobileOpen(false);
            onLogoClick();
          }}
          className="flex items-center gap-2 hover:opacity-85 transition-opacity"
        >
          <AuraLogo size={26} withWordmark />
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-md hover:bg-[#ECE7DC]"
          aria-label="Close menu"
        >
          <X className="w-4 h-4 text-[#122620]" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label={`${portalLabel} navigation`}>
        {groups.map((group) => (
          <div key={group.heading}>
            <p className="px-3 mb-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-[#6B7B75]">
              {group.heading}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(item.id);
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelect(item.id)}
                    className="nav-pill w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] text-left"
                    style={{
                      background: active ? "#E3F2EE" : "transparent",
                      color: active ? "#0F6B5B" : "#3E524C",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {typeof item.badgeCount === "number" && item.badgeCount > 0 && (
                      <span className="badge-pop px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-[#B4690E] text-white">
                        {item.badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-[#DDD6C8] space-y-2">
        <div className="flex items-center gap-2.5 px-2 py-1.5">
          <div className="w-8 h-8 rounded-lg bg-[#122620] text-[#F4F1EA] flex items-center justify-center text-xs font-bold flex-shrink-0">
            {(userName || portalLabel[0] || "U")[0].toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[#122620] truncate">{userName || "User"}</p>
            <p className="text-[11px] text-[#0F6B5B] font-medium truncate">{userSubtitle || portalLabel}</p>
          </div>
        </div>
        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12.5px] font-medium border border-[#DDD6C8] text-[#3E524C] hover:bg-[#FBEAEA] hover:text-[#962626] hover:border-[#EBC2C2] transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F1EA] text-[#122620]">
      <aside className="hidden lg:block w-64 flex-shrink-0 sticky top-0 h-screen">{renderSidebar()}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="sidebar-drawer-enter w-64 max-w-[82vw] h-full shadow-xl">{renderSidebar()}</div>
          <div className="modal-backdrop-enter flex-1 bg-black/30 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-40 w-full h-16 px-4 sm:px-6 bg-white/95 backdrop-blur-md border-b border-[#DDD6C8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#DDD6C8] bg-white"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4 text-[#122620]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-[16px] font-semibold text-[#122620] truncate">{pageTitle}</h1>
              <p className="text-[11px] text-[#5C6E68] hidden sm:block">{portalLabel}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {headerActions}
            {showQuickAskAI && onQuickAskAI && (
              <button
                onClick={onQuickAskAI}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F6B5B] hover:bg-[#0A5447] text-white text-[12.5px] font-semibold transition-colors"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Ask AI</span>
              </button>
            )}
            {onOpenNotifications && (
              <button
                onClick={onOpenNotifications}
                className="relative p-2 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4]"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 text-[#3E524C]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#B4690E] text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}
            <button
              onClick={onOpenSettings}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DDD6C8] bg-white hover:bg-[#FAF8F4] text-[12.5px] font-medium text-[#3E524C]"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Account</span>
            </button>
          </div>
        </header>

        <main className={fullBleed ? "flex-1 w-full" : "flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6"}>
          <div key={pageTitle} className="page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
