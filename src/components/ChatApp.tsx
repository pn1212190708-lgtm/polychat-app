"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MessageSquareText, PhoneOff } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { AppLanguage, Profile } from "@/types/chat";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  getCallChannelName,
  sendCallSignal,
  type CallSignalPayload,
} from "@/lib/callSignaling";
import AuthScreen from "@/components/AuthScreen";
import LanguageSetupScreen from "@/components/LanguageSetupScreen";
import Sidebar from "@/components/Sidebar";
import ChatWindow from "@/components/ChatWindow";
import IncomingCallPopup from "@/components/IncomingCallPopup";
import VideoCallModal from "@/components/VideoCallModal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface ActiveCallState {
  roomID: string;
  peerId: string;
  peerName: string;
  peerLanguage: AppLanguage;
  isCaller: boolean;
  answered: boolean;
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
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());

  const [incomingCall, setIncomingCall] = useState<CallSignalPayload | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallState | null>(null);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const activeCallRef = useRef<ActiveCallState | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const showCallNotice = useCallback((message: string) => {
    setCallNotice(message);
    if (noticeTimerRef.current) {
      clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = setTimeout(() => {
      setCallNotice(null);
    }, 4500);
  }, []);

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

  // Kênh Supabase Realtime Broadcast toàn cục lắng nghe tín hiệu cuộc gọi đến
  useEffect(() => {
    if (!authUser || !isSupabaseConfigured()) return;

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(getCallChannelName(authUser.id))
      .on("broadcast", { event: "incoming_call" }, ({ payload }) => {
        const signal = payload as CallSignalPayload | undefined;
        if (!signal || signal.calleeId !== authUser.id) return;
        // Bỏ qua nếu đang trong cuộc gọi khác
        if (activeCallRef.current) return;
        setIncomingCall(signal);
      })
      .on("broadcast", { event: "call_cancelled" }, ({ payload }) => {
        const signal = payload as CallSignalPayload | undefined;
        if (!signal) return;
        setIncomingCall((prev) => (prev && prev.roomID === signal.roomID ? null : prev));
      })
      .on("broadcast", { event: "call_accepted" }, ({ payload }) => {
        const signal = payload as CallSignalPayload | undefined;
        if (!signal) return;
        setActiveCall((prev) =>
          prev && prev.roomID === signal.roomID ? { ...prev, answered: true } : prev
        );
      })
      .on("broadcast", { event: "call_declined" }, ({ payload }) => {
        const signal = payload as CallSignalPayload | undefined;
        if (!signal) return;
        if (activeCallRef.current && activeCallRef.current.roomID === signal.roomID) {
          setActiveCall(null);
          showCallNotice("Người kia đã từ chối cuộc gọi");
        }
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [authUser, showCallNotice]);

  const handleStartVideoCall = useCallback(
    (peer: Profile) => {
      if (!profile) return;
      const roomID = [profile.id, peer.id].sort().join("_");
      const callerName = profile.display_name || profile.email.split("@")[0] || "Người dùng";
      const peerName = peer.display_name || peer.email.split("@")[0] || "Người dùng";
      const myLang: AppLanguage = profile.language ?? "vi";
      const targetPeerLang: AppLanguage = peer.language ?? (myLang === "vi" ? "en" : "vi");

      setActiveCall({
        roomID,
        peerId: peer.id,
        peerName,
        peerLanguage: targetPeerLang,
        isCaller: true,
        answered: false,
      });

      void sendCallSignal(peer.id, "incoming_call", {
        roomID,
        callerId: profile.id,
        callerName,
        callerLanguage: myLang,
        calleeId: peer.id,
      });
    },
    [profile]
  );

  const handleCloseActiveCall = useCallback(() => {
    const current = activeCallRef.current;
    setActiveCall(null);

    if (current && current.isCaller && !current.answered && profile) {
      const callerName = profile.display_name || profile.email.split("@")[0] || "Người dùng";
      void sendCallSignal(current.peerId, "call_cancelled", {
        roomID: current.roomID,
        callerId: profile.id,
        callerName,
        calleeId: current.peerId,
      });
    }
  }, [profile]);

  const handleAcceptIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);

    const matchedCaller = users.find((u) => u.id === call.callerId);
    const myLang: AppLanguage = profile?.language ?? "vi";
    const resolvedPeerLang: AppLanguage =
      call.callerLanguage ?? matchedCaller?.language ?? (myLang === "vi" ? "en" : "vi");

    setActiveCall({
      roomID: call.roomID,
      peerId: call.callerId,
      peerName: call.callerName,
      peerLanguage: resolvedPeerLang,
      isCaller: false,
      answered: true,
    });

    void sendCallSignal(call.callerId, "call_accepted", call);
  }, [incomingCall, profile?.language, users]);

  const handleDeclineIncomingCall = useCallback(() => {
    if (!incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);

    void sendCallSignal(call.callerId, "call_declined", call);
  }, [incomingCall]);

  // Kênh Supabase Realtime Presence toàn cục theo dõi người dùng đang Online
  useEffect(() => {
    if (!authUser || !isSupabaseConfigured()) {
      setOnlineUserIds(new Set());
      return;
    }

    const supabase = getSupabaseClient();
    const channel = supabase.channel("online_users", {
      config: {
        presence: {
          key: authUser.id,
        },
      },
    });

    const syncPresence = () => {
      const state = channel.presenceState<{ user_id?: string; online_at?: string }>();
      const nextOnline = new Set<string>();
      for (const [key, presences] of Object.entries(state)) {
        if (key) nextOnline.add(key);
        for (const p of presences) {
          if (p.user_id) nextOnline.add(p.user_id);
        }
      }
      setOnlineUserIds(nextOnline);
    };

    channel
      .on("presence", { event: "sync" }, syncPresence)
      .on("presence", { event: "join" }, syncPresence)
      .on("presence", { event: "leave" }, syncPresence)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void channel.track({
            user_id: authUser.id,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      void channel.untrack().catch(() => {});
      void supabase.removeChannel(channel);
    };
  }, [authUser]);

  const handleSignOut = async () => {
    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
    setAuthUser(null);
    setProfile(null);
    setUsers([]);
    setSelectedUser(null);
    setEditingLanguage(false);
    setIncomingCall(null);
    setActiveCall(null);
    setOnlineUserIds(new Set());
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
    <main className="relative flex h-dvh w-full overflow-hidden bg-slate-100">
      {/* Cột trái: Danh sách người dùng (ẩn trên Mobile khi đang mở khung chat) */}
      <div className={`${selectedUser ? "hidden md:flex" : "flex"} h-full w-full md:w-auto`}>
        <Sidebar
          currentUser={profile}
          users={users}
          selectedUser={selectedUser}
          onlineUserIds={onlineUserIds}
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
            isRecipientOnline={onlineUserIds.has(selectedUser.id)}
            onBack={() => setSelectedUser(null)}
            onStartVideoCall={handleStartVideoCall}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-slate-50 px-6 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-blue-600/10 text-blue-600">
              <MessageSquareText className="h-8 w-8" />
            </div>
            <h2 className="text-lg font-bold text-slate-800">Chào mừng đến với LingoChat</h2>
            <p className="mt-1.5 max-w-sm text-sm text-slate-500">
              Chọn một người dùng ở cột bên trái để bắt đầu nhắn tin 1-1 thời gian thực với tính
              năng tự động dịch và gọi video.
            </p>
          </div>
        )}
      </div>

      {/* Thông báo khi người kia từ chối cuộc gọi */}
      {callNotice && (
        <div className="fixed left-1/2 top-5 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-xl">
          <PhoneOff className="h-4 w-4 text-red-400" />
          <span>{callNotice}</span>
        </div>
      )}

      {/* Popup cuộc gọi video đến (toàn cục) */}
      {incomingCall && (
        <IncomingCallPopup
          call={incomingCall}
          onAccept={handleAcceptIncomingCall}
          onDecline={handleDeclineIncomingCall}
        />
      )}

      {/* Màn hình gọi Video ZEGOCLOUD 1-1 */}
      {activeCall && (
        <VideoCallModal
          roomID={activeCall.roomID}
          userID={profile.id}
          userName={profile.display_name || profile.email.split("@")[0] || "User"}
          peerName={activeCall.peerName}
          currentUserLanguage={profile.language ?? "vi"}
          peerLanguage={activeCall.peerLanguage}
          onClose={handleCloseActiveCall}
        />
      )}
    </main>
  );
}
