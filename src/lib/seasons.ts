import type { ColorItem } from "@/lib/api";

// 시즌별 기본 톤 — '직접 선택'할 때 쓴다. 톤 화면과 채팅 화면이 같은 값을 써야
// 같은 시즌을 어디서 골라도 옷 점수가 같다. (여름 쿨톤은 데모 톤과도 같은 색)
const c = (hex: string, name: string): ColorItem => ({ hex, name });

export const SEASON_PRESETS = [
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
    // 데모 톤(backend/routers/demo.py _DEMO_TONE)과 같은 색 — 직접 골라도 데모와 옷 점수가 같다
    bestColors: [c("#EBBCC8", "더스티로즈"), c("#E6E6FA", "라벤더"), c("#B0C4DE", "소프트블루"), c("#D8BFD8", "소프트모브"), c("#FFE4E1", "쉘핑크"), c("#C8D9E6", "스카이그레이"), c("#9CB4CC", "더스티블루"), c("#F0E6F0", "베이비라일락")],
    worstColors: [c("#FF4500", "오렌지레드"), c("#FF8C00", "비비드오렌지"), c("#8B4513", "다크브라운"), c("#DAA520", "골든로드")],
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

export const presetOf = (season: string) => SEASON_PRESETS.find((p) => p.season === season);
