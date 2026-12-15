"use client";

/**
 * 색 이름이 나오면 글자 옆에 그 색을 직접 보여준다.
 * - 문장(AI 답변·해설·안내) 속 색 이름과 #RRGGBB 헥스를 찾아 색 동그라미를 붙인다.
 * - 어떤 색으로 칠할지는 "가장 구체적인 출처"가 이긴다:
 *   이 카드가 넘긴 색(extra) > 화면 전체 맥락(내 톤 팔레트·옷장·분석한 옷) > 기본 색 사전.
 */
import { createContext, Fragment, useContext, useMemo } from "react";

// 기본 색 사전 — 백엔드 색 이름 목록(_COLOR_PALETTE) + 자주 쓰는 한국어 색 이름
export const BASE_COLORS: Record<string, string> = {
  블랙: "#000000", 화이트: "#FFFFFF", 그레이: "#808080", 네이비: "#192350", 블루: "#3C6EDC",
  스카이블루: "#87CEEB", 라벤더: "#C8AAE6", 퍼플: "#800080", 핑크: "#FFB6C1", 로즈핑크: "#FF96A0",
  핫핑크: "#FF69B4", 살몬핑크: "#FA8072", 더스티핑크: "#D29696", 라이트핑크: "#FFC8C8", 레드: "#DC143C",
  버건디: "#800020", 코랄: "#FF9966", 오렌지: "#FF8C00", 머스타드: "#DAA520", 머스터드: "#DAA520",
  옐로우: "#FFEB78", 아이보리: "#FFF5DC", 베이지: "#DEC8A0", 카멜: "#C19A6B", 브라운: "#8B4513",
  카키: "#6B8E23", 올리브: "#808000", 민트: "#98FF98", 틸블루: "#367588",
  // 자주 나오는 이름들
  크림: "#F1E6CC", 차콜: "#36454F", 와인: "#722F37", 로즈: "#E8A0B4", 피치: "#FFDAB9", 살구: "#FBCEB1",
  테라코타: "#D2691E", 라일락: "#C8A2C8", 모브: "#B784A7", 연보라: "#D8C8F0",
  하늘색: "#A8D4F0", 남색: "#1F2A55", 회색: "#8A8A8A", 검정: "#111111", 검은색: "#111111", 흰색: "#FAFAFA",
  빨간색: "#D92B2B", 빨강: "#D92B2B", 파란색: "#2F5FD0", 파랑: "#2F5FD0", 노란색: "#F5D33B", 노랑: "#F5D33B",
  초록색: "#2E8B57", 초록: "#2E8B57", 주황색: "#F28C28", 주황: "#F28C28", 분홍색: "#F4A7B9", 분홍: "#F4A7B9",
  보라색: "#8A55C8", 갈색: "#8B5A2B", 연두색: "#9ACD32", 연두: "#9ACD32", 청록색: "#0F8B8D", 금색: "#D4AF37",
  은색: "#C0C0C0", 골드: "#D4AF37", 실버: "#C0C0C0", 오프화이트: "#F7F4EC", 크림화이트: "#FBF7EC",
  라이트블루: "#ADD8E6", 소프트블루: "#B0C4DE", 더스티블루: "#9CB4CC", 로얄블루: "#4169E1", 코발트블루: "#0047AB",
  파우더블루: "#B0E0E6", 베이비블루: "#BFD8F0", 아쿠아: "#7FDBDB", 터콰이즈: "#40E0D0", 에메랄드: "#2E9E6E",
  포레스트그린: "#2E5A3A", 세이지: "#9CAF88", 올리브그린: "#6B7A2E", 카키그린: "#6B6B3A", 민트그린: "#98D8B8",
  더스티로즈: "#EBBCC8", 쉘핑크: "#FFE4E1", 베이비핑크: "#F8C8D4", 푸시아: "#D0308C", 마젠타: "#C2185B",
  체리레드: "#DC143C", 와인레드: "#722F37", 오렌지레드: "#FF4500", 토마토레드: "#E5533C", 브릭: "#A0452E",
  버터옐로우: "#FFDF80", 레몬: "#FFF44F", 골든로드: "#DAA520", 탠: "#D2B48C", 모카: "#8A6A50",
  초콜릿: "#5A3A22", 다크브라운: "#5C3A1E", 코코아: "#7B5B45", 샌드: "#D8C6A0", 토프: "#8B8178",
  그레이지: "#BEB6A8", 라이트그레이: "#D3D3D3", 다크그레이: "#555555", 멜란지그레이: "#A9A9A9",
};

// 한 글자 이름(예: "틸")은 다른 낱말 안에 섞여 잘못 잡히기 쉬워 제외한다.
// 같은 이유로 일반 낱말과 겹치는 "그린"(그리다), "보라"(보다)는 기본 사전에서 뺐다 — 실제 옷 색이 그 이름이면 맥락 사전에서 칠해진다.
const MIN_NAME_LEN = 2;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;

export type ColorMap = Record<string, string>;

const ColorMapContext = createContext<ColorMap>({});

export function ColorMapProvider({ value, children }: { value: ColorMap; children: React.ReactNode }) {
  return <ColorMapContext.Provider value={value}>{children}</ColorMapContext.Provider>;
}

/** {name, hex} 목록들을 색 사전으로 합친다. 뒤에 온 것이 앞의 것을 덮어쓴다. */
export function colorMapFrom(...lists: ({ name?: string; hex?: string } | null | undefined)[][]): ColorMap {
  const map: ColorMap = {};
  for (const list of lists) {
    for (const c of list) {
      const name = c?.name?.trim();
      const hex = c?.hex?.trim();
      if (name && name.length >= MIN_NAME_LEN && hex && HEX_RE.test(hex)) map[name] = hex.toUpperCase();
    }
  }
  return map;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function ColorChip({ hex, children }: { hex: string; children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-baseline gap-[3px] whitespace-nowrap">
      <span
        className="inline-block w-[0.85em] h-[0.85em] rounded-full border border-black/15 shadow-sm self-center translate-y-[0.5px]"
        style={{ backgroundColor: hex }}
        aria-hidden
      />
      {children}
    </span>
  );
}

/** 문장 속 색 이름·헥스 앞에 색 동그라미를 붙여 그린다 */
export function ColorText({ text, extra }: { text?: string | null; extra?: ColorMap }) {
  const ctx = useContext(ColorMapContext);
  const { re, lookup } = useMemo(() => {
    const lookup: ColorMap = { ...BASE_COLORS, ...ctx, ...(extra ?? {}) };
    // 긴 이름부터 — '스카이블루'가 '블루'보다 먼저 잡히도록
    const names = Object.keys(lookup)
      .filter((n) => n.length >= MIN_NAME_LEN)
      .sort((a, b) => b.length - a.length)
      .map(escapeRe);
    const re = new RegExp(`(#[0-9A-Fa-f]{6}\\b${names.length ? "|" + names.join("|") : ""})`, "g");
    return { re, lookup };
  }, [ctx, extra]);

  if (!text) return null;
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>;
        const hex = HEX_RE.test(part) ? part : lookup[part];
        return hex ? (
          <ColorChip key={i} hex={hex}>
            {part}
          </ColorChip>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        );
      })}
    </>
  );
}
