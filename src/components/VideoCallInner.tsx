"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { ZegoUIKitPrebuilt } from "@zegocloud/zego-uikit-prebuilt";
import { LANGUAGE_LABELS, type AppLanguage } from "@/types/chat";
import { getSupabaseClient } from "@/lib/supabase";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

type SpeechWindow = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

interface DubBroadcastPayload {
  senderId: string;
  translatedText: string;
  targetLang: AppLanguage;
}

interface QueuedDubUtterance {
  text: string;
  targetLang: AppLanguage;
}

const SPEECH_LOCALE_MAP: Record<string, string> = {
  vi: "vi-VN",
  en: "en-US",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
  fr: "fr-FR",
};

function toSpeechLocale(lang: string): string {
  return SPEECH_LOCALE_MAP[lang] ?? "en-US";
}

export interface VideoCallModalProps {
  roomID: string;
  userID: string;
  userName: string;
  peerName: string;
  currentUserLanguage: AppLanguage;
  peerLanguage: AppLanguage;
  onClose: () => void;
}

export default function VideoCallInner({
  roomID,
  userID,
  userName,
  peerName,
  currentUserLanguage,
  peerLanguage,
  onClose,
}: VideoCallModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const [configError, setConfigError] = useState<string | null>(null);

  // Trạng thái Dịch giọng nói 2 chiều (Voice-to-Voice Live Dubbing)
  const [dubEnabled, setDubEnabled] = useState(false);
  const [dubStatus, setDubStatus] = useState<"idle" | "listening" | "speaking">("idle");

  const dubEnabledRef = useRef(false);
  const isSpeakingRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const antiEchoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechQueueRef = useRef<QueuedDubUtterance[]>([]);
  const dubChannelRef = useRef<ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null>(
    null
  );

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 1. Khởi tạo phòng gọi video 1-1 ZEGOCLOUD
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const rawAppId = process.env.NEXT_PUBLIC_ZEGO_APP_ID?.trim() ?? "";
    const serverSecret = process.env.NEXT_PUBLIC_ZEGO_SERVER_SECRET?.trim() ?? "";
    const appID = Number(rawAppId);

    if (!appID || Number.isNaN(appID) || !serverSecret || serverSecret.includes("[Dán")) {
      setConfigError(
        "Chưa cấu hình NEXT_PUBLIC_ZEGO_APP_ID hoặc NEXT_PUBLIC_ZEGO_SERVER_SECRET."
      );
      return;
    }

    let zpInstance: ReturnType<typeof ZegoUIKitPrebuilt.create> | null = null;

    try {
      const kitToken = ZegoUIKitPrebuilt.generateKitTokenForTest(
        appID,
        serverSecret,
        roomID,
        userID,
        userName
      );

      zpInstance = ZegoUIKitPrebuilt.create(kitToken);
      zpInstance.joinRoom({
        container,
        scenario: {
          mode: ZegoUIKitPrebuilt.OneONoneCall,
        },
        showPreJoinView: false,
        turnOnCameraWhenJoining: true,
        turnOnMicrophoneWhenJoining: true,
        showScreenSharingButton: false,
        showTextChat: false,
        showUserList: false,
        maxUsers: 2,
        onLeaveRoom: () => {
          onCloseRef.current();
        },
        onReturnToHomeScreenClicked: () => {
          onCloseRef.current();
        },
      });
    } catch (err) {
      console.error("[VideoCallModal] ZEGOCLOUD init error:", err);
      setConfigError("Không thể khởi tạo cuộc gọi video. Vui lòng kiểm tra quyền Camera/Micro.");
    }

    return () => {
      try {
        zpInstance?.destroy();
      } catch {
        // Ignore cleanup errors on unmount
      }
    };
  }, [roomID, userID, userName]);

  // Khởi động / khởi động lại SpeechRecognition khi không phát giọng đọc AI
  const startSpeechRecognition = useCallback(() => {
    if (typeof window === "undefined") return;
    if (!dubEnabledRef.current || isSpeakingRef.current) return;
    if (recognitionRef.current) return;

    const speechWindow = window as SpeechWindow;
    const RecognitionCtor =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;

    if (!RecognitionCtor) return;

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = toSpeechLocale(currentUserLanguage);
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        if (dubEnabledRef.current && !isSpeakingRef.current) {
          setDubStatus("listening");
        }
      };

      recognition.onresult = (event) => {
        // Cơ chế Anti-Echo: bỏ qua hoàn toàn kết quả thu âm khi máy đang phát giọng AI
        if (!dubEnabledRef.current || isSpeakingRef.current) return;

        let finalSentence = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result?.isFinal) {
            finalSentence += `${result[0]?.transcript ?? ""} `;
          }
        }

        const cleaned = finalSentence.trim();
        if (!cleaned) return;

        void (async () => {
          try {
            let translatedText = cleaned;
            if (currentUserLanguage !== peerLanguage) {
              const res = await fetch("/api/translate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  text: cleaned,
                  sourceLanguage: currentUserLanguage,
                  targetLanguage: peerLanguage,
                }),
              });

              if (res.ok) {
                const data = (await res.json()) as { translatedText?: string };
                if (data.translatedText?.trim()) {
                  translatedText = data.translatedText.trim();
                }
              }
            }

            if (!dubEnabledRef.current || !dubChannelRef.current) return;

            await dubChannelRef.current.send({
              type: "broadcast",
              event: "voice_dub",
              payload: {
                senderId: userID,
                translatedText,
                targetLang: peerLanguage,
              } satisfies DubBroadcastPayload,
            });
          } catch (err) {
            console.warn("[LiveDubbing] Translate/broadcast error:", err);
          }
        })();
      };

      recognition.onerror = (event) => {
        recognitionRef.current = null;
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          dubEnabledRef.current = false;
          setDubEnabled(false);
          setDubStatus("idle");
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (dubEnabledRef.current && !isSpeakingRef.current) {
          if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
          restartTimerRef.current = setTimeout(() => {
            startSpeechRecognition();
          }, 250);
        } else if (!dubEnabledRef.current) {
          setDubStatus("idle");
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      recognitionRef.current = null;
    }
  }, [currentUserLanguage, peerLanguage, userID]);

  // Phát hàng đợi giọng dịch của đối phương + cơ chế Anti-Echo bắt buộc
  const processSpeechQueue = useCallback(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (!dubEnabledRef.current) {
      speechQueueRef.current = [];
      return;
    }
    if (isSpeakingRef.current) return;

    const nextItem = speechQueueRef.current.shift();
    if (!nextItem) {
      if (dubEnabledRef.current) {
        setDubStatus("listening");
        startSpeechRecognition();
      } else {
        setDubStatus("idle");
      }
      return;
    }

    // Đặt cờ đang nói và tạm dừng SpeechRecognition ngay trước khi phát âm thanh
    isSpeakingRef.current = true;
    setDubStatus("speaking");

    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (antiEchoTimerRef.current) {
      clearTimeout(antiEchoTimerRef.current);
      antiEchoTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }

    try {
      const targetLocale = toSpeechLocale(nextItem.targetLang);
      const utterance = new SpeechSynthesisUtterance(nextItem.text);
      utterance.lang = targetLocale;
      utterance.rate = 1.05;

      const voices = window.speechSynthesis.getVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLocale.toLowerCase()) ||
        voices.find((v) =>
          v.lang.toLowerCase().startsWith(nextItem.targetLang.toLowerCase())
        );
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => {
        isSpeakingRef.current = true;
        setDubStatus("speaking");
        if (recognitionRef.current) {
          try {
            recognitionRef.current.abort();
          } catch {
            // Ignore abort errors
          }
          recognitionRef.current = null;
        }
      };

      const handleFinishUtterance = () => {
        if (antiEchoTimerRef.current) clearTimeout(antiEchoTimerRef.current);
        // Chờ 300ms sau khi đọc xong rồi mới mở lại mic nghe để tránh dội âm loa ngoài
        antiEchoTimerRef.current = setTimeout(() => {
          isSpeakingRef.current = false;
          if (!dubEnabledRef.current) {
            speechQueueRef.current = [];
            setDubStatus("idle");
            return;
          }
          if (speechQueueRef.current.length > 0) {
            processSpeechQueue();
          } else {
            setDubStatus("listening");
            startSpeechRecognition();
          }
        }, 300);
      };

      utterance.onend = handleFinishUtterance;
      utterance.onerror = handleFinishUtterance;

      window.speechSynthesis.speak(utterance);
    } catch {
      isSpeakingRef.current = false;
      if (dubEnabledRef.current) {
        setDubStatus("listening");
        startSpeechRecognition();
      }
    }
  }, [startSpeechRecognition]);

  // 2. Quản lý vòng đời kênh Supabase Realtime Broadcast `call_dub_${roomID}` & dọn dẹp tài nguyên
  useEffect(() => {
    dubEnabledRef.current = dubEnabled;

    const cleanupDubbing = () => {
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current);
        restartTimerRef.current = null;
      }
      if (antiEchoTimerRef.current) {
        clearTimeout(antiEchoTimerRef.current);
        antiEchoTimerRef.current = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null;
      }
      speechQueueRef.current = [];
      isSpeakingRef.current = false;

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cleanup errors
        }
      }

      if (dubChannelRef.current) {
        const supabase = getSupabaseClient();
        const ch = dubChannelRef.current;
        dubChannelRef.current = null;
        void supabase.removeChannel(ch);
      }

      setDubStatus("idle");
    };

    if (!dubEnabled) {
      cleanupDubbing();
      return cleanupDubbing;
    }

    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`call_dub_${roomID}`)
      .on("broadcast", { event: "voice_dub" }, ({ payload }) => {
        const data = payload as DubBroadcastPayload | undefined;
        if (!data || data.senderId === userID) return;
        const cleanText = data.translatedText?.trim();
        if (!cleanText || !dubEnabledRef.current) return;

        speechQueueRef.current.push({
          text: cleanText,
          targetLang: data.targetLang || currentUserLanguage,
        });
        processSpeechQueue();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED" && dubEnabledRef.current) {
          startSpeechRecognition();
        }
      });

    dubChannelRef.current = channel;

    return cleanupDubbing;
  }, [dubEnabled, roomID, userID, currentUserLanguage, processSpeechQueue, startSpeechRecognition]);

  const handleToggleDubbing = () => {
    if (!dubEnabled) {
      // Mở khóa quyền Autoplay âm thanh trên trình duyệt di động ngay trong sự kiện chạm của người dùng
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(new SpeechSynthesisUtterance(""));
        } catch {
          // Ignore unlock errors
        }
      }
      setDubEnabled(true);
    } else {
      setDubEnabled(false);
    }
  };

  const myShort = LANGUAGE_LABELS[currentUserLanguage]?.short ?? currentUserLanguage.toUpperCase();
  const peerShort = LANGUAGE_LABELS[peerLanguage]?.short ?? peerLanguage.toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex h-dvh w-screen flex-col bg-slate-950 text-white">
      {/* Thanh điều khiển tối giản ở góc trên (không hiển thị khung phụ đề chữ) */}
      <div className="safe-top flex items-center justify-between gap-2 border-b border-white/10 bg-slate-900/90 px-3 py-2 backdrop-blur sm:px-4">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white sm:text-sm">{peerName}</p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleToggleDubbing}
            aria-pressed={dubEnabled}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition active:scale-95 ${
              dubEnabled
                ? "border-blue-400/50 bg-blue-600/90 text-white shadow-md shadow-blue-600/25"
                : "border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
            }`}
          >
            <span>
              🎙️ Dịch giọng nói ({myShort} ↔ {peerShort})
            </span>
            {dubEnabled && (
              <span
                title={
                  dubStatus === "speaking"
                    ? "Đang phát giọng dịch của đối phương"
                    : "Đang nghe bạn nói"
                }
                className={`h-2.5 w-2.5 shrink-0 rounded-full transition ${
                  dubStatus === "speaking"
                    ? "animate-pulse bg-amber-400 ring-2 ring-purple-400/70"
                    : "animate-pulse bg-emerald-400"
                }`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cuộc gọi video"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-red-600 active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {configError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <p className="max-w-sm text-sm text-amber-300">{configError}</p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Quay lại khung chat
          </button>
        </div>
      ) : (
        <div ref={containerRef} className="h-full w-full flex-1 overflow-hidden" />
      )}
    </div>
  );
}
