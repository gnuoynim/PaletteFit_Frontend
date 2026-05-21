"use client";

import { useState, useRef, useEffect } from "react";
import { API, apiFetch, type ColorItem } from "@/lib/api";

interface ScoreItem {
  score: number;
  reason: string;
}

interface QualityScores {
  lighting: ScoreItem;
  obscuration: ScoreItem;
  makeup: ScoreItem;
  resolution: ScoreItem;
  skinSample: ScoreItem;
  background: ScoreItem;
}

interface UndertoneTest {
  warmScore: number;
  coolScore: number;
  reason: string;
}

interface ToneResult {
  undertone: string;
  brightness: string;
  saturation: string;
  season: string;
  confidence?: string;
  description: string;
  bestColors: ColorItem[];
  worstColors: ColorItem[];
  scores?: Record<string, ScoreItem>;
  drapeImages?: Record<string, string>;
  qualityScores?: QualityScores;
  undertoneTest?: UndertoneTest;
}

const QUALITY_LABELS: Record<keyof QualityScores, string> = {
  lighting: "조명 균일성",
  obscuration: "얼굴 노출",
  makeup: "메이크업",
  resolution: "해상도",
  skinSample: "피부 샘플",
  background: "배경 반사",
};

const CONFIDENCE_STYLE: Record<string, string> = {
  "높음": "bg-emerald-100 text-emerald-700",
  "보통": "bg-amber-100 text-amber-700",
  "낮음": "bg-red-100 text-red-700",
};

const SEASON_COLORS: Record<string, string> = {
  "봄 웜톤": "from-yellow-200 to-orange-300",
  "여름 쿨톤": "from-pink-200 to-blue-300",
  "가을 웜톤": "from-orange-300 to-amber-600",
  "겨울 쿨톤": "from-blue-300 to-indigo-400",
};

const SEASON_EMOJI: Record<string, string> = {
  "봄 웜톤": "🌸",
  "여름 쿨톤": "🌊",
  "가을 웜톤": "🍂",
  "겨울 쿨톤": "❄️",
};

const SEASON_ORDER = ["봄 웜톤", "여름 쿨톤", "가을 웜톤", "겨울 쿨톤"];

const c = (hex: string, name: string): ColorItem => ({ hex, name });

const SEASONS = [
  {
    season: "봄 웜톤",
    undertone: "웜톤",
    brightness: "라이트",
    saturation: "클리어",
    description: "밝고 화사한 따뜻한 톤. 피치, 코랄, 아이보리가 잘 어울려요.",
    bestColors: [c("#FF9966", "코랄"), c("#FFB347", "살구"), c("#FFDAB9", "피치"), c("#F5C6AA", "라이트살몬"), c("#E8A87C", "웜베이지"), c("#FFE4B5", "버터옐로우")],
    worstColors: [c("#000000", "블랙"), c("#1C1C1C", "차콜"), c("#4A0E4E", "딥퍼플")],
  },
  {
    season: "여름 쿨톤",
    undertone: "쿨톤",
    brightness: "라이트",
    saturation: "소프트",
    description: "부드럽고 차분한 시원한 톤. 라벤더, 로즈, 파스텔이 잘 어울려요.",
    bestColors: [c("#B0C4DE", "소프트블루"), c("#D8BFD8", "소프트모브"), c("#FFB6C1", "베이비핑크"), c("#E6E6FA", "라벤더"), c("#87CEEB", "스카이블루"), c("#DDA0DD", "라이트퍼플")],
    worstColors: [c("#FF4500", "오렌지레드"), c("#FF6600", "비비드오렌지"), c("#8B4513", "다크브라운")],
  },
  {
    season: "가을 웜톤",
    undertone: "웜톤",
    brightness: "딥",
    saturation: "소프트",
    description: "깊고 따뜻한 톤. 카키, 머스타드, 테라코타가 잘 어울려요.",
    bestColors: [c("#CD853F", "카멜"), c("#DAA520", "머스타드"), c("#D2691E", "테라코타"), c("#8B7355", "토프"), c("#BC8F8F", "더스티로즈"), c("#C19A6B", "샌드")],
    worstColors: [c("#FF69B4", "핫핑크"), c("#00FFFF", "시안"), c("#E6E6FA", "라벤더")],
  },
  {
    season: "겨울 쿨톤",
    undertone: "쿨톤",
    brightness: "딥",
    saturation: "클리어",
    description: "선명하고 차가운 톤. 블랙, 화이트, 로얄블루가 잘 어울려요.",
    bestColors: [c("#000000", "블랙"), c("#FFFFFF", "화이트"), c("#4169E1", "로얄블루"), c("#DC143C", "체리레드"), c("#800080", "퍼플"), c("#008080", "틸")],
    worstColors: [c("#F5DEB3", "휘트베이지"), c("#FFDAB9", "피치"), c("#DAA520", "골든로드")],
  },
];

