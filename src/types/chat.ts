export type AppLanguage = "vi" | "en";

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  language: AppLanguage | null;
  avatar_color: string;
  created_at?: string;
  updated_at?: string;
}

export interface Message {
  id: string;
  sender_id: string;
  receiver_id: string;
  original_text: string;
  translated_text: string;
  source_language: AppLanguage;
  target_language: AppLanguage;
  created_at: string;
}

export const LANGUAGE_LABELS: Record<AppLanguage, { name: string; native: string; short: string; flag: string }> = {
  vi: { name: "Vietnamese", native: "Tiếng Việt", short: "VI", flag: "🇻🇳" },
  en: { name: "English", native: "English", short: "EN", flag: "🇺🇸" },
};
