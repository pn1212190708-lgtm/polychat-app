"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageSquareText } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { Profile } from "@/types/chat";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import AuthScreen from "@/components/AuthScreen";
import LanguageSetupScreen from "@/components/LanguageSetupScreen";
import Sidebar from "@/components/Sidebar";
import ChatWindow from "@/components/ChatWindow";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const AVATAR_COLORS = ["#2563eb", "#4f46e5", "#0891b2", "#059669", "#d97706", "#e11d48"];

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % AVATAR_COLORS.length;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export default function ChatApp() {
  const [initializing, setInitializing] = useState(true);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editingLanguage, setEditingLanguage] = useState(false);

  const [users, setUsers] = useState<Profile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [selectedUser, setSelectedUser] = useState<Profile | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  // Lắng nghe sự kiện cài đặt PWA trên Chrome/Edge Desktop & Android
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
    }
  };

  const fetchOrCreateProfile = useCallback(async (user: User): Promise<Profile | null> => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();

    if (!error && data) {
      return data as Profile;
    }

    const fallbackName =
      (user.user_metadata?.display_name as string | undefined)?.trim() ||
      user.email?.split("@")[0] ||
      "Người dùng";

    const { data: created } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: user.email ?? "",
          display_name: fallbackName,
          language: null,
          avatar_color: pickAvatarColor(user.id),
        },
        { onConflict: "id" }
      )
      .select()
      .single();

    if (created) return created as Profile;

    return {
      id: user.id,
      email: user.email ?? "",
      display_name: fallbackName,
      language: null,
      avatar_color: pickAvatarColor(user.id),
    };
  }, []);

  const loadOtherUsers = useCallback(async (myId: string) => {
    setLoadingUsers(true);
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase
        .from("profiles")
        .select("*")
        .neq("id", myId)
        .order("display_name", { ascending: true });

      const list = (data as Profile[]) ?? [];
      setUsers(list);
      setSelectedUser((prev) => {
        if (!prev) return null;
        return list.find((u) => u.id === prev.id) ?? prev;
      });
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const syncSession = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setAuthUser(null);
      setProfile(null);
      setInitializing(false);
      return;
    }

    const supabase = getSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    const user = session?.user ?? null;
    setAuthUser(user);

    if (user) {
      const prof = await fetchOrCreateProfile(user);
      setProfile(prof);
      if (prof?.language) {
        void loadOtherUsers(user.id);
      }
    } else {
      setProfile(null);
      setUsers([]);
      setSelectedUser(null);
    }

    setInitializing(false);
  }, [fetchOrCreateProfile, loadOtherUsers]);

  useEffect(() => {
    void syncSession();

    if (!isSupabaseConfigured()) return;

    const supabase = getSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      setAuthUser(user);
      if (user) {
        void fetchOrCreateProfile(user).then((prof) => {
          setProfile(prof);
          if (prof?.language) {
            void loadOtherUsers(user.id);
          }
        });
      } else {
        setProfile(null);
        setUsers([]);
        setSelectedUser(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [syncSession, fetchOrCreateProfile, loadOtherUsers]);

  // Lắng nghe cập nhật ngôn ngữ / người dùng mới theo thời gian thực
  useEffect(() => {
    if (!authUser || !profile?.language || !isSupabaseConfigured()) return;

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel("profiles-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "profiles" },
        () => {
          void loadOtherUsers(authUser.id);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [authUser, profile?.language, loadOtherUsers]);

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    setAuthUser(null);
    setProfile(null);
    setUsers([]);
    setSelectedUser(null);
    setEditingLanguage(false);
  };

  if (initializing) {
    return (
      <div className="flex h-dvh w-full items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <p className="text-sm font-medium text-slate-500">Đang khởi tạo LingoChat...</p>
        </div>
      </div>
    );
  }

  // Bước 1: Đăng nhập / Đăng ký
  if (!authUser || !profile) {
    return <AuthScreen onAuthSuccess={() => void syncSession()} />;
  }

  // Bước 2: Chọn "Ngôn ngữ của tôi" (lần đầu hoặc khi người dùng muốn đổi)
  if (!profile.language || editingLanguage) {
    return (
      <LanguageSetupScreen
        profile={profile}
        onSaved={(updated) => {
          setProfile(updated);
          setEditingLanguage(false);
          void loadOtherUsers(updated.id);
        }}
        onCancel={profile.language ? () => setEditingLanguage(false) : undefined}
      />
    );
  }

  // Bước 3: Giao diện Responsive
  // - Desktop (md+): 2 cột giống Zalo Web / Messenger
  // - Mobile (<md): 1 cột (Danh sách chat hoặc Khung chat có nút Quay lại)
  return (
    <main className="flex h-dvh w-full overflow-hidden bg-slate-100">
      {/* Cột trái: Danh sách người dùng (ẩn trên Mobile khi đang mở khung chat) */}
      <div className={`${selectedUser ? "hidden md:flex" : "flex"} h-full w-full md:w-auto`}>
        <Sidebar
          currentUser={profile}
          users={users}
          selectedUser={selectedUser}
          loadingUsers={loadingUsers}
          canInstallPwa={Boolean(installPrompt)}
          onSelectUser={(u) => setSelectedUser(u)}
          onOpenLanguageModal={() => setEditingLanguage(true)}
          onRefreshUsers={() => void loadOtherUsers(profile.id)}
          onInstallPwa={() => void handleInstallPwa()}
          onSignOut={() => void handleSignOut()}
        />
      </div>

      {/* Cột phải: Khung chat 1-1 mở rộng toàn màn hình */}
      <div className={`${selectedUser ? "flex" : "hidden md:flex"} h-full min-w-0 flex-1`}>
        {selectedUser ? (
          <ChatWindow
            currentUser={profile}
            recipient={selectedUser}
            onBack={() => setSelectedUser(null)}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 px-6 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-blue-600/10 text-blue-600">
              <MessageSquareText className="h-8 w-8" />
            </div>
            <h2 className="text-lg font-bold text-slate-800">Chào mừng đến với LingoChat</h2>
            <p className="mt-1.5 max-w-sm text-sm text-slate-500">
              Chọn một người dùng ở cột bên trái để bắt đầu nhắn tin 1-1 thời gian thực với tính
              năng tự động dịch bằng Gemini Flash.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
