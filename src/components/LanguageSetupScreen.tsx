"use client";

import { useState } from "react";
import { Check, Globe2, Loader2 } from "lucide-react";
import type { AppLanguage, Profile } from "@/types/chat";
import { getSupabaseClient } from "@/lib/supabase";

interface LanguageSetupScreenProps {
  profile: Profile;
  onSaved: (updated: Profile) => void;
  onCancel?: () => void;
}

const OPTIONS: Array<{
  code: AppLanguage;
  flag: string;
  title: string;
  subtitle: string;
}> = [
  {
    code: "vi",
    flag: "🇻🇳",
    title: "Tiếng Việt",
    subtitle: "Tin nhắn gửi đến bạn sẽ được tự động dịch sang Tiếng Việt",
  },
  {
    code: "en",
    flag: "🇺🇸",
    title: "English",
    subtitle: "Incoming messages will be automatically translated into English",
  },
];

export default function LanguageSetupScreen({
  profile,
  onSaved,
  onCancel,
}: LanguageSetupScreenProps) {
  const [selected, setSelected] = useState<AppLanguage>(profile.language ?? "vi");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from("profiles")
        .upsert(
          {
            id: profile.id,
            email: profile.email,
            display_name: profile.display_name || profile.email.split("@")[0],
            language: selected,
          },
          { onConflict: "id" }
        )
        .select()
        .single();

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      onSaved(data as Profile);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu ngôn ngữ.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-dvh w-full items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50 p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-7 shadow-xl shadow-blue-900/5 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/25">
            <Globe2 className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Ngôn ngữ của tôi</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Chọn ngôn ngữ bạn muốn đọc khi trò chuyện. LingoChat sẽ tự động dịch mọi tin nhắn đến.
          </p>
        </div>

        <div className="space-y-3">
          {OPTIONS.map((opt) => {
            const active = selected === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => setSelected(opt.code)}
                className={`flex w-full items-center gap-4 rounded-2xl border-2 p-4 text-left transition ${
                  active
                    ? "border-blue-600 bg-blue-50/70 shadow-sm"
                    : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span className="text-3xl leading-none">{opt.flag}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-slate-900">{opt.title}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{opt.subtitle}</div>
                </div>
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition ${
                    active
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-slate-300 bg-white"
                  }`}
                >
                  {active && <Check className="h-3.5 w-3.5" />}
                </div>
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="mt-6 flex gap-3">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={saving}
              className="flex-1 rounded-xl border border-slate-200 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Hủy
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Tiếp tục
          </button>
        </div>
      </div>
    </div>
  );
}
