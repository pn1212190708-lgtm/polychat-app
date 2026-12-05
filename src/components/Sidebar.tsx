"use client";

import { useMemo, useState } from "react";
import { Download, Globe2, LogOut, MessageSquarePlus, RefreshCw, Search } from "lucide-react";
import { LANGUAGE_LABELS, type Profile } from "@/types/chat";

interface SidebarProps {
  currentUser: Profile;
  users: Profile[];
  selectedUser: Profile | null;
  onlineUserIds: Set<string>;
  loadingUsers: boolean;
  canInstallPwa: boolean;
  onSelectUser: (user: Profile) => void;
  onOpenLanguageModal: () => void;
  onRefreshUsers: () => void;
  onInstallPwa: () => void;
  onSignOut: () => void;
}

function getInitials(name: string, email: string): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function Sidebar({
  currentUser,
  users,
  selectedUser,
  onlineUserIds,
  loadingUsers,
  canInstallPwa,
  onSelectUser,
  onOpenLanguageModal,
  onRefreshUsers,
  onInstallPwa,
  onSignOut,
}: SidebarProps) {
  const [query, setQuery] = useState("");

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, query]);

  const myLang = currentUser.language ?? "vi";
  const myLangMeta = LANGUAGE_LABELS[myLang];

  return (
    <aside className="flex h-full w-full flex-col border-r border-slate-200 bg-white md:w-80 lg:w-96">
      {/* Thanh thông tin cá nhân */}
      <div className="safe-top flex items-center justify-between gap-3 border-b border-slate-100 bg-white px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
            style={{ backgroundColor: currentUser.avatar_color || "#2563eb" }}
          >
            {getInitials(currentUser.display_name, currentUser.email)}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-slate-900">
              {currentUser.display_name || currentUser.email.split("@")[0]}
            </div>
            <button
              type="button"
              onClick={onOpenLanguageModal}
              className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
              title="Đổi ngôn ngữ của tôi"
            >
              <Globe2 className="h-3 w-3" />
              {myLangMeta.flag} {myLangMeta.native}
            </button>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              title="Cài đặt ứng dụng LingoChat"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-blue-600 transition hover:bg-blue-50"
            >
              <Download className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onRefreshUsers}
            title="Làm mới danh sách"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loadingUsers ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Đăng xuất"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Thanh tìm kiếm */}
      <div className="px-4 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm người dùng theo tên hoặc email..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15"
          />
        </div>
      </div>

      {/* Tiêu đề danh sách */}
      <div className="flex items-center justify-between px-4 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
        <span>Trò chuyện ({filteredUsers.length})</span>
      </div>

      {/* Danh sách người dùng */}
      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {loadingUsers && users.length === 0 ? (
          <div className="space-y-2 px-2 py-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-3 rounded-2xl p-3">
                <div className="h-11 w-11 animate-pulse rounded-full bg-slate-200" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-28 animate-pulse rounded bg-slate-200" />
                  <div className="h-3 w-40 animate-pulse rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <MessageSquarePlus className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700">Chưa có người dùng khác</p>
            <p className="mt-1 text-xs text-slate-500">
              Hãy tạo thêm một tài khoản thứ 2 (bằng trình duyệt ẩn danh hoặc điện thoại) để thử nhắn
              tin dịch tự động theo thời gian thực.
            </p>
          </div>
        ) : (
          <ul className="space-y-1">
            {filteredUsers.map((user) => {
              const isSelected = selectedUser?.id === user.id;
              const isOnline = onlineUserIds.has(user.id);
              const lang = user.language ?? "vi";
              const langMeta = LANGUAGE_LABELS[lang];
              return (
                <li key={user.id}>
                  <button
                    type="button"
                    onClick={() => onSelectUser(user)}
                    className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition active:scale-[0.99] ${
                      isSelected
                        ? "bg-blue-50 text-blue-950 ring-1 ring-blue-200/80"
                        : "text-slate-800 hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div
                        className="flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
                        style={{ backgroundColor: user.avatar_color || "#4f46e5" }}
                      >
                        {getInitials(user.display_name, user.email)}
                      </div>
                      {isOnline && (
                        <span
                          title="Đang hoạt động"
                          className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {user.display_name || user.email.split("@")[0]}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            lang === "vi"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-indigo-50 text-indigo-700"
                          }`}
                        >
                          {langMeta.flag} {langMeta.short}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">{user.email}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
