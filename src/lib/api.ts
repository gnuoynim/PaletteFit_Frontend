const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8001";

export const API = {
  tone: {
    current: `${API_BASE}/api/tone/current`,
    analyze: `${API_BASE}/api/tone/analyze`,
    update: `${API_BASE}/api/tone/update`,
  },
  closet: {
    analyze: `${API_BASE}/api/closet/analyze`,
    rescore: `${API_BASE}/api/closet/rescore`,
    explain: `${API_BASE}/api/closet/explain`,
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
  /** AI 브리핑 — 한 줄 판단 / 이유 / 팁 */
  headline?: string;
  reason?: string;
  tip?: string;
  /** 옷 상태 — 지금 화면은 owned(가진 옷)만 만든다. wish·passed는 예전 데이터 호환용. */
  status?: ClothingStatus;
  /** 이 점수를 매길 때 쓴 톤의 지문(서버가 줌). 지금 톤과 다르면 다시 매긴다. */
  toneKey?: string;
  /** "rule" = 톤을 바꿔 다시 매기면서 규칙으로 쓴 짧은 설명. 상세 창을 열 때 AI 설명으로 바꾼다. */
  explainedBy?: "rule";
  addedAt: number;
}

export type ClothingStatus = "owned" | "wish" | "passed";

export const statusOf = (item: ClothingItem): ClothingStatus => item.status ?? "owned";

/** 분석 API 응답 → 옷장 아이템. 채팅·옷장 페이지가 같은 규칙으로 저장하도록 한 곳에 둔다. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function toClothingItem(data: Record<string, any>, imageUrl: string): ClothingItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    imageUrl,
    label: data.label || "기타 아이템",
    color: data.color || "알 수 없음",
    colorHex: data.colorHex || "#888888",
    secondaryColor: data.secondaryColor,
    secondaryHex: data.secondaryHex,
    category: data.category || "기타",
    fit: data.fit || "애매함",
    score: data.score ?? 50,
    reasonTags: data.reasonTags || [],
    suggestion: data.suggestion || "",
    matchingRecommendation: data.matchingRecommendation || "",
    headline: data.headline || "",
    reason: data.reason || "",
    tip: data.tip || "",
    toneKey: data.toneKey || undefined,
    addedAt: Date.now(),
  };
}

/** 옷장 저장. 용량 초과 시 false — 호출부에서 안내한다. */
export function saveCloset(items: ClothingItem[]): boolean {
  try {
    localStorage.setItem(CLOSET_STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

/**
 * 톤이 바뀌었으면 옷장 옷 점수를 새 톤 기준으로 다시 매긴다.
 * 옷마다 저장된 toneKey와 지금 톤의 toneKey를 비교해 다른 옷만 서버에 보낸다(사진·AI 없이 색만으로 계산).
 * 바뀐 게 없거나 실패하면 null. 성공하면 저장까지 하고 새 목록과 다시 매긴 벌 수를 돌려준다.
 */
export async function syncClosetToTone(currentKey: string | undefined): Promise<{ items: ClothingItem[]; changed: number } | null> {
  if (!currentKey) return null;
  let list: ClothingItem[];
  try {
    list = JSON.parse(localStorage.getItem(CLOSET_STORAGE_KEY) || "[]");
  } catch {
    return null;
  }
  const stale = list.filter((i) => i.toneKey !== currentKey && HEX_RE.test(i.colorHex || ""));
  if (stale.length === 0) return null;
  try {
    const res = await apiFetch(API.closet.rescore, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: stale.map((i) => ({ id: i.id, colorHex: i.colorHex, color: i.color || "", category: i.category || "기타" })),
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const byId = new Map<string, any>((data.items || []).map((r: any) => [r.id, r]));
    // 다시 읽어서 합친다 — 요청 사이에 옷이 추가·삭제됐어도 잃지 않게
    let latest: ClothingItem[] = list;
    try { latest = JSON.parse(localStorage.getItem(CLOSET_STORAGE_KEY) || "[]"); } catch { /* ignore */ }
    const next = latest.map((i) => {
      const r = byId.get(i.id);
      if (!r) return i;
      return {
        ...i,
        score: r.score, fit: r.fit, reasonTags: r.reasonTags || [],
        headline: r.headline || "", reason: r.reason || "", tip: r.tip || "", suggestion: r.suggestion || "",
        matchingRecommendation: "",
        toneKey: data.toneKey,
        explainedBy: "rule" as const,
      };
    });
    if (!saveCloset(next)) return null;
    return { items: next, changed: byId.size };
  } catch {
    return null;
  }
}

/**
 * 다시 매긴 옷(explainedBy: "rule")의 설명을 지금 톤 기준 AI 설명으로 바꾼다. 그 옷 하나만, 상세 창을 열 때.
 * 성공하면 저장까지 하고 바뀐 옷을 돌려준다. 실패하면 null — 화면은 규칙 설명을 그대로 쓴다.
 */
export async function explainClosetItem(item: ClothingItem): Promise<ClothingItem | null> {
  try {
    const res = await apiFetch(API.closet.explain, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ colorHex: item.colorHex, color: item.color || "", category: item.category || "기타", label: item.label || "" }),
    });
    if (!res.ok) return null;
    const r = await res.json();
    const updated: ClothingItem = {
      ...item,
      score: r.score, fit: r.fit, reasonTags: r.reasonTags || item.reasonTags,
      headline: r.headline || item.headline, reason: r.reason || item.reason, tip: r.tip || item.tip,
      toneKey: r.toneKey, explainedBy: undefined,
    };
    let list: ClothingItem[] = [];
    try { list = JSON.parse(localStorage.getItem(CLOSET_STORAGE_KEY) || "[]"); } catch { /* ignore */ }
    saveCloset(list.map((i) => (i.id === item.id ? updated : i)));
    return updated;
  } catch {
    return null;
  }
}

/** 백엔드 agent에 전달할 옷장 요약 — 토큰 절약용. */
export interface ClothingItemSummary {
  label: string;
  color: string;
  category: string;
  fit: string;
  score: number;
  colorHex: string;
  status: ClothingStatus;
}

export const CLOSET_STORAGE_KEY = "palettefit_closet";

export function toSummary(item: ClothingItem): ClothingItemSummary {
  return {
    label: item.label,
    color: item.color,
    category: item.category,
    fit: item.fit,
    score: item.score,
    colorHex: item.colorHex,
    status: "owned", // 옷장의 옷은 모두 가진 옷 (예전 살래요·패스 데이터도 지금은 한 목록으로 보인다)
  };
}
