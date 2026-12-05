import { NextRequest, NextResponse } from "next/server";
import type { AppLanguage } from "@/types/chat";

interface TranslateRequestBody {
  text?: string;
  sourceLanguage?: AppLanguage;
  targetLanguage?: AppLanguage;
}

async function translateWithGoogleFree(
  text: string,
  sourceLanguage: AppLanguage,
  targetLanguage: AppLanguage
): Promise<string> {
  const params = new URLSearchParams({
    client: "gtx",
    sl: sourceLanguage,
    tl: targetLanguage,
    dt: "t",
    q: text,
  });

  const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "Mozilla/5.0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`Google Translate HTTP ${response.status}`);
  }

  const data = (await response.json()) as unknown;
  if (!Array.isArray(data) || !Array.isArray(data[0])) {
    throw new Error("Invalid Google Translate response format");
  }

  const segments = (data[0] as unknown[])
    .map((item) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : ""))
    .join("")
    .trim();

  if (!segments) {
    throw new Error("Empty Google Translate result");
  }

  return segments;
}

async function translateWithMyMemory(
  text: string,
  sourceLanguage: AppLanguage,
  targetLanguage: AppLanguage
): Promise<string> {
  const params = new URLSearchParams({
    q: text,
    langpair: `${sourceLanguage}|${targetLanguage}`,
  });

  const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    throw new Error(`MyMemory HTTP ${response.status}`);
  }

  const data = (await response.json()) as {
    responseStatus?: number;
    responseData?: { translatedText?: string };
  };

  const translated = data?.responseData?.translatedText?.trim() ?? "";
  if (!translated || data?.responseStatus === 403 || data?.responseStatus === 429) {
    throw new Error("Invalid or rate-limited MyMemory response");
  }

  return translated;
}

export async function POST(request: NextRequest) {
  let fallbackText = "";
  try {
    const body = (await request.json()) as TranslateRequestBody;
    const text = body.text?.trim() ?? "";
    fallbackText = text;
    const sourceLanguage: AppLanguage = body.sourceLanguage === "en" ? "en" : "vi";
    const targetLanguage: AppLanguage = body.targetLanguage === "en" ? "en" : "vi";

    if (!text) {
      return NextResponse.json(
        { error: "Nội dung tin nhắn không được để trống." },
        { status: 400 }
      );
    }

    // Nếu người gửi và người nhận dùng cùng ngôn ngữ thì không cần gọi dịch
    if (sourceLanguage === targetLanguage) {
      return NextResponse.json({
        translatedText: text,
        translated: false,
        sameLanguage: true,
      });
    }

    // 1. Ưu tiên dịch bằng Google Translate endpoint miễn phí (không cần API Key)
    try {
      const translatedText = await translateWithGoogleFree(text, sourceLanguage, targetLanguage);
      return NextResponse.json({
        translatedText,
        translated: true,
        provider: "google-translate-free",
      });
    } catch (googleError) {
      console.warn("[/api/translate] Google Translate failed, falling back to MyMemory:", googleError);
    }

    // 2. Dự phòng bằng MyMemory API miễn phí
    try {
      const translatedText = await translateWithMyMemory(text, sourceLanguage, targetLanguage);
      return NextResponse.json({
        translatedText,
        translated: true,
        provider: "mymemory",
      });
    } catch (myMemoryError) {
      console.error("[/api/translate] MyMemory fallback failed:", myMemoryError);
    }

    return NextResponse.json({
      translatedText: fallbackText,
      translated: false,
      warning: "Không thể dịch tự động lúc này, tin nhắn vẫn được gửi bằng bản gốc.",
    });
  } catch (error) {
    console.error("[/api/translate] Request error:", error);
    return NextResponse.json(
      {
        translatedText: fallbackText,
        translated: false,
        warning: "Không thể dịch tự động lúc này, tin nhắn vẫn được gửi bằng bản gốc.",
      },
      { status: 200 }
    );
  }
}
