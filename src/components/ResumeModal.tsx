"use client";

import { useState, useSyncExternalStore } from "react";

const PROMPTED_KEY = "palettefit_resume_prompted";
const noopSubscribe = () => () => {};

// localStorage 키들 — 새로 시작 시 모두 비움
const KEYS_TO_RESET = [
  "palettefit_session_id",
  "palettefit_closet",
  "palettefit_chat",
];

interface ToneSummary {
  season?: string;
  analyzedAt?: string;
}

export default function ResumeModal({ tone }: { tone: ToneSummary | null }) {
  // 서버 렌더에서는 "이미 물어봄"으로 간주해 숨기고, 브라우저에서 sessionStorage 값을 읽는다.
  const prompted = useSyncExternalStore(
    noopSubscribe,
    () => !!sessionStorage.getItem(PROMPTED_KEY),
    () => true,
  );
  const [dismissed, setDismissed] = useState(false);
  const open = !!tone?.season && !prompted && !dismissed;

  const resume = () => {
    sessionStorage.setItem(PROMPTED_KEY, "1");
    setDismissed(true);
  };

  const restart = () => {
    KEYS_TO_RESET.forEach((k) => localStorage.removeItem(k));
    sessionStorage.removeItem(PROMPTED_KEY);
    window.location.reload();
  };

  if (!open) return null;

  const dateLabel = tone?.analyzedAt ? formatDate(tone.analyzedAt) : null;

  return (
    <div className="fixed inset-0 z-[70] bg-black/50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl px-6 pt-6 max-h-[90dvh] overflow-y-auto shadow-xl"
        style={{ paddingBottom: "calc(var(--safe-b) + 24px)" }}>
        <div className="text-center mb-5">
          <div className="text-3xl mb-2">👋</div>
          <h2 className="text-xl font-bold text-stone-800 mb-1">다시 오셨네요</h2>
          <p className="text-sm text-stone-500">이전 분석 기록이 남아 있어요.</p>
        </div>

        <div className="bg-stone-50 rounded-xl p-4 mb-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-stone-500">저장된 톤</span>
            {dateLabel && (
              <span className="text-[11px] text-stone-400">{dateLabel}</span>
            )}
          </div>
          <p className="text-base font-semibold text-stone-800">{tone?.season ?? "이전 분석"}</p>
        </div>

        <div className="space-y-2">
          <button
            onClick={resume}
            className="w-full py-3 rounded-xl bg-amber-700 text-white font-semibold hover:bg-amber-800 transition-colors"
          >
            이어서 사용하기
          </button>
          <button
            onClick={restart}
            className="w-full py-3 rounded-xl bg-stone-100 text-stone-700 font-medium hover:bg-stone-200 transition-colors"
          >
            새로 시작 — 톤·옷장 모두 초기화
          </button>
        </div>

        <p className="text-center text-[11px] text-stone-400 mt-4">
          새로 시작하면 이전 톤·옷장·대화 기록이 이 브라우저에서 사라져요.
        </p>
      </div>
    </div>
  );
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}.${m}.${day} 분석`;
  } catch {
    return "";
  }
}
