"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Languages, Loader2, Send, Sparkles, Video } from "lucide-react";
import { LANGUAGE_LABELS, type AppLanguage, type Message, type Profile } from "@/types/chat";
import { getSupabaseClient } from "@/lib/supabase";
import VideoCallModal from "@/components/VideoCallModal";

interface ChatWindowProps {
  currentUser: Profile;
  recipient: Profile;
  onBack: () => void;
}

function getInitials(name: string, email: string): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function ChatWindow({ currentUser, recipient, onBack }: ChatWindowProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inVideoCall, setInVideoCall] = useState(false);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const myLang: AppLanguage = currentUser.language ?? "vi";
  const recipientLang: AppLanguage = recipient.language ?? "en";
  const roomID = [currentUser.id, recipient.id].sort().join("_");

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ behavior });
    });
  };

  // Tải lịch sử hội thoại 1-1 & lắng nghe Supabase Realtime
  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();

    const loadMessages = async () => {
      setLoading(true);
      setErrorMsg(null);
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .or(
          `and(sender_id.eq.${currentUser.id},receiver_id.eq.${recipient.id}),and(sender_id.eq.${recipient.id},receiver_id.eq.${currentUser.id})`
        )
        .order("created_at", { ascending: true });

      if (!active) return;

      if (error) {
        setErrorMsg(`Không thể tải tin nhắn: ${error.message}`);
      } else {
        setMessages((data as Message[]) ?? []);
        scrollToBottom("auto");
      }
      setLoading(false);
    };

    loadMessages();

    const channel = supabase
      .channel(`chat-${[currentUser.id, recipient.id].sort().join("-")}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const incoming = payload.new as Message;
          const belongsToChat =
            (incoming.sender_id === currentUser.id && incoming.receiver_id === recipient.id) ||
            (incoming.sender_id === recipient.id && incoming.receiver_id === currentUser.id);

          if (!belongsToChat) return;

          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          scrollToBottom("smooth");
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [currentUser.id, recipient.id]);

  // Tự động co giãn chiều cao textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [draft]);

  const sendMessageContent = async (rawContent: string, clearDraft = false) => {
    const content = rawContent.trim();
    if (!content) return;

    setErrorMsg(null);

    // 1. Gọi API Route dịch tự động sang ngôn ngữ người nhận
    let translatedText = content;
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: content,
          sourceLanguage: myLang,
          targetLanguage: recipientLang,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          translatedText?: string;
          warning?: string;
        };
        if (data.translatedText) {
          translatedText = data.translatedText;
        }
        if (data.warning) {
          setErrorMsg(data.warning);
        }
      }
    } catch (translateErr) {
      console.warn("Translation request failed, falling back to original text:", translateErr);
    }

    // 2. Lưu cả bản gốc và bản dịch vào bảng messages
    const supabase = getSupabaseClient();
    const { data: inserted, error } = await supabase
      .from("messages")
      .insert({
        sender_id: currentUser.id,
        receiver_id: recipient.id,
        original_text: content,
        translated_text: translatedText,
        source_language: myLang,
        target_language: recipientLang,
      })
      .select()
      .single();

    if (error) {
      setErrorMsg(`Gửi tin nhắn thất bại: ${error.message}`);
      return;
    }

    if (clearDraft) {
      setDraft("");
    }
    if (inserted) {
      const newMsg = inserted as Message;
      setMessages((prev) => (prev.some((m) => m.id === newMsg.id) ? prev : [...prev, newMsg]));
      scrollToBottom("smooth");
    }
  };

  const handleSend = async () => {
    const content = draft.trim();
    if (!content || sending) return;

    setSending(true);
    try {
      await sendMessageContent(content, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Đã xảy ra lỗi khi gửi tin nhắn.");
    } finally {
      setSending(false);
    }
  };

  const handleStartVideoCall = () => {
    setInVideoCall(true);
    void sendMessageContent("📹 Đã bắt đầu cuộc gọi video", false);
  };

  // Nhấn Enter để gửi trên máy tính, Shift + Enter để xuống dòng
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <section className="flex h-full w-full flex-1 flex-col bg-slate-50">
      {/* Header khung chat */}
      <header className="safe-top flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 py-3 shadow-2xs sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {/* Nút Quay lại trên Mobile */}
          <button
            type="button"
            onClick={onBack}
            aria-label="Quay lại danh sách chat"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 active:bg-slate-200 md:hidden"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-sm"
            style={{ backgroundColor: recipient.avatar_color || "#4f46e5" }}
          >
            {getInitials(recipient.display_name, recipient.email)}
          </div>

          <div className="min-w-0">
            <h2 className="truncate text-sm font-bold text-slate-900 sm:text-base">
              {recipient.display_name || recipient.email.split("@")[0]}
            </h2>
            <p className="truncate text-xs text-slate-500">{recipient.email}</p>
          </div>
        </div>

        {/* Nút gọi Video 1-1 & Badge hướng dịch tự động */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleStartVideoCall}
            aria-label="Gọi video 1-1"
            title="Gọi video 1-1"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600 transition hover:bg-blue-600 hover:text-white active:scale-95"
          >
            <Video className="h-4 w-4" />
          </button>

          <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50/80 px-2.5 py-1 text-xs font-semibold text-blue-700">
            <Languages className="h-3.5 w-3.5" />
            <span>
              {LANGUAGE_LABELS[myLang].short} → {LANGUAGE_LABELS[recipientLang].short}
            </span>
          </div>
        </div>
      </header>

      {/* Khu vực danh sách tin nhắn */}
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100/70 text-blue-600">
              <Sparkles className="h-7 w-7" />
            </div>
            <p className="text-sm font-semibold text-slate-700">
              Bắt đầu trò chuyện với {recipient.display_name || recipient.email.split("@")[0]}
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500">
              Tin nhắn của bạn sẽ được Gemini Flash tự động dịch từ{" "}
              <strong>{LANGUAGE_LABELS[myLang].native}</strong> sang{" "}
              <strong>{LANGUAGE_LABELS[recipientLang].native}</strong>.
            </p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-3">
            {messages.map((msg) => {
              const isMine = msg.sender_id === currentUser.id;
              const hasDifferentTranslation =
                msg.translated_text.trim() !== msg.original_text.trim();

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-2.5 shadow-xs sm:max-w-[72%] ${
                      isMine
                        ? "rounded-br-md bg-blue-600 text-white"
                        : "rounded-bl-md border border-slate-200/80 bg-white text-slate-900"
                    }`}
                  >
                    {isMine ? (
                      <>
                        {/* Người gửi: hiện bản gốc rõ phía trên, bản dịch mờ nhỏ phía dưới */}
                        <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
                          {msg.original_text}
                        </p>
                        {hasDifferentTranslation && (
                          <p className="mt-1.5 whitespace-pre-wrap break-words border-t border-white/20 pt-1.5 text-xs leading-relaxed text-blue-100/90">
                            <span className="mr-1 font-semibold opacity-80">
                              {LANGUAGE_LABELS[msg.target_language].short}:
                            </span>
                            {msg.translated_text}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        {/* Người nhận: bản dịch TO RÕ phía trên, chữ gốc MỜ NHỎ phía dưới */}
                        <p className="whitespace-pre-wrap break-words text-[15px] font-medium leading-relaxed text-slate-900 sm:text-base">
                          {msg.translated_text}
                        </p>
                        {hasDifferentTranslation && (
                          <p className="mt-1.5 whitespace-pre-wrap break-words border-t border-slate-100 pt-1.5 text-xs leading-relaxed text-slate-400">
                            <span className="mr-1 font-medium text-slate-400">
                              Gốc ({LANGUAGE_LABELS[msg.source_language].short}):
                            </span>
                            {msg.original_text}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                  <span className="mt-1 px-1 text-[11px] text-slate-400">
                    {formatTime(msg.created_at)}
                  </span>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Thông báo lỗi nếu có */}
      {errorMsg && (
        <div className="border-t border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          {errorMsg}
        </div>
      )}

      {/* Thanh nhập tin nhắn tối ưu 1 tay trên Mobile & phím Enter trên Desktop */}
      <div className="safe-bottom border-t border-slate-200 bg-white px-3 py-2.5 sm:px-5 sm:py-3">
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={sending}
            placeholder={`Nhắn tin bằng ${LANGUAGE_LABELS[myLang].native}... (Enter để gửi, Shift+Enter xuống dòng)`}
            className="max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 disabled:opacity-60"
          />

          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={!draft.trim() || sending}
            aria-label="Gửi tin nhắn"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {inVideoCall && (
        <VideoCallModal
          roomID={roomID}
          userID={currentUser.id}
          userName={currentUser.display_name || currentUser.email.split("@")[0] || "User"}
          peerName={recipient.display_name || recipient.email.split("@")[0] || "User"}
          onClose={() => setInVideoCall(false)}
        />
      )}
    </section>
  );
}
