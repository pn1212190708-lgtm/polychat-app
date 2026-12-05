"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import type { VideoCallModalProps } from "./VideoCallInner";

const VideoCallInner = dynamic(() => import("./VideoCallInner"), {
  ssr: false,
  loading: () => (
    <div className="fixed inset-0 z-50 flex h-dvh w-screen flex-col items-center justify-center gap-3 bg-slate-950 text-white">
      <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      <p className="text-sm font-medium text-slate-300">Đang kết nối cuộc gọi video...</p>
    </div>
  ),
});

export type { VideoCallModalProps };

export default function VideoCallModal(props: VideoCallModalProps) {
  return <VideoCallInner {...props} />;
}
