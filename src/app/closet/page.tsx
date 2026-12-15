"use client";

import Link from "next/link";
import { useState, useRef, useEffect, useMemo } from "react";
import {
  API, apiFetch, CLOSET_STORAGE_KEY, explainClosetItem, saveCloset, syncClosetToTone, toClothingItem,
  type ColorItem, type ClothingItem,
} from "@/lib/api";
import { makeThumbnail, resizeImage } from "@/lib/image";
import { ColorText } from "@/components/ColorText";
import ItemArt from "@/components/ItemArt";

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
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string>("");
  // 톤이 바뀌어 옷 점수를 다시 매겼을 때 한 줄 안내
  const [resynced, setResynced] = useState<string | null>(null);
  // 다시 매긴 옷의 AI 설명을 받아오는 중인 옷 id
  const [explaining, setExplaining] = useState<string | null>(null);

  // 옷 상세 열기 — 톤을 바꿔 규칙 설명만 있는 옷이면 그 옷 하나만 AI 설명을 새로 받아온다
  const openItem = async (item: ClothingItem) => {
    setSelected(item);
    if (item.explainedBy !== "rule" || explaining) return;
    setExplaining(item.id);
    const updated = await explainClosetItem(item);
    setExplaining(null);
    if (!updated) return;
    setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    setSelected((cur) => (cur && cur.id === updated.id ? updated : cur));
  };
  const [selected, setSelected] = useState<ClothingItem | null>(null);
  // 상세 시트 문장 속 색 이름은 이 옷의 실제 색으로
  const selColors = selected?.color ? { [selected.color]: selected.colorHex } : undefined;
  // '+ 옷 추가' 시트 — 파일 고르기 또는 끌어다 놓기
  const [showAdd, setShowAdd] = useState(false);
  const [zoneOver, setZoneOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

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
          // 옷을 분석한 뒤 톤을 바꿨으면 지금 톤 기준으로 다시 매긴다
          const synced = await syncClosetToTone(data.toneKey);
          if (synced) {
            setItems(synced.items);
            setResynced(`톤이 바뀌어서 ${data.season} 기준으로 옷 ${synced.changed}벌 점수를 다시 매겼어요`);
          }
        } else {
          setHasTone(false);
        }
      })
      .catch(() => setHasTone(false));
  }, []);

  const persist = (next: ClothingItem[]) => {
    if (!saveCloset(next)) {
      setError("브라우저 저장 공간이 가득 찼어요. 안 쓰는 옷을 지운 뒤 다시 추가해주세요.");
      return;
    }
    setItems(next);
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) uploadFiles(files);
  };

  // 사진 선택·끌어다 놓기 공통 — 여러 장이면 한 장씩 차례로 분석
  const uploadFiles = async (files: File[]) => {
    if (uploading) return;

    setUploading(true);
    setShowAdd(false);
    setError(null);
    const newItems: ClothingItem[] = [];
    let failed = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        setProgress(files.length > 1 ? ` ${i + 1}/${files.length}` : "");
        let imageData: string;
        try {
          imageData = await resizeImage(files[i]);
        } catch {
          failed++;
          continue;
        }
        const res = await apiFetch(`${API.closet.analyze}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: imageData }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          if (res.status === 400 && String(err?.detail ?? "").includes("톤 분석")) {
            setHasTone(false);
            return;
          }
          if (res.status === 429) {
            setError("요청이 많아 잠시 쉬어가요. 1분쯤 뒤에 나머지를 다시 올려주세요.");
            break;
          }
          failed++;
          continue;
        }
        const data = await res.json();
        newItems.push({ ...toClothingItem(data, await makeThumbnail(imageData)), status: "owned" });
      }
      if (failed > 0) {
        setError(`${failed}장은 분석하지 못했어요. 옷이 또렷하게 보이는 JPG·PNG 사진으로 다시 시도해주세요.`);
      }
    } catch {
      setError("서버에 연결하지 못했어요. 잠시 후 다시 시도해주세요.");
    } finally {
      if (newItems.length > 0) {
        persist([...newItems, ...items]);
      }
      setUploading(false);
      setProgress("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeItem = (id: string) => {
    persist(items.filter((item) => item.id !== id));
    setSelected(null);
  };

  const tabItems = items;

  // 통계
  const stats = useMemo(() => {
    const total = tabItems.length;
    const good = tabItems.filter((i) => i.fit === "잘 어울림").length;
    const meh = tabItems.filter((i) => i.fit === "애매함").length;
    const bad = tabItems.filter((i) => i.fit === "비추천").length;
    const matchRate = total > 0 ? Math.round((good / total) * 100) : 0;
    return { total, good, meh, bad, matchRate };
  }, [tabItems]);

  // TOP 3 (점수 높은 순, 잘 어울림만)
  const top3 = useMemo(() => {
    return [...tabItems]
      .filter((i) => i.fit === "잘 어울림")
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [tabItems]);

  // 필터 + 정렬 적용
  const visibleItems = useMemo(() => {
    let arr = tabItems;
    if (fitFilter !== "all") arr = arr.filter((i) => i.fit === fitFilter);
    if (sortMode === "score_desc") arr = [...arr].sort((a, b) => b.score - a.score);
    else arr = [...arr].sort((a, b) => b.addedAt - a.addedAt);
    return arr;
  }, [tabItems, fitFilter, sortMode]);

  // 톤 없는 경우
  if (hasTone === false) {
    return (
      <div className="page">
        <h1 className="text-2xl font-bold mb-1">내 옷장</h1>
        <p className="text-stone-500 text-sm mb-8">사고 싶은 옷·가지고 있는 옷의 톤 궁합을 한곳에서</p>
        <div className="text-center py-16">
          <div className="text-5xl mb-4">🎨</div>
          <h2 className="text-lg font-bold text-stone-800 mb-2">퍼스널 톤 분석이 필요해요</h2>
          <p className="text-sm text-stone-500 mb-6 leading-relaxed">
            옷 궁합을 분석하려면 먼저 나의 퍼스널 톤을<br />
            분석하거나 선택해주세요
          </p>
          <div className="flex flex-col items-center gap-2">
            <Link href="/tone" className="inline-block px-6 py-3 bg-amber-700 text-white rounded-xl font-medium text-sm">
              톤 분석하러 가기
            </Link>
            <Link href="/" className="text-xs text-stone-400 underline">
              AI 에이전트에서 데모 톤으로 먼저 체험하기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="page relative min-h-dvh"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragging(false);
      }}
      onDrop={(e) => {
        setDragging(false);
        if (e.defaultPrevented) return; // 사진 칸(DropZone)이 이미 처리함
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
        if (files.length) uploadFiles(files);
        else setError("이미지 파일만 놓을 수 있어요.");
      }}
    >
      {dragging && !showAdd && tabItems.length > 0 && (
        <div className="fixed inset-0 z-[60] bg-amber-700/10 border-2 border-dashed border-amber-600 flex items-center justify-center pointer-events-none">
          <div className="bg-white px-5 py-4 rounded-2xl shadow text-center">
            <p className="text-3xl mb-1">👕</p>
            <p className="text-sm font-semibold text-amber-800">놓으면 옷장에 추가하고 톤 점수를 매겨요</p>
            <p className="text-[11px] text-stone-500 mt-0.5">여러 장도 한 번에 가능</p>
          </div>
        </div>
      )}
      {/* 헤더 */}
      <div className="flex items-center justify-between mb-1">
        <h1 className="text-2xl font-bold">내 옷장</h1>
        <button
          onClick={() => setShowAdd(true)}
          disabled={uploading}
          className="px-4 py-2 bg-amber-700 text-white text-sm rounded-xl font-medium disabled:opacity-70"
        >
          {uploading ? `분석 중${progress}...` : "+ 옷 추가"}
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleUpload} className="hidden" disabled={uploading} />
      </div>
      <p className="text-stone-500 text-xs mb-3">
        {toneInfo ? `${toneInfo.season} 기준으로 분석돼요` : "옷 사진을 추가하면 톤 궁합 점수가 매겨져요"}
      </p>

      <p className="text-[11px] text-stone-400 mb-4">가진 옷을 올려두면 톤 적합도와 중복 구매 확인의 기준이 돼요</p>

      {error && (
        <div className="mb-4 flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl px-3 py-2.5">
          <span className="flex-1 leading-relaxed">{error}</span>
          <button onClick={() => setError(null)} className="text-red-400" aria-label="닫기">×</button>
        </div>
      )}

      {resynced && (
        <div className="mb-4 flex items-start gap-2 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl px-3 py-2.5">
          <span className="flex-1 leading-relaxed">🔄 {resynced}</span>
          <button onClick={() => setResynced(null)} className="text-amber-700/60" aria-label="닫기">×</button>
        </div>
      )}

      {/* 옷장 통계 카드 */}
      {tabItems.length > 0 && (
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
              <button
                key={it.id}
                onClick={() => openItem(it)}
                className="flex-shrink-0 w-28 bg-white border border-amber-200 rounded-xl overflow-hidden text-left"
              >
                <div className="relative w-28 h-28 bg-stone-100">
                  {it.imageUrl ? (
                    <img src={it.imageUrl} alt={it.label} className="w-full h-full object-cover" />
                  ) : (
                    <ItemArt colorHex={it.colorHex} category={it.category} label={it.label} />
                  )}
                  <div className="absolute top-1 left-1 bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">#{i + 1}</div>
                </div>
                <div className="p-2">
                  <p className={`text-xs font-bold ${SCORE_COLOR(it.score)}`}>{it.score}점</p>
                  <p className="text-[11px] text-stone-600 truncate"><ColorText text={it.label} extra={{ [it.color]: it.colorHex }} /></p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 필터 + 정렬 */}
      {tabItems.length > 0 && (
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
      {tabItems.length === 0 ? (
        <DropZone
          over={zoneOver}
          setOver={setZoneOver}
          disabled={uploading}
          onPick={() => fileRef.current?.click()}
          onFiles={uploadFiles}
          onReject={() => setError("이미지 파일만 놓을 수 있어요.")}
          big
        />
      ) : visibleItems.length === 0 ? (
        <div className="text-center py-12 text-stone-400 text-sm">
          이 카테고리에 해당하는 옷이 없어요
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              onClick={() => openItem(item)}
              className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-sm cursor-pointer"
            >
              <div className="relative aspect-square bg-stone-100">
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.label} className="w-full h-full object-cover" />
                ) : (
                  <ItemArt colorHex={item.colorHex} category={item.category} label={item.label} />
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`${item.label}을(를) 옷장에서 지울까요?`)) removeItem(item.id);
                  }}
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
                <p className="text-xs text-stone-700 truncate mb-1.5" title={item.label}><ColorText text={item.label} extra={{ [item.color]: item.colorHex }} /></p>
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
      {/* 옷 추가 시트 — 눌러서 파일 고르기 / 끌어다 놓기 */}
      {showAdd && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-end justify-center" onClick={() => setShowAdd(false)}>
          <div className="bg-white w-full max-w-lg rounded-t-3xl sheet-pad shadow-xl" onClick={(e) => e.stopPropagation()}>
            <SheetHandle />
            <div className="flex items-center justify-between mb-4">
              <p className="text-base font-bold text-stone-800">옷 추가</p>
              <button onClick={() => setShowAdd(false)} className="text-stone-400 text-xl leading-none" aria-label="닫기">×</button>
            </div>
            <DropZone
              over={zoneOver}
              setOver={setZoneOver}
              disabled={uploading}
              onPick={() => fileRef.current?.click()}
              onFiles={uploadFiles}
              onReject={() => setError("이미지 파일만 놓을 수 있어요.")}
              big
            />
          </div>
        </div>
      )}

      {/* 상세 시트 — 점수의 이유를 보여줌 */}
      {selected && (
        <div className="fixed inset-0 z-[70] bg-black/40 flex items-end justify-center" onClick={() => setSelected(null)}>
          <div
            className="bg-white w-full max-w-lg rounded-t-3xl sheet-pad shadow-xl max-h-[85dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <SheetHandle />
            <div className="flex gap-3 mb-4">
              <div className="w-20 h-20 rounded-xl bg-stone-100 overflow-hidden flex-shrink-0 flex items-center justify-center text-3xl">
                {selected.imageUrl ? (
                  <img src={selected.imageUrl} alt={selected.label} className="w-full h-full object-cover" />
                ) : (
                  <ItemArt colorHex={selected.colorHex} category={selected.category} label={selected.label} />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-stone-800"><ColorText text={selected.label} extra={selColors} /></p>
                <p className="text-xs text-stone-500 mb-1 flex items-center gap-1">
                  <span className="inline-block w-3 h-3 rounded-full border border-stone-200" style={{ backgroundColor: selected.colorHex }} />
                  {selected.color} · {selected.category}
                </p>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${FIT_BADGE[selected.fit] || ""}`}>
                  {selected.fit} {selected.score}점
                </span>
              </div>
            </div>
            {explaining === selected.id && (
              <p className="text-[11px] text-amber-800 mb-2 flex items-center gap-1.5">
                <span className="inline-block w-3 h-3 border-2 border-amber-700/30 border-t-amber-700 rounded-full animate-spin" aria-hidden />
                바뀐 톤 기준으로 AI 설명을 다시 쓰는 중…
              </p>
            )}
            {selected.headline && <p className="text-sm font-semibold text-stone-800 mb-2 leading-snug"><ColorText text={selected.headline} extra={selColors} /></p>}
            {selected.reason && <p className="text-xs text-stone-600 leading-relaxed mb-2"><ColorText text={selected.reason} extra={selColors} /></p>}
            {(selected.tip || selected.suggestion) && (
              <p className="text-xs text-stone-700 font-medium leading-relaxed mb-3"><ColorText text={selected.tip || selected.suggestion} extra={selColors} /></p>
            )}
            {!selected.headline && !selected.reason && !selected.tip && !selected.suggestion && (
              <p className="text-xs text-stone-400 mb-3">
                {toneInfo ? `${toneInfo.season} 기준 점수예요.` : ""} 자세한 설명은 새로 분석한 옷부터 저장돼요.
              </p>
            )}
            {selected.reasonTags && selected.reasonTags.length > 0 && (
              <div className="flex flex-wrap gap-1 mb-4">
                {selected.reasonTags.map((t, j) => (
                  <span key={j} className="text-[10px] px-1.5 py-0.5 bg-stone-100 text-stone-500 rounded">{t}</span>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  if (window.confirm(`${selected.label}을(를) 옷장에서 지울까요?`)) removeItem(selected.id);
                }}
                className="flex-1 py-2.5 rounded-xl bg-stone-100 text-stone-500 text-sm"
              >
                삭제
              </button>
              <button onClick={() => setSelected(null)} className="flex-1 py-2.5 rounded-xl bg-amber-700 text-white text-sm font-medium">
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 바텀 시트 맨 위 손잡이 — 시트라는 걸 한눈에 알게 한다
function SheetHandle() {
  return <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-200" aria-hidden />;
}

// 사진 넣는 칸 — 눌러서 파일 고르기, 또는 사진을 끌어다 놓기
function DropZone({
  over, setOver, disabled, onPick, onFiles, onReject, big,
}: {
  over: boolean;
  setOver: (v: boolean) => void;
  disabled: boolean;
  onPick: () => void;
  onFiles: (files: File[]) => void;
  onReject: () => void;
  big?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.stopPropagation();
        if (!over) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault(); // 페이지 전체 드롭 처리는 defaultPrevented를 보고 건너뜀
        setOver(false);
        const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
        if (files.length) onFiles(files);
        else onReject();
      }}
      className={`w-full flex flex-col items-center justify-center rounded-2xl border-2 border-dashed transition-colors ${
        big ? "py-12" : "py-6"
      } ${over ? "border-amber-600 bg-amber-50" : "border-stone-300 bg-stone-50 hover:bg-stone-100"} disabled:opacity-60`}
    >
      <span className="text-4xl mb-2">{over ? "📥" : "👕"}</span>
      <span className="text-sm font-semibold text-stone-700">
        {over ? "놓으면 바로 분석해요" : "사진을 여기로 끌어다 놓으세요"}
      </span>
      <span className="text-xs text-stone-500 mt-1">
        또는 <span className="text-amber-700 font-semibold underline">눌러서 파일 고르기</span> · 여러 장도 한 번에
      </span>
    </button>
  );
}
