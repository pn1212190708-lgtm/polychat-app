import { getSupabaseClient } from "@/lib/supabase";
import type { AppLanguage } from "@/types/chat";

export type CallSignalEvent =
  | "incoming_call"
  | "call_cancelled"
  | "call_declined"
  | "call_accepted";

export interface CallSignalPayload {
  roomID: string;
  callerId: string;
  callerName: string;
  callerLanguage?: AppLanguage;
  calleeId: string;
}

export function getCallChannelName(userId: string): string {
  return `call_signals_${userId}`;
}

/**
 * Gửi sự kiện Supabase Realtime Broadcast đến kênh riêng của một người dùng.
 * Tự động subscribe tạm thời, gửi tín hiệu rồi dọn dẹp kênh để tránh rò rỉ kết nối.
 */
export async function sendCallSignal(
  targetUserId: string,
  event: CallSignalEvent,
  payload: CallSignalPayload
): Promise<void> {
  const supabase = getSupabaseClient();
  const channelName = getCallChannelName(targetUserId);

  const channel = supabase.channel(channelName, {
    config: {
      broadcast: { ack: true },
    },
  });

  await new Promise<void>((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      void supabase.removeChannel(channel);
      resolve();
    };

    const timeout = setTimeout(done, 4000);

    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void channel
          .send({
            type: "broadcast",
            event,
            payload,
          })
          .finally(() => {
            clearTimeout(timeout);
            done();
          });
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        clearTimeout(timeout);
        done();
      }
    });
  });
}