export default function TonePage() {
  const [mode, setMode] = useState<"select" | "ai" | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ToneResult | null>(null);
  const [saved, setSaved] = useState(false);
  const [isAiResult, setIsAiResult] = useState(false);
  const [savedSeason, setSavedSeason] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 저장된 톤이 있는지만 확인 (초기 화면에 안내용)
  useEffect(() => {
    apiFetch(`${API.tone.current}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.season) setSavedSeason(data.season);
      })
      .catch(() => {});
  }, []);

  const resizeImage = (file: File, maxSize = 800): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width > height) {
              height = (height / width) * maxSize;
              width = maxSize;
            } else {
              width = (width / height) * maxSize;
              height = maxSize;
            }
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
    const file = e.target.files?.[0];
    if (!file) return;
    const resized = await resizeImage(file);
    setImage(resized);
  };

  const analyzeTone = async () => {
    if (!image) return;
    setLoading(true);
    try {
      const res = await apiFetch(`${API.tone.analyze}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }),
      });
      if (!res.ok) {
        alert("서버 오류가 발생했습니다. 다시 시도해주세요.");
        return;
      }
      const data = await res.json();
      if (data.error) {
        alert(data.message || "분석에 실패했습니다.");
        return;
      }
      if (!data.season || !data.undertone) {
        alert("분석 결과가 불완전합니다. 얼굴이 잘 보이는 사진으로 다시 시도해주세요.");
        return;
      }
      setResult(data);
      setIsAiResult(true);
      setSaved(false);
    } catch {
      alert("분석에 실패했습니다. 백엔드 서버를 확인해주세요.");
    } finally {
      setLoading(false);
    }
  };

  const selectSeason = async (seasonData: (typeof SEASONS)[number]) => {
    const toneData = {
      season: seasonData.season,
      undertone: seasonData.undertone,
      brightness: seasonData.brightness,
      saturation: seasonData.saturation,
      description: seasonData.description,
      bestColors: seasonData.bestColors,
      worstColors: seasonData.worstColors,
    };
    setResult(toneData);
    setIsAiResult(false);
    // 직접 선택 시 자동 저장
    try {
      const res = await apiFetch(`${API.tone.update}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toneData),
      });
      if (res.ok) {
        setSaved(true);
        setSavedSeason(toneData.season);
      }
    } catch {
      setSaved(false);
    }
  };

  const saveTone = async () => {
    if (!result) return;
    try {
      const res = await apiFetch(`${API.tone.update}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result),
      });
      if (res.ok) {
        setSaved(true);
        setSavedSeason(result.season);
      }
    } catch {
      alert("저장에 실패했습니다.");
    }
  };

  const resetAll = () => {
    setMode(null);
    setImage(null);
    setResult(null);
    setIsAiResult(false);
    setSaved(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  // ─── Result view ───
  if (result) {
    const sortedSeasons = result.scores
      ? [...SEASON_ORDER].sort(
          (a, b) => (result.scores![b]?.score || 0) - (result.scores![a]?.score || 0)
        )
      : [];
    const maxScore = result.scores
      ? Math.max(...Object.values(result.scores).map((s) => s.score))
      : 10;

    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-1">퍼스널 톤 분석</h1>
        <p className="text-stone-500 text-sm mb-5">
          {saved
            ? "저장된 내 퍼스널 톤이에요"
            : isAiResult
            ? "가상 드레이핑 결과에요. 맞다면 저장해주세요!"
            : "선택한 퍼스널 톤이에요. 저장해주세요!"}
        </p>

        {/* Season Card */}
        <div
          className={`bg-gradient-to-br ${
            SEASON_COLORS[result.season] || "from-stone-200 to-stone-400"
          } rounded-2xl p-6 text-center`}
        >
          {isAiResult && (
            <span className="inline-block px-2 py-0.5 bg-white/60 rounded-full text-xs font-medium text-stone-600 mb-2">
              가상 드레이핑 결과
            </span>
          )}
          <p className="text-sm font-medium text-stone-700 mb-1">
            나의 퍼스널 톤
          </p>
          <h2 className="text-3xl font-bold text-stone-900 mb-2">
            {result.season}
          </h2>
          <p className="text-sm text-stone-700">{result.description}</p>
          {result.confidence && isAiResult && (
            <div className="mt-3">
              <span
                className={`inline-block px-3 py-1 rounded-full text-xs font-semibold ${
                  CONFIDENCE_STYLE[result.confidence] ||
                  "bg-stone-100 text-stone-600"
                }`}
              >
                신뢰도: {result.confidence}
              </span>
            </div>
          )}
        </div>

        {/* Detail Tags */}
        <div className="flex gap-2 justify-center mt-4">
          <span className="px-3 py-1 bg-stone-100 rounded-full text-sm">
            {result.undertone}
          </span>
          <span className="px-3 py-1 bg-stone-100 rounded-full text-sm">
            {result.brightness}
          </span>
          <span className="px-3 py-1 bg-stone-100 rounded-full text-sm">
            {result.saturation}
          </span>
        </div>

        {/* Undertone Test (Step 1) */}
        {isAiResult && result.undertoneTest && (
          <div className="mt-4 bg-stone-50 rounded-2xl p-4">
            <h3 className="font-semibold text-sm mb-2">1단계: 웜/쿨 판별</h3>
            <div className="flex gap-3 mb-2">
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-xs font-medium ${result.undertone === "웜톤" ? "text-amber-700" : "text-stone-500"}`}>
                    골드 (웜톤)
                  </span>
                  <span className="text-xs font-bold">{result.undertoneTest.warmScore}/10</span>
                </div>
                <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${result.undertone === "웜톤" ? "bg-amber-500" : "bg-stone-400"}`}
                    style={{ width: `${(result.undertoneTest.warmScore / 10) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-xs font-medium ${result.undertone === "쿨톤" ? "text-blue-600" : "text-stone-500"}`}>
                    실버 (쿨톤)
                  </span>
                  <span className="text-xs font-bold">{result.undertoneTest.coolScore}/10</span>
                </div>
                <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${result.undertone === "쿨톤" ? "bg-blue-500" : "bg-stone-400"}`}
                    style={{ width: `${(result.undertoneTest.coolScore / 10) * 100}%` }}
                  />
                </div>
              </div>
            </div>
            <p className="text-[11px] text-stone-500">{result.undertoneTest.reason}</p>
          </div>
        )}

        {/* Drape comparison images (Step 2) */}
        {isAiResult && result.drapeImages && (
          <div className="mt-5">
            <h3 className="font-semibold text-sm mb-3">2단계: 시즌 드레이핑 비교</h3>
            <div className="grid grid-cols-2 gap-2">
              {sortedSeasons.map((season, idx) => {
                const drapeImg = result.drapeImages![season];
                const score = result.scores?.[season];
                const isBest = idx === 0;
                return (
                  <div
                    key={season}
                    className={`relative rounded-xl overflow-hidden border-2 ${
                      isBest ? "border-amber-500" : "border-stone-200"
                    }`}
                  >
                    {drapeImg && (
                      <img
                        src={`data:image/jpeg;base64,${drapeImg}`}
                        alt={`${season} 드레이핑`}
                        className="w-full aspect-square object-cover"
                      />
                    )}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-white text-xs font-semibold">
                          {SEASON_EMOJI[season]} {season}
                        </span>
                        {score && (
                          <span
                            className={`text-xs font-bold px-1.5 py-0.5 rounded ${
                              isBest
                                ? "bg-amber-400 text-stone-900"
                                : "bg-white/30 text-white"
                            }`}
                          >
                            {score.score}/10
                          </span>
                        )}
                      </div>
                    </div>
                    {isBest && (
                      <div className="absolute top-1.5 left-1.5 bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
                        BEST
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Drape score ranking */}
        {isAiResult && result.scores && (
          <div className="mt-4 bg-stone-50 rounded-2xl p-4">
            <h3 className="font-semibold text-sm mb-3">2단계: 시즌별 어울림 점수</h3>
            <div className="space-y-2.5">
              {sortedSeasons.map((season, idx) => {
                const score = result.scores![season];
                if (!score) return null;
                const isBest = idx === 0;
                return (
                  <div key={season}>
                    <div className="flex items-center justify-between mb-0.5">
                      <span
                        className={`text-xs ${
                          isBest
                            ? "font-bold text-amber-700"
                            : "text-stone-600"
                        }`}
                      >
                        {SEASON_EMOJI[season]} {season}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isBest ? "text-amber-700" : "text-stone-700"
                        }`}
                      >
                        {score.score}/10
                      </span>
                    </div>
                    <div className="w-full h-2 bg-stone-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isBest ? "bg-amber-500" : "bg-stone-400"
                        }`}
                        style={{ width: `${(score.score / 10) * 100}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      {score.reason}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quality Scores */}
        {isAiResult && result.qualityScores && (
          <div className="mt-4 bg-stone-50 rounded-2xl p-4">
            <h3 className="font-semibold text-sm mb-3">사진 품질 평가</h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2">
              {(Object.keys(QUALITY_LABELS) as (keyof QualityScores)[]).map((key) => {
                const item = result.qualityScores![key];
                if (!item) return null;
                return (
                  <div key={key} className="flex items-center gap-2">
                    <span className="text-[11px] text-stone-500 w-16 shrink-0">{QUALITY_LABELS[key]}</span>
                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <div
                          key={n}
                          className={`w-3 h-3 rounded-sm ${
                            n <= item.score
                              ? item.score >= 4
                                ? "bg-emerald-400"
                                : item.score >= 3
                                ? "bg-amber-400"
                                : "bg-red-400"
                              : "bg-stone-200"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {(() => {
              const scores = Object.values(result.qualityScores!);
              const avg = scores.reduce((sum, s) => sum + s.score, 0) / scores.length;
              const lowItems = (Object.keys(QUALITY_LABELS) as (keyof QualityScores)[])
                .filter((k) => result.qualityScores![k]?.score <= 2);
              if (lowItems.length === 0) return null;
              return (
                <p className="text-[11px] text-amber-600 mt-2">
                  {lowItems.map((k) => QUALITY_LABELS[k]).join(", ")} 점수가 낮아 분석 정확도에 영향을 줄 수 있어요
                </p>
              );
            })()}
          </div>
        )}

        {/* Best Colors */}
        <div className="mt-5">
          <h3 className="font-semibold text-sm mb-2">어울리는 색상</h3>
          <div className="grid grid-cols-4 gap-2">
            {(result.bestColors || []).map((c, i) => (
              <div key={i} className="flex flex-col items-center gap-1" title={c.reason || ""}>
                <div
                  className="w-12 h-12 rounded-full border border-stone-200 shadow-sm"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="text-[10px] text-stone-600 text-center leading-tight">{c.name || c.hex}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Worst Colors */}
        <div className="mt-4">
          <h3 className="font-semibold text-sm mb-2">피해야 할 색상</h3>
          <div className="grid grid-cols-4 gap-2">
            {(result.worstColors || []).map((c, i) => (
              <div key={i} className="flex flex-col items-center gap-1" title={c.reason || ""}>
                <div
                  className="w-12 h-12 rounded-full border border-stone-200 shadow-sm opacity-60"
                  style={{ backgroundColor: c.hex }}
                />
                <span className="text-[10px] text-stone-500 text-center leading-tight">{c.name || c.hex}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="mt-6 mb-15 space-y-3">
          {!saved && (
            <button
              onClick={saveTone}
              className="w-full py-3 rounded-xl bg-amber-700 text-white font-medium"
            >
              이 톤으로 저장하기
            </button>
          )}
          {isAiResult && !saved && (
            <p className="text-center text-xs text-stone-400">
              결과가 맞지 않나요? 처음으로 돌아가서 직접 선택할 수도 있어요
            </p>
          )}
          <button
            onClick={resetAll}
            className="w-full py-3 text-stone-500 text-sm"
          >
            {saved ? "다시 분석하기" : "처음으로 돌아가기"}
          </button>
        </div>
      </div>
    );
  }

  // ─── AI draping mode ───
  if (mode === "ai") {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-1">가상 드레이핑</h1>
        <p className="text-stone-500 text-sm mb-5">
          얼굴 사진에 4계절 컬러를 대보고 AI가 분석해요
        </p>

        <div className="space-y-4">
          <label className="block border-2 border-dashed border-stone-300 rounded-2xl p-8 text-center cursor-pointer hover:border-amber-700 transition-colors">
            {image ? (
              <img
                src={image}
                alt="업로드된 사진"
                className="mx-auto max-h-64 rounded-xl object-cover"
              />
            ) : (
              <div>
                <div className="text-4xl mb-3">📸</div>
                <p className="text-stone-600 font-medium">사진을 업로드하세요</p>
                <p className="text-stone-400 text-sm mt-1">
                  얼굴이 잘 보이는 정면 사진이 좋아요
                </p>
                <p className="text-stone-400 text-xs mt-1">
                  노메이크업 + 자연광이면 더 정확해요
                </p>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleUpload}
              className="hidden"
            />
          </label>

          {image && (
            <div className="flex gap-3">
              <button
                onClick={() => {
                  setImage(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
                className="flex-1 py-3 rounded-xl border border-stone-300 text-stone-600 font-medium"
              >
                다시 선택
              </button>
              <button
                onClick={analyzeTone}
                disabled={loading}
                className="flex-1 py-3 rounded-xl bg-amber-700 text-white font-medium disabled:opacity-50"
              >
                {loading ? "드레이핑 분석 중..." : "드레이핑 시작"}
              </button>
            </div>
          )}

          {loading && (
            <div className="text-center py-4">
              <div className="inline-flex items-center gap-2 px-4 py-2 bg-amber-50 rounded-xl">
                <div className="w-4 h-4 border-2 border-amber-600 border-t-transparent rounded-full animate-spin" />
                <span className="text-sm text-amber-700">
                  골드/실버 판별 + 시즌 드레이핑 분석 중...
                </span>
              </div>
            </div>
          )}

          <button
            onClick={() => setMode(null)}
            className="w-full py-3 text-stone-500 text-sm"
          >
            뒤로 가기
          </button>
        </div>
      </div>
    );
  }

  // ─── Direct selection mode ───
  if (mode === "select") {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-1">퍼스널 톤 선택</h1>
        <p className="text-stone-500 text-sm mb-5">
          나의 퍼스널 컬러 시즌을 선택해주세요
        </p>

        <div className="space-y-3">
          {SEASONS.map((s, i) => (
            <button
              key={s.season}
              onClick={() => selectSeason(s)}
              className={`w-full text-left bg-gradient-to-r ${
                SEASON_COLORS[s.season]
              } rounded-2xl p-4 transition-transform active:scale-[0.98]`}
            >
              <div className="flex items-center gap-3">
                <span className="text-3xl">
                  {SEASON_EMOJI[s.season]}
                </span>
                <div>
                  <h3 className="font-bold text-stone-900">{s.season}</h3>
                  <p className="text-xs text-stone-700 mt-0.5">
                    {s.description}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>

        <button
          onClick={() => setMode(null)}
          className="w-full py-3 text-stone-500 text-sm mt-4"
        >
          뒤로 가기
        </button>
      </div>
    );
  }

  // ─── Initial choice screen ───
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-1">퍼스널 톤 분석</h1>
      <p className="text-stone-500 text-sm mb-6">
        나의 퍼스널 컬러를 설정하면 어울리는 옷을 추천받을 수 있어요
      </p>

      {savedSeason && (
        <div className="mb-5 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-3">
          <span className="text-2xl">{SEASON_EMOJI[savedSeason] || "🎨"}</span>
          <div>
            <p className="text-sm font-semibold text-amber-800">
              현재 저장된 톤: {savedSeason}
            </p>
            <p className="text-xs ">
              다시 분석하려면 아래에서 선택하세요
            </p>
          </div>
        </div>
      )}

      <div className="space-y-4">
        <button
          onClick={() => setMode("select")}
          className="w-full text-left bg-white border border-stone-200 rounded-2xl p-5 hover:bg-stone-50 transition-colors"
        >
          <div className="flex items-center gap-4">
            <span className="text-3xl">🎨</span>
            <div>
              <h3 className="font-bold text-stone-900">직접 선택하기</h3>
              <p className="text-sm text-stone-500 mt-0.5">
                이미 내 퍼스널 컬러를 알고 있어요
              </p>
            </div>
          </div>
        </button>

        <button
          onClick={() => setMode("ai")}
          className="w-full text-left bg-white border border-stone-200 rounded-2xl p-5 hover:bg-stone-50 transition-colors"
        >
          <div className="flex items-center gap-4">
            <span className="text-3xl">👗</span>
            <div>
              <h3 className="font-bold text-stone-900">가상 드레이핑</h3>
              <p className="text-sm text-stone-500 mt-0.5">
                얼굴에 4계절 컬러를 대보고 AI가 분석해요
              </p>
            </div>
          </div>
        </button>
      </div>
    </div>
  );
}
