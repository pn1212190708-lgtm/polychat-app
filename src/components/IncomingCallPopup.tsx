"use client";

import { useEffect, useRef } from "react";
import { Phone, PhoneOff, Video } from "lucide-react";
import type { CallSignalPayload } from "@/lib/callSignaling";

interface IncomingCallPopupProps {
  call: CallSignalPayload;
  onAccept: () => void;
  onDecline: () => void;
}

function getInitials(name: string): string {
  const clean = (name || "U").trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export default function IncomingCallPopup({
  call,
  onAccept,
  onDecline,
}: IncomingCallPopupProps) {
  const audioCtxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopRingtone = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        void audioCtxRef.current.close();
      } catch {
        // Ignore AudioContext close errors
      }
      audioCtxRef.current = null;
    }
  };

  useEffect(() => {
    const playBeepPair = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }

        const now = ctx.currentTime;
        const scheduleTone = (startOffset: number, freq: number, duration: number) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(freq, now + startOffset);

          gain.gain.setValueAtTime(0.001, now + startOffset);
          gain.gain.exponentialRampToValueAtTime(0.16, now + startOffset + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);

          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + startOffset);
          osc.stop(now + startOffset + duration + 0.02);
        };

        // Hai tiếng chuông bíp ngắn êm tai
        scheduleTone(0, 740, 0.22);
        scheduleTone(0.28, 880, 0.28);
      } catch {
        // Trình duyệt chặn autoplay audio trước khi người dùng tương tác — bỏ qua an toàn
      }
    };

    playBeepPair();
    timerRef.current = setInterval(playBeepPair, 1800);

    return () => {
      stopRingtone();
    };
  }, [call.roomID]);

  const handleAccept = () => {
    stopRingtone();
    onAccept();
  };

  const handleDecline = () => {
    stopRingtone();
    onDecline();
  };

  return (
    <div className="fixed inset-0 z-[60] flex h-dvh w-screen items-center justify-center bg-slate-950/90 p-5 backdrop-blur-md">
      <div className="flex w-full max-w-sm flex-col items-center rounded-3xl border border-white/10 bg-slate-900/95 px-6 py-10 text-center text-white shadow-2xl">
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-blue-500/20 px-3 py-1 text-xs font-semibold text-blue-300">
          <Video className="h-3.5 w-3.5" />
          Cuộc gọi video đến
        </div>

        {/* Avatar có hiệu ứng sóng chuông */}
        <div className="relative my-6 flex h-24 w-24 items-center justify-center">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-500/40" />
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-2xl font-bold text-white shadow-lg shadow-blue-600/30">
            {getInitials(call.callerName)}
          </div>
        </div>

        <h2 className="max-w-full truncate text-xl font-bold text-white">{call.callerName}</h2>
        <p className="mt-1.5 text-sm text-slate-300">Đang gọi video cho bạn...</p>

        {/* Hai nút Chấp nhận / Từ chối rõ ràng tối ưu 1 tay */}
        <div className="mt-10 grid w-full grid-cols-2 gap-4">
          <button
            type="button"
            onClick={handleDecline}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-red-600 py-4 text-sm font-semibold text-white shadow-lg shadow-red-600/30 transition hover:bg-red-700 active:scale-95"
          >
            <PhoneOff className="h-6 w-6" />
            <span>Từ chối</span>
          </button>

          <button
            type="button"
            onClick={handleAccept}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 text-sm font-semibold text-white shadow-lg shadow-emerald-600/30 transition hover:bg-emerald-700 active:scale-95"
          >
            <Phone className="h-6 w-6" />
            <span>Chấp nhận</span>
          </button>
        </div>
      </div>
    </div>
  );
}
