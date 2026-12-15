"use client";

import { ColorText, colorMapFrom } from "@/components/ColorText";

/**
 * 색·톤 근거를 눈으로 보여주는 조각들.
 * - Swatch: 색 동그라미 + 이름 (헥스는 작게)
 * - ToneCompareBlock: 내 톤 vs 이 옷 색 — 온도감/밝기/선명도 눈금(내 범위 vs 이 옷), 항목별 가감점,
 *   닮은 베스트/워스트 색, '이렇게 고르면 더 맞는' 색 제안
 * - VariantPanel: 같은 디자인의 색상 옵션별 점수와 추천 색
 */

export interface ToneCompareRow {
  key: string;
  label: string;
  item: string;
  user: string;
  match: "good" | "neutral" | "bad";
  /** 눈금 위 이 옷의 위치 (0~100) — 예전 결과에는 없음 */
  pos?: number;
  /** 내 톤에 맞는 범위 [시작, 끝] (0~100) */
  range?: [number, number];
  left?: string;
  right?: string;
  /** 이 항목이 점수에 더하거나 뺀 값 */
  points?: number;
  /** 그래서 얼굴에 어떻게 보이는지 한 줄 */
  hint?: string;
}

export interface PaletteHit {
  name: string;
  hex: string;
  deltaE: number;
}

export interface ColorSuggestion {
  kind: "tuned" | "palette";
  hex: string;
  name: string;
  score?: number;
  text: string;
}

export interface ToneCompare {
  season?: string;
  rows: ToneCompareRow[];
  nearestBest?: PaletteHit | null;
  nearestWorst?: PaletteHit | null;
  palettePoints?: number;
  weightNote?: string;
  suggestion?: ColorSuggestion | null;
}

export interface Variant {
  name: string;
  hex: string;
  score: number;
  fit: string;
  recommended?: boolean;
  toneCompare?: ToneCompare | null;
}

const MATCH = {
  good: { icon: "✓", cls: "text-emerald-700 bg-emerald-50 border-emerald-200", word: "맞아요" },
  neutral: { icon: "△", cls: "text-amber-700 bg-amber-50 border-amber-200", word: "무난해요" },
  bad: { icon: "✕", cls: "text-red-700 bg-red-50 border-red-200", word: "달라요" },
} as const;

export const scoreTone = (score: number) =>
  score >= 75
    ? { text: "text-emerald-700", badge: "bg-emerald-100 text-emerald-700", ring: "ring-emerald-400" }
    : score >= 50
    ? { text: "text-amber-700", badge: "bg-amber-100 text-amber-700", ring: "ring-amber-400" }
    : { text: "text-red-700", badge: "bg-red-100 text-red-700", ring: "ring-red-300" };

export function Swatch({
  hex,
  name,
  size = "w-5 h-5",
  showHex = false,
  muted = false,
}: {
  hex: string;
  name?: string;
  size?: string;
  showHex?: boolean;
  muted?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0">
      <span
        className={`${size} rounded-full border border-black/10 shadow-sm flex-shrink-0 ${muted ? "opacity-70" : ""}`}
        style={{ backgroundColor: hex }}
        aria-hidden
      />
      {name && <span className="text-[11px] text-stone-700 truncate">{name}</span>}
      {showHex && <span className="text-[9px] text-stone-400 font-mono">{hex}</span>}
    </span>
  );
}

