"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { ZegoUIKitPrebuilt } from "@zegocloud/zego-uikit-prebuilt";

export interface VideoCallModalProps {
  roomID: string;
  userID: string;
  userName: string;
  peerName: string;
  onClose: () => void;
}

export default function VideoCallInner({
  roomID,
  userID,
  userName,
  peerName,
  onClose,
}: VideoCallModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const [configError, setConfigError] = useState<string | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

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

  return (
    <div className="fixed inset-0 z-50 flex h-dvh w-screen flex-col bg-slate-950 text-white">
      {/* Thanh trên cùng gọn nhẹ để luôn có thể đóng an toàn trên mobile */}
      <div className="safe-top flex items-center justify-between border-b border-white/10 bg-slate-900/90 px-4 py-2.5 backdrop-blur">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">
            Cuộc gọi video với {peerName}
          </p>
          <p className="truncate text-[11px] text-slate-400">ZEGOCLOUD • 1-1</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng cuộc gọi video"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-red-600 active:scale-95"
        >
          <X className="h-5 w-5" />
        </button>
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
