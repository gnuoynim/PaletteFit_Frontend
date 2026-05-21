const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

export const API = {
  tone: {
    current: `${API_BASE}/api/tone/current`,
    analyze: `${API_BASE}/api/tone/analyze`,
    update: `${API_BASE}/api/tone/update`,
  },
  closet: {
    analyze: `${API_BASE}/api/closet/analyze`,
  },
  agent: `${API_BASE}/api/agent`,
  demo: {
    seed: `${API_BASE}/api/demo/seed`,
  },
} as const;

const SESSION_KEY = "palettefit_session_id";

/** 브라우저당 안정적인 UUID. 없으면 생성해서 localStorage에 저장. */
export function getSessionId(): string {
  if (typeof window === "undefined") return "";
  let sid = localStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = (crypto.randomUUID?.() ?? `s-${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9_-]/g, "");
    localStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

/** 모든 API 호출에 X-Session-Id를 자동 첨부하는 fetch 래퍼. */
export function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const sid = getSessionId();
  if (sid && !headers.has("X-Session-Id")) headers.set("X-Session-Id", sid);
  return fetch(input, { ...init, headers });
}

/** 톤 분석 결과의 개인 맞춤 색상 항목. */
export interface ColorItem {
  hex: string;
  name?: string;
  reason?: string;
}

/** 옷장에 저장되는 분석된 옷 한 벌. localStorage `palettefit_closet`에 보관. */
export interface ClothingItem {
  id: string;
  imageUrl: string;
  category: string;
  label: string;
  color: string;
  colorHex: string;
  secondaryColor?: string;
  secondaryHex?: string;
  fit: "잘 어울림" | "애매함" | "비추천";
  score: number;
  reasonTags?: string[];
  suggestion?: string;
  matchingRecommendation?: string;
  addedAt: number;
}

/** 백엔드 agent에 전달할 옷장 요약 — 토큰 절약용. */
export interface ClothingItemSummary {
  label: string;
  color: string;
  category: string;
  fit: string;
  score: number;
}

export const CLOSET_STORAGE_KEY = "palettefit_closet";

export function toSummary(item: ClothingItem): ClothingItemSummary {
  return {
    label: item.label,
    color: item.color,
    category: item.category,
    fit: item.fit,
    score: item.score,
  };
}