// 눈금 바탕 — 축의 의미가 색으로 바로 보이게
const SCALE_BG: Record<string, string> = {
  undertone: "linear-gradient(90deg, #BFD7F2, #EEF0F2 50%, #F6D3A8)",
  value: "linear-gradient(90deg, #4A4540, #D9D4CC 55%, #FBFAF7)",
  chroma: "linear-gradient(90deg, #C9C3BE, #E79A7E)",
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** 한 축의 눈금: 초록 테두리 = 내 톤에 맞는 범위, 동그라미 = 이 옷 */
function ScaleBar({ row, hex }: { row: ToneCompareRow; hex: string }) {
  if (row.pos == null || !row.range) return null;
  const [lo, hi] = row.range;
  return (
    <div className="mt-1.5">
      <div className="relative h-2.5 rounded-full" style={{ background: SCALE_BG[row.key] ?? "#eee" }}>
        <div
          className="absolute -top-[3px] -bottom-[3px] rounded-md border-2 border-emerald-600/80 bg-emerald-400/10"
          style={{ left: `${lo}%`, width: `${Math.max(2, hi - lo)}%` }}
          aria-hidden
        />
        <div
          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full border-2 shadow ${
            row.match === "bad" ? "border-red-500" : "border-white ring-1 ring-black/25"
          }`}
          style={{ left: `${Math.min(97, Math.max(3, row.pos))}%`, backgroundColor: hex }}
          aria-label={`이 옷: ${row.item}`}
        />
      </div>
      <div className="flex justify-between text-[9px] text-stone-400 mt-0.5">
        <span>{row.left}</span>
        <span>{row.right}</span>
      </div>
    </div>
  );
}

/** 내 톤 vs 이 옷 색 — 왜 이 점수인지 항목별로 */
export function ToneCompareBlock({
  tc,
  colorName,
  colorHex,
  score,
}: {
  tc: ToneCompare;
  colorName: string;
  colorHex: string;
  score?: number;
}) {
  const hasScale = tc.rows.some((r) => r.pos != null);
  const palette = tc.nearestWorst
    ? { kind: "worst" as const, hit: tc.nearestWorst }
    : tc.nearestBest
    ? { kind: "best" as const, hit: tc.nearestBest }
    : null;
  const sug = tc.suggestion;
  const colors = colorMapFrom([
    { name: colorName, hex: colorHex },
    sug ? { name: sug.name, hex: sug.hex } : null,
    tc.nearestBest,
    tc.nearestWorst,
  ]);
  return (
    <div className="rounded-xl bg-white/85 border border-black/5 p-3">
      <div className="flex items-center justify-between mb-1">
        <p className="text-[12px] font-semibold text-stone-800">
          {tc.season ? `${tc.season}인 나` : "내 톤"} vs <ColorText text={colorName} extra={colors} />
        </p>
        {score != null && <span className="text-[10px] text-stone-400">왜 {score}점?</span>}
      </div>
      {hasScale && (
        <p className="flex items-center gap-2 text-[10px] text-stone-400 mb-1">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-4 h-2 rounded-sm border-2 border-emerald-600/80" /> 나에게 맞는 범위
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-2.5 h-2.5 rounded-full border border-black/20" style={{ backgroundColor: colorHex }} /> 이 옷
          </span>
        </p>
      )}

      {tc.rows.map((r) => {
        const m = MATCH[r.match] ?? MATCH.neutral;
        return (
          <div key={r.key} className="py-2 border-b border-stone-100 last:border-0">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-semibold text-stone-700 w-11 flex-shrink-0">{r.label}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded border ${m.cls}`}>
                {m.icon} {m.word}
              </span>
              <span className="text-[11px] text-stone-500 truncate flex-1">
                옷 <b className="text-stone-800 font-semibold">{r.item}</b> · 나 <b className="text-stone-700 font-medium">{r.user}</b>
              </span>
              {r.points != null && (
                <span className={`text-[11px] font-bold tabular-nums ${r.points > 0 ? "text-emerald-700" : r.points < 0 ? "text-red-600" : "text-stone-400"}`}>
                  {signed(r.points)}
                </span>
              )}
            </div>
            <ScaleBar row={r} hex={colorHex} />
            {r.hint && <p className="text-[11px] text-stone-600 mt-0.5">{r.hint}</p>}
          </div>
        );
      })}

      {palette && (
        <div
          className={`mt-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] ${
            palette.kind === "worst" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-800"
          }`}
        >
          <span className="font-semibold">{palette.kind === "worst" ? "⚠ 피해야 할 색과 닮음" : "★ 베스트 컬러와 닮음"}</span>
          <span className="inline-flex items-center gap-1">
            <span className="w-3.5 h-3.5 rounded-full border border-black/10" style={{ backgroundColor: colorHex }} />
            <span className="text-stone-400">≈</span>
            <Swatch hex={palette.hit.hex} name={palette.hit.name} size="w-3.5 h-3.5" />
          </span>
          {tc.palettePoints != null && tc.palettePoints !== 0 && (
            <span className="ml-auto font-bold tabular-nums">{signed(tc.palettePoints)}</span>
          )}
        </div>
      )}

      {tc.weightNote && <p className="mt-2 text-[10px] text-stone-500">ℹ️ {tc.weightNote}</p>}

      {sug && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 p-2">
          <p className="text-[11px] font-semibold text-amber-800 mb-1">💡 이렇게 고르면 더 잘 맞아요</p>
          <div className="flex items-center gap-2">
            <Swatch hex={colorHex} name={colorName} size="w-6 h-6" />
            <span className="text-stone-400 text-xs">→</span>
            <Swatch hex={sug.hex} name={sug.name} size="w-6 h-6" />
            {sug.score != null && (
              <span className="ml-auto text-[10px] font-semibold text-emerald-700 whitespace-nowrap">{sug.score}점</span>
            )}
          </div>
          <p className="text-[11px] text-stone-600 mt-1 leading-snug"><ColorText text={sug.text} extra={colors} /></p>
        </div>
      )}
    </div>
  );
}

/** 색상 옵션별 점수 — 한눈에 '어떤 색을 사야 하는지' */
export function VariantPanel({
  variants,
  summary,
  season,
  label,
}: {
  variants: Variant[];
  summary?: string;
  season?: string;
  label?: string;
}) {
  const rec = variants.find((v) => v.recommended);
  const colors = colorMapFrom(variants);
  return (
    <div className="rounded-xl bg-white border border-stone-200 p-3">
      <div className="flex items-center justify-between mb-1">
        <p className="text-[11px] font-semibold text-stone-700">
          🎨 색상 옵션 {variants.length}가지{label ? ` · ${label}` : ""}
        </p>
        {season && <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">{season} 기준</span>}
      </div>
      {summary && (
        <p className="text-[13px] font-semibold text-stone-800 leading-snug mb-2.5">
          <ColorText text={summary} extra={colors} />
        </p>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        {variants.map((v) => {
          const t = scoreTone(v.score);
          const isRec = rec?.name === v.name;
          const bad = v.toneCompare?.rows.filter((r) => r.match === "bad").map((r) => r.label) ?? [];
          return (
            <div
              key={v.name}
              className={`relative rounded-lg border p-2 flex items-center gap-2 ${
                isRec ? `border-emerald-300 bg-emerald-50/60 ring-1 ${t.ring}` : "border-stone-200 bg-stone-50/60"
              }`}
            >
              {isRec && (
                <span className="absolute -top-2 left-2 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
                  추천
                </span>
              )}
              <span className="w-8 h-8 rounded-full border border-black/10 shadow-sm flex-shrink-0" style={{ backgroundColor: v.hex }} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-stone-800 truncate">{v.name}</p>
                <p className={`text-[10px] font-semibold ${t.text}`}>
                  {v.fit} · {v.score}점
                </p>
                {bad.length > 0 && <p className="text-[9px] text-stone-400 truncate">{bad.join("·")} 안 맞음</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
