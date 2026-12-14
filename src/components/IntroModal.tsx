"use client";

import { useState, useSyncExternalStore } from "react";

const SEEN_KEY = "palettefit_intro_seen";
const noopSubscribe = () => () => {};

export default function IntroModal({
  forceOpen = false,
  onClose,
  onDemoStart,
}: {
  forceOpen?: boolean;
  onClose?: () => void;
  onDemoStart?: () => void;
}) {
  // 서버 렌더에서는 "봤음"으로 간주해 모달을 숨기고, 브라우저에서 localStorage 값을 읽는다.
  const seen = useSyncExternalStore(
    noopSubscribe,
    () => !!localStorage.getItem(SEEN_KEY),
    () => true,
  );
  const [dismissed, setDismissed] = useState(false);
  const open = forceOpen || (!seen && !dismissed);

  const dismiss = () => {
    localStorage.setItem(SEEN_KEY, "1");
    setDismissed(true);
    onClose?.();
  };

  const startDemo = () => {
    localStorage.setItem(SEEN_KEY, "1");
    setDismissed(true);
    onClose?.();
    onDemoStart?.();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center">
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
        {/* Hero */}
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">🎨</div>
          <h1 className="text-2xl font-bold text-stone-800 mb-1">PaletteFit</h1>
          <p className="text-sm text-stone-500">퍼스널 톤 진단 + 옷 톤 궁합 + 옷장 매칭</p>
        </div>

        {/* 핵심 흐름 3단계 */}
        <div className="space-y-3 mb-6">
          <FeatureRow
            icon="📸"
            title="얼굴 사진으로 톤 진단"
            body="웜/쿨 드레이프 6장 + 시즌 드레이프 8장을 합성해 4계절 시즌을 진단해요."
          />
          <FeatureRow
            icon="👕"
            title="옷 한 벌, 톤 궁합 즉시 확인"
            body="사고 싶은 옷 사진을 올리면 내 톤과의 색차(CIELAB Delta-E)로 0~100점."
          />
          <FeatureRow
            icon="🗂"
            title="내 옷장을 한눈에"
            body="분석한 옷이 옷장에 쌓이고, 점수·톤 적합도·잘 받는 옷 TOP을 바로 볼 수 있어요."
          />
        </div>

        {/* CTA */}
        <div className="space-y-2">
          <button
            onClick={startDemo}
            className="w-full py-3 rounded-xl bg-amber-700 text-white font-semibold hover:bg-amber-800 transition-colors"
          >
            데모 시작 — 샘플 톤 + 옷장으로 바로 보기
          </button>
          <button
            onClick={dismiss}
            className="w-full py-3 rounded-xl bg-stone-100 text-stone-700 font-medium hover:bg-stone-200 transition-colors"
          >
            내 사진으로 직접 시작하기
          </button>
        </div>

        <p className="text-center text-[11px] text-stone-400 mt-4">
          데모 모드는 시연용 미리 분석된 데이터입니다.
        </p>
      </div>
    </div>
  );
}

function FeatureRow({ icon, title, body }: { icon: string; title: string; body: string }) {
  return (
    <div className="flex gap-3 items-start bg-stone-50 rounded-xl p-3">
      <span className="text-2xl leading-none">{icon}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-stone-800 mb-0.5">{title}</p>
        <p className="text-xs text-stone-500 leading-snug">{body}</p>
      </div>
    </div>
  );
}
