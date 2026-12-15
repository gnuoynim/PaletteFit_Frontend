// 사진이 없는 옷(데모 옷 등)의 그림 — 옷 종류 모양을 그 옷의 실제 색으로 칠한다.
// 예전에는 모든 옷이 같은 파란 셔츠 이모지로 보여 '오렌지 스커트'도 파란 셔츠처럼 보였다.

type Shape = "top" | "outer" | "pants" | "skirt" | "dress" | "etc";

const PATHS: Record<Shape, string> = {
  top: "M30 18 L42 12 Q50 21 58 12 L70 18 L88 34 L78 46 L70 40 L70 88 L30 88 L30 40 L22 46 L12 34 Z",
  outer: "M32 10 L44 6 L50 18 L56 6 L68 10 L84 24 L88 80 L76 82 L72 42 L72 94 L28 94 L28 42 L24 82 L12 80 L16 24 Z",
  pants: "M30 10 L70 10 L76 92 L56 92 L50 38 L44 92 L24 92 Z",
  skirt: "M34 16 L66 16 L84 86 L16 86 Z",
  dress: "M40 8 L46 8 Q50 16 54 8 L60 8 L62 26 L58 36 L80 90 L20 90 L42 36 L38 26 Z",
  etc: "M24 38 L76 38 L72 88 L28 88 Z M38 38 Q38 18 50 18 Q62 18 62 38 L57 38 Q57 24 50 24 Q43 24 43 38 Z",
};

function shapeOf(category: string, label: string): Shape {
  if (/스커트|치마/.test(label)) return "skirt";
  if (/원피스|드레스/.test(label) || category === "원피스") return "dress";
  if (/코트|자켓|재킷|점퍼|패딩|가디건/.test(label) || category === "아우터") return "outer";
  if (/팬츠|바지|데님|슬랙스|진/.test(label) || category === "하의") return "pants";
  if (category === "상의" || /셔츠|니트|티|블라우스|맨투맨|후드/.test(label)) return "top";
  return "etc";
}

export default function ItemArt({
  colorHex, category, label, className = "",
}: { colorHex: string; category: string; label: string; className?: string }) {
  const shape = shapeOf(category || "", label || "");
  return (
    <div className={`w-full h-full flex items-center justify-center bg-stone-50 ${className}`}>
      <svg viewBox="0 0 100 100" className="w-3/5 h-3/5" role="img" aria-label={`${label} (${category})`}>
        <path
          d={PATHS[shape]}
          fill={colorHex || "#cccccc"}
          fillRule="evenodd"
          stroke="rgba(0,0,0,0.18)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
