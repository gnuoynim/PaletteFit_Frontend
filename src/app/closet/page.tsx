"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { API, apiFetch, CLOSET_STORAGE_KEY, type ColorItem, type ClothingItem } from "@/lib/api";

const FIT_BADGE: Record<string, string> = {
  "잘 어울림": "bg-emerald-100 text-emerald-700",
  "애매함": "bg-amber-100 text-amber-700",
  "비추천": "bg-red-100 text-red-700",
};

const SCORE_COLOR = (score: number) => {
  if (score >= 75) return "text-emerald-600";
  if (score >= 50) return "text-amber-600";
  return "text-red-600";
};

const SCORE_BAR = (score: number) => {
  if (score >= 75) return "bg-emerald-400";
  if (score >= 50) return "bg-amber-400";
  return "bg-red-400";
};

interface ToneInfo {
  season: string;
  undertone: string;
  bestColors: ColorItem[];
  worstColors: ColorItem[];
}

type FitFilter = "all" | "잘 어울림" | "애매함" | "비추천";
type SortMode = "score_desc" | "recent";

export default function ClosetPage() {
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [hasTone, setHasTone] = useState<boolean | null>(null);
  const [toneInfo, setToneInfo] = useState<ToneInfo | null>(null);
  const [fitFilter, setFitFilter] = useState<FitFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("score_desc");
  const fileRef = useRef<HTMLInputElement>(null);

  // 마운트 시 localStorage에서 옷장 + 톤 로드
  useEffect(() => {
    const saved = localStorage.getItem(CLOSET_STORAGE_KEY);
    if (saved) {
      try { setItems(JSON.parse(saved)); } catch { /* ignore */ }
    }
    apiFetch(`${API.tone.current}`)
      .then(async (r) => {
        if (r.ok) {
          const data = await r.json();
          setHasTone(true);
          setToneInfo({
            season: data.season || "",
            undertone: data.undertone || "",
            bestColors: data.bestColors || [],
            worstColors: data.worstColors || [],
          });
        } else {
          setHasTone(false);
        }
      })
      .catch(() => setHasTone(false));
  }, []);

  const persist = (next: ClothingItem[]) => {
    setItems(next);
    localStorage.setItem(CLOSET_STORAGE_KEY, JSON.stringify(next));
  };

  const resizeImage = (file: File, maxSize = 800): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width > height) { height = (height / width) * maxSize; width = maxSize; }
            else { width = (width / height) * maxSize; height = maxSize; }
          }
          canvas.width = width;
          canvas.height = height;
          canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.8));
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    try {
      const newItems: ClothingItem[] = [];
      for (let i = 0; i < files.length; i++) {
        const imageData = await resizeImage(files[i]);
        const res = await apiFetch(`${API.closet.analyze}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: imageData }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          if (res.status === 400 && err?.detail?.includes("톤 분석")) {
            setHasTone(false);
            alert("퍼스널 톤 분석을 먼저 진행해주세요!");
            return;
          }
          alert("분석에 실패했습니다. 다시 시도해주세요.");
          continue;
        }
        const data = await res.json();
        newItems.push({
          id: Date.now().toString() + i,
          imageUrl: imageData,
          category: data.category || "기타",
          label: data.label || "기타 아이템",
          color: data.color || "알 수 없음",
          colorHex: data.colorHex || "#888888",
          secondaryColor: data.secondaryColor,
          secondaryHex: data.secondaryHex,
          fit: data.fit || "애매함",
          score: data.score ?? 50,
          reasonTags: data.reasonTags || [],
          suggestion: data.suggestion || "",
          matchingRecommendation: data.matchingRecommendation || "",
          addedAt: Date.now() + i,
        });
      }
      persist([...newItems, ...items]);
    } catch {
      alert("옷 분석에 실패했습니다. 백엔드 서버를 확인해주세요.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeItem = (id: string) => {
    persist(items.filter((item) => item.id !== id));
  };

  // 통계
  const stats = useMemo(() => {
    const total = items.length;
    const good = items.filter((i) => i.fit === "잘 어울림").length;
    const meh = items.filter((i) => i.fit === "애매함").length;
    const bad = items.filter((i) => i.fit === "비추천").length;
    const matchRate = total > 0 ? Math.round((good / total) * 100) : 0;
    return { total, good, meh, bad, matchRate };
  }, [items]);

  // TOP 3 (점수 높은 순, 잘 어울림만)
  const top3 = useMemo(() => {
    return [...items]
      .filter((i) => i.fit === "잘 어울림")
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [items]);

  // 필터 + 정렬 적용
  const visibleItems = useMemo(() => {
    let arr = items;
    if (fitFilter !== "all") arr = arr.filter((i) => i.fit === fitFilter);
    if (sortMode === "score_desc") arr = [...arr].sort((a, b) => b.score - a.score);
    else arr = [...arr].sort((a, b) => b.addedAt - a.addedAt);
    return arr;
  }, [items, fitFilter, sortMode]);

  // 톤 없는 경우
  if (hasTone === false) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-1">내 옷장</h1>
        <p className="text-stone-500 text-sm mb-8">사고 싶은 옷·가지고 있는 옷의 톤 궁합을 한곳에서</p>
        <div className="text-center py-16">
          <div className="text-5xl mb-4">🎨</div>
          <h2 className="text-lg font-bold text-stone-800 mb-2">퍼스널 톤 분석이 필요해요</h2>
          <p className="text-sm text-stone-500 mb-6 leading-relaxed">
            옷 궁합을 분석하려면 먼저 나의 퍼스널 톤을<br />
            분석하거나 선택해주세요
          </p>
          <a href="/tone" className="inline-block px-6 py-3 bg-amber-700 text-white rounded-xl font-medium text-sm">
            톤 분석하러 가기
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 pb-24">
      {/* 헤더 */}
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-bold">내 옷장</h1>
        <label className="px-4 py-2 bg-amber-700 text-white text-sm rounded-xl font-medium cursor-pointer">
          {uploading ? "분석 중..." : "+ 옷 추가"}
          <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleUpload} className="hidden" disabled={uploading} />
        </label>
      </div>
      <p className="text-stone-500 text-xs mb-4">
        {toneInfo ? `${toneInfo.season} 기준으로 분석돼요` : "옷 사진을 추가하면 톤 궁합 점수가 매겨져요"}
      </p>

      {/* 옷장 통계 카드 */}
      {items.length > 0 && (
        <div className="bg-gradient-to-br from-amber-50 to-stone-50 border border-amber-200 rounded-2xl p-4 mb-4">
          <div className="flex items-baseline gap-2 mb-3">
            <span className="text-2xl font-bold text-stone-800">{stats.total}</span>
            <span className="text-xs text-stone-500">벌 분석됨</span>
            <span className="ml-auto text-xs font-semibold text-amber-700">톤 적합도 {stats.matchRate}%</span>
          </div>
          <div className="flex w-full h-2 rounded-full overflow-hidden bg-stone-200">
            {stats.good > 0 && <div className="bg-emerald-400" style={{ width: `${(stats.good / stats.total) * 100}%` }} />}
            {stats.meh > 0 && <div className="bg-amber-400" style={{ width: `${(stats.meh / stats.total) * 100}%` }} />}
            {stats.bad > 0 && <div className="bg-red-400" style={{ width: `${(stats.bad / stats.total) * 100}%` }} />}
          </div>
          <div className="flex justify-between mt-2 text-[11px] text-stone-600">
            <span><span className="text-emerald-600 font-semibold">잘 어울림 {stats.good}</span></span>
            <span><span className="text-amber-600 font-semibold">애매함 {stats.meh}</span></span>
            <span><span className="text-red-600 font-semibold">비추천 {stats.bad}</span></span>
          </div>
        </div>
      )}

      {/* TOP 3 — 내 톤에 가장 잘 받는 옷 */}
      {top3.length > 0 && (
        <div className="mb-4">
          <p className="text-sm font-semibold text-stone-800 mb-2">⭐ 내 톤에 가장 잘 받는 옷 TOP {top3.length}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {top3.map((it, i) => (
              <div key={it.id} className="flex-shrink-0 w-28 bg-white border border-amber-200 rounded-xl overflow-hidden">
                <div className="relative w-28 h-28 bg-stone-100">
                  {it.imageUrl ? (
                    <img src={it.imageUrl} alt={it.label} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-3xl">👕</div>
                  )}
                  <div className="absolute top-1 left-1 bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">#{i + 1}</div>
                </div>
                <div className="p-2">
                  <p className={`text-xs font-bold ${SCORE_COLOR(it.score)}`}>{it.score}점</p>
                  <p className="text-[11px] text-stone-600 truncate">{it.label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 필터 + 정렬 */}
      {items.length > 0 && (
        <div className="flex items-center justify-between mb-3 gap-2">
          <div className="flex gap-1.5 overflow-x-auto">
            {([
              { k: "all", label: `전체 ${stats.total}` },
              { k: "잘 어울림", label: `잘 어울림 ${stats.good}` },
              { k: "애매함", label: `애매함 ${stats.meh}` },
              { k: "비추천", label: `비추천 ${stats.bad}` },
            ] as { k: FitFilter; label: string }[]).map((f) => (
              <button
                key={f.k}
                onClick={() => setFitFilter(f.k)}
                className={`px-3 py-1 rounded-full text-xs whitespace-nowrap transition-colors ${
                  fitFilter === f.k ? "bg-amber-700 text-white font-semibold" : "bg-stone-100 text-stone-600"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="text-xs bg-stone-100 px-2 py-1 rounded-lg text-stone-600"
          >
            <option value="score_desc">점수순</option>
            <option value="recent">최근순</option>
          </select>
        </div>
      )}

      {/* 옷 목록 */}
      {items.length === 0 ? (
        <div className="text-center py-20 text-stone-400">
          <div className="text-5xl mb-3">👕</div>
          <p className="font-medium">아직 옷장이 비어있어요</p>
          <p className="text-sm mt-1">옷 사진을 추가하면 톤 궁합을 분석해드려요</p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="text-center py-12 text-stone-400 text-sm">
          이 카테고리에 해당하는 옷이 없어요
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {visibleItems.map((item) => (
            <div key={item.id} className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-sm">
              <div className="relative aspect-square bg-stone-100">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.label} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-4xl">👕</div>
                )}
                <button
                  onClick={() => removeItem(item.id)}
                  className="absolute top-1 right-1 w-6 h-6 bg-black/50 text-white rounded-full text-xs flex items-center justify-center"
                  aria-label="삭제"
                >
                  ×
                </button>
                <span
                  className={`absolute top-1 left-1 text-[10px] px-1.5 py-0.5 rounded-full font-medium ${FIT_BADGE[item.fit] || "bg-stone-100 text-stone-600"}`}
                >
                  {item.fit}
                </span>
              </div>
              <div className="p-2.5">
                <div className="flex items-baseline justify-between mb-1">
                  <span className={`text-sm font-bold ${SCORE_COLOR(item.score)}`}>{item.score}점</span>
                  <span className="text-[10px] text-stone-400">{item.category}</span>
                </div>
                <p className="text-xs text-stone-700 truncate mb-1.5" title={item.label}>{item.label}</p>
                <div className="w-full h-1 bg-stone-100 rounded-full overflow-hidden mb-2">
                  <div className={`h-full rounded-full ${SCORE_BAR(item.score)}`} style={{ width: `${item.score}%` }} />
                </div>
                <div className="flex items-center gap-1">
                  <div className="w-3 h-3 rounded-full border border-stone-200" style={{ backgroundColor: item.colorHex }} />
                  <span className="text-[11px] text-stone-500 truncate">{item.color}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
