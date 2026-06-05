"use client";

import { useState, useRef, useEffect } from "react";
import { API, apiFetch, CLOSET_STORAGE_KEY, toSummary, type ColorItem, type ClothingItem } from "@/lib/api";
import IntroModal from "@/components/IntroModal";
import ResumeModal from "@/components/ResumeModal";

interface ThinkingStep {
  step: "perceive" | "decide" | "act";
  label: string;
  detail: string;
  confidence?: "높음" | "보통" | "낮음";
}

interface AgentMsg {
  role: "user" | "assistant";
  content: string;
  msgType: "text" | "tone_result" | "clothing_result" | "actions" | "thinking" | "system_note" | "alt_colors" | "closet_match";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: Record<string, any>;
  imageUrl?: string;
  buttons?: { label: string; action: string }[];
  thinking?: ThinkingStep;
}

const SEASONS = ["봄 웜톤", "여름 쿨톤", "가을 웜톤", "겨울 쿨톤"];

const STORAGE_KEY = "palettefit_chat";
const CLOSET_KEY = CLOSET_STORAGE_KEY;

export default function AgentPage() {
  const [messages, setMessages] = useState<AgentMsg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showToneSelect, setShowToneSelect] = useState(false);
  const [showImageMenu, setShowImageMenu] = useState(false);
  const [showIntro, setShowIntro] = useState(false);
  const [hasTone, setHasTone] = useState(false);
  // 분석한 옷 전체 기록 (옷장 기억력)
  const [closetMemory, setClosetMemory] = useState<ClothingItem[]>([]);
  // 마지막 분석한 옷 정보 (후속 액션용 — 챗 컨텍스트로 전달)
  const [lastClothing, setLastClothing] = useState<Record<string, unknown> | null>(null);
  // 옷장 저장 후보 (분석 후 사용자가 저장 누르면 옷장에 들어감 — 자동 추가 X)
  const [pendingItem, setPendingItem] = useState<ClothingItem | null>(null);
  const [resumeTone, setResumeTone] = useState<{ season?: string; analyzedAt?: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);

  // 초기화: localStorage에서 옷장 기억 복원
  useEffect(() => {
    const savedCloset = localStorage.getItem(CLOSET_KEY);
    if (savedCloset) {
      try { setClosetMemory(JSON.parse(savedCloset)); } catch { /* ignore */ }
    }
  }, []);

  // 첫 진입 시 이전 톤 분석이 있으면 "이어가기 vs 새로 시작" 모달 안내
  useEffect(() => {
    apiFetch(API.tone.current)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && d.season) {
          setResumeTone({ season: d.season, analyzedAt: d.analyzed_at });
        }
      })
      .catch(() => {});
  }, []);

  // 초기화: localStorage에서 대화 복원 또는 초기 메시지 설정
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as AgentMsg[];
        if (parsed.length > 0) {
          setMessages(parsed);
          const hasToneResult = parsed.some((m) => m.msgType === "tone_result");
          if (hasToneResult) setHasTone(true);
          else {
            apiFetch(API.tone.current).then(r => r.json()).then(d => {
              if (d && d.season) setHasTone(true);
            }).catch(() => {});
          }
          initialized.current = true;
          return;
        }
      } catch { /* ignore */ }
    }

    apiFetch(API.tone.current).then(r => r.json()).then(d => {
      if (d && d.season) {
        setHasTone(true);
        setMessages([
          {
            role: "assistant",
            content: `안녕하세요! PaletteFit이에요.\n${d.season} 톤으로 분석돼 있어요. 옷 사진을 올리면 톤 궁합을 봐드리고, 옷장·톤에 대해 궁금한 것도 물어봐 주세요.`,
            msgType: "text",
          },
          {
            role: "assistant",
            content: "",
            msgType: "actions",
            buttons: [
              { label: "옷 사진 분석하기", action: "clothing" },
              { label: "내 옷장 보기", action: "open_closet" },
            ],
          },
        ]);
      } else {
        setMessages([
          {
            role: "assistant",
            content: "안녕하세요! PaletteFit이에요.\n옷 톤 궁합을 봐드리려면 먼저 퍼스널 톤 분석이 필요해요. 얼굴 사진을 올려주세요.",
            msgType: "text",
          },
          {
            role: "assistant",
            content: "",
            msgType: "actions",
            buttons: [
              { label: "얼굴 사진 올리기", action: "upload_tone" },
              { label: "톤 직접 선택하기", action: "select_tone" },
              { label: "데모 시드 불러오기", action: "demo_seed" },
            ],
          },
        ]);
      }
    }).catch(() => {
      setMessages([
        {
          role: "assistant",
          content: "안녕하세요! PaletteFit이에요.\n옷 톤 궁합을 봐드리려면 먼저 퍼스널 톤 분석이 필요해요. 얼굴 사진을 올려주세요.",
          msgType: "text",
        },
        {
          role: "assistant",
          content: "",
          msgType: "actions",
          buttons: [
            { label: "얼굴 사진 올리기", action: "upload_tone" },
            { label: "톤 직접 선택하기", action: "select_tone" },
          ],
        },
      ]);
    });
    initialized.current = true;
  }, []);

  // 메시지 변경 시 localStorage에 저장 (base64 이미지 제외)
  useEffect(() => {
    if (messages.length > 0) {
      const toSave = messages.map((m) => ({
        ...m,
        imageUrl: m.imageUrl && m.imageUrl.length > 500 ? undefined : m.imageUrl,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
    }
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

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

  const sendToAgent = async (
    text: string,
    image?: string,
    imageIntent?: string,
    opts: { silent?: boolean; systemNote?: string } = {}
  ) => {
    if (loading) return;
    if (!text.trim() && !image) return;
    setShowImageMenu(false);

    if (image) {
      // 이미지는 항상 사용자 업로드로 표시
      setMessages((prev) => [
        ...prev,
        { role: "user", content: "사진 분석 요청", msgType: "text", imageUrl: image },
      ]);
    } else if (opts.silent) {
      // 버튼 트리거 — 사용자 말풍선 대신 작은 시스템 한 줄
      if (opts.systemNote) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: opts.systemNote!, msgType: "system_note" } as AgentMsg,
        ]);
      }
    } else if (text.trim()) {
      setMessages((prev) => [...prev, { role: "user", content: text, msgType: "text" }]);
    }

    setInput("");
    setLoading(true);

    try {
      const res = await apiFetch(`${API.agent}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          image,
          imageIntent,
          history: messages.slice(-20).map((m) => ({
            role: m.role,
            content: m.content,
            msgType: m.msgType,
          })),
          closetMemory: closetMemory.map(toSummary),
          lastClothing: lastClothing
            ? {
                label: (lastClothing.label as string) || "",
                color: (lastClothing.color as string) || "",
                category: (lastClothing.category as string) || "",
                fit: (lastClothing.fit as string) || "",
                score: (lastClothing.score as number) || 0,
              }
            : null,
        }),
      });

      let reader: ReadableStreamDefaultReader<Uint8Array>;
      if (res.body) {
        reader = res.body.getReader();
      } else {
        const text = await res.text();
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode(text));
            controller.close();
          },
        });
        reader = stream.getReader();
      }
      const decoder = new TextDecoder();

      let streamedText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6);
          if (raw === "[DONE]") break;

          try {
            const parsed = JSON.parse(raw);

            if (parsed.type === "text") {
              streamedText = parsed.content;
              setMessages((prev) => {
                const last = prev[prev.length - 1];
                if (last?.role === "assistant" && last?.msgType === "text" && !last?.data) {
                  return [...prev.slice(0, -1), { ...last, content: streamedText }];
                }
                return [...prev, { role: "assistant", content: streamedText, msgType: "text" }];
              });
            } else if (parsed.type === "text_chunk") {
              streamedText += parsed.content;
              setMessages((prev) => {
                const last = prev[prev.length - 1];
                if (last?.role === "assistant" && last?.msgType === "text" && !last?.data) {
                  return [...prev.slice(0, -1), { ...last, content: streamedText }];
                }
                return [...prev, { role: "assistant", content: streamedText, msgType: "text" }];
              });
            } else if (parsed.type === "tone_result") {
              setHasTone(true);
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "tone_result", data: parsed.data },
              ]);
            } else if (parsed.type === "clothing_result") {
              setLastClothing(parsed.data);
              // 자동 옷장 추가 X — 사용자가 명시적으로 저장 누르면 옷장에 들어감
              const candidate: ClothingItem = {
                id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
                imageUrl: image || "",
                label: parsed.data.label || "",
                color: parsed.data.color || "",
                colorHex: parsed.data.colorHex || "#888888",
                secondaryColor: parsed.data.secondaryColor,
                secondaryHex: parsed.data.secondaryHex,
                category: parsed.data.category || "기타",
                fit: parsed.data.fit || "애매함",
                score: parsed.data.score ?? 50,
                reasonTags: parsed.data.reasonTags || [],
                suggestion: parsed.data.suggestion || "",
                matchingRecommendation: parsed.data.matchingRecommendation || "",
                addedAt: Date.now(),
              };
              setPendingItem(candidate);
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "clothing_result", data: parsed.data },
              ]);
            } else if (parsed.type === "actions") {
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "actions", buttons: parsed.buttons },
              ]);
            } else if (parsed.type === "alt_colors") {
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "alt_colors", data: parsed.data },
              ]);
            } else if (parsed.type === "closet_match") {
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "closet_match", data: parsed.data },
              ]);
            } else if (parsed.type === "thinking") {
              setMessages((prev) => [
                ...prev,
                {
                  role: "assistant",
                  content: "",
                  msgType: "thinking",
                  thinking: {
                    step: parsed.step,
                    label: parsed.label,
                    detail: parsed.detail,
                    confidence: parsed.confidence,
                  },
                },
              ]);
            }
          } catch {
            // skip malformed
          }
        }
      }
    } catch (err) {
      console.error("[agent] fetch failed:", err);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "서버 연결에 실패했어요. 다시 시도해주세요.", msgType: "text" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleImageUpload = async (intent: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const imageData = await resizeImage(file);
      sendToAgent("", imageData, intent);
    };
    input.click();
  };

  const handleAction = (action: string) => {
    if (action === "upload_tone") {
      handleImageUpload("tone");
    } else if (action === "clothing") {
      handleImageUpload("clothing");
    } else if (action === "select_tone") {
      setShowToneSelect(true);
    } else if (action === "better_color") {
      const label = lastClothing?.label || "이 아이템";
      const color = lastClothing?.color || "";
      sendToAgent(`방금 분석한 ${color} ${label} 대신 더 잘 받는 색을 알려줘`, undefined, undefined, {
        silent: true,
        systemNote: "더 잘 받는 색 찾기",
      });
    } else if (action === "open_closet") {
      window.location.href = "/closet";
    } else if (action === "save_to_closet") {
      if (!pendingItem) return;
      const itemToSave = pendingItem;
      setClosetMemory((prev) => {
        const updated = [itemToSave, ...prev];
        localStorage.setItem(CLOSET_KEY, JSON.stringify(updated));
        return updated;
      });
      setPendingItem(null);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `${itemToSave.label || "옷"}이(가) 옷장에 저장됐어요.`,
          msgType: "system_note",
        } as AgentMsg,
      ]);
    } else if (action === "ask_closet_top") {
      sendToAgent("내 옷장에서 톤에 가장 잘 받는 옷 알려줘", undefined, undefined, {
        silent: true,
        systemNote: "옷장 베스트 조회",
      });
    } else if (action === "demo_seed") {
      loadDemoSeed();
    }
  };

  const loadDemoSeed = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`${API.demo.seed}`, { method: "POST" });
      if (!res.ok) throw new Error("seed failed");
      const data = await res.json();
      setHasTone(true);
      const seededRaw = (data.closet || []) as { label: string; color: string; category: string; fit: string; score: number }[];
      const seededCloset: ClothingItem[] = seededRaw.map((s, i) => ({
        id: `demo-${Date.now()}-${i}`,
        imageUrl: "",
        label: s.label,
        color: s.color,
        colorHex: "#cccccc",
        category: s.category,
        fit: (s.fit as ClothingItem["fit"]) || "애매함",
        score: s.score,
        reasonTags: [],
        suggestion: "",
        matchingRecommendation: "",
        addedAt: Date.now() - i * 1000,
      }));
      setClosetMemory(seededCloset);
      localStorage.setItem(CLOSET_KEY, JSON.stringify(seededCloset));
      setMessages([
        { role: "user", content: "데모 시드를 불러올게요", msgType: "text" },
        {
          role: "assistant",
          content: "",
          msgType: "thinking",
          thinking: { step: "act", label: "데모 시드 적용", detail: "여름 쿨톤 + 샘플 옷장 5벌을 세션에 세팅했어요", confidence: "높음" },
        },
        { role: "assistant", content: "", msgType: "tone_result", data: data.tone },
        {
          role: "assistant",
          content: `${data.tone.season}으로 세팅됐고, 옷장에 ${seededCloset.length}벌이 있어요. 옷 분석이나 옷장 보기로 시작해보세요.`,
          msgType: "text",
        },
        {
          role: "assistant",
          content: "",
          msgType: "actions",
          buttons: [
            { label: "옷 사진 분석하기", action: "clothing" },
            { label: "내 옷장 보기", action: "open_closet" },
          ],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "데모 시드 로드에 실패했어요. 백엔드 서버를 확인해주세요.", msgType: "text" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTone = async (season: string) => {
    setShowToneSelect(false);
    setHasTone(true);
    setLoading(true);

    const toneMap: Record<string, Record<string, string>> = {
      "봄 웜톤": { undertone: "웜톤", brightness: "라이트", saturation: "클리어" },
      "여름 쿨톤": { undertone: "쿨톤", brightness: "라이트", saturation: "소프트" },
      "가을 웜톤": { undertone: "웜톤", brightness: "딥", saturation: "소프트" },
      "겨울 쿨톤": { undertone: "쿨톤", brightness: "딥", saturation: "클리어" },
    };

    const ci = (hex: string, name: string): ColorItem => ({ hex, name });
    const bestColorsMap: Record<string, ColorItem[]> = {
      "봄 웜톤": [ci("#FF7F50", "코랄"), ci("#FFDAB9", "피치"), ci("#FFB347", "살구"), ci("#FFD700", "골드"), ci("#FFEFD5", "파파야"), ci("#FA8072", "살몬")],
      "여름 쿨톤": [ci("#FFB6C1", "베이비핑크"), ci("#E6E6FA", "라벤더"), ci("#B0C4DE", "소프트블루"), ci("#DDA0DD", "라이트퍼플"), ci("#87CEEB", "스카이블루"), ci("#C8A2C8", "라일락")],
      "가을 웜톤": [ci("#CD853F", "카멜"), ci("#DAA520", "머스타드"), ci("#D2691E", "테라코타"), ci("#8B4513", "다크브라운"), ci("#BC8F8F", "더스티로즈"), ci("#B8860B", "딥골드")],
      "겨울 쿨톤": [ci("#FFFFFF", "화이트"), ci("#4169E1", "로얄블루"), ci("#DC143C", "체리레드"), ci("#000000", "블랙"), ci("#C0C0C0", "실버"), ci("#800080", "퍼플")],
    };

    const worstColorsMap: Record<string, ColorItem[]> = {
      "봄 웜톤": [ci("#000080", "네이비"), ci("#808080", "그레이"), ci("#4B0082", "인디고")],
      "여름 쿨톤": [ci("#FF4500", "오렌지레드"), ci("#FF8C00", "오렌지"), ci("#DAA520", "골드")],
      "가을 웜톤": [ci("#FF69B4", "핫핑크"), ci("#E6E6FA", "라벤더"), ci("#87CEEB", "스카이블루")],
      "겨울 쿨톤": [ci("#FFDAB9", "피치"), ci("#DEB887", "버프"), ci("#F5DEB3", "휘트")],
    };

    try {
      await apiFetch(`${API.tone.update}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          season,
          ...toneMap[season],
          bestColors: bestColorsMap[season],
          worstColors: worstColorsMap[season],
        }),
      });

      setMessages((prev) => [
        ...prev,
        { role: "user", content: `${season}으로 선택할게요`, msgType: "text" },
        {
          role: "assistant",
          content: "",
          msgType: "tone_result",
          data: {
            season,
            ...toneMap[season],
            bestColors: bestColorsMap[season],
            worstColors: worstColorsMap[season],
          },
        },
        { role: "assistant", content: `${season}으로 설정됐어요. 이제 옷 사진을 올리면 바로 분석해드릴게요.`, msgType: "text" },
        {
          role: "assistant",
          content: "",
          msgType: "actions",
          buttons: [
            { label: "옷 사진 분석하기", action: "clothing" },
            { label: "내 옷장 보기", action: "open_closet" },
          ],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "톤 저장에 실패했어요. 다시 시도해주세요.", msgType: "text" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  // ── 메시지 렌더링 ──
  const renderMessage = (msg: AgentMsg, i: number) => {
    // 시스템 한 줄 알림 (버튼 클릭 등으로 발생한 액션 마킹)
    if (msg.msgType === "system_note") {
      return (
        <div key={i} className="flex justify-center">
          <span className="text-[11px] text-stone-400 px-2 py-1">· {msg.content}</span>
        </div>
      );
    }

    // 대안 색 카드 (reflect → find_better_color 체이닝 결과)
    if (msg.msgType === "alt_colors" && msg.data) {
      const d = msg.data;
      const alternatives = (d.alternatives as { hex: string; name: string; reason: string }[]) || [];
      return (
        <div key={i} className="flex justify-start">
          <div className="max-w-[90%] bg-gradient-to-br from-amber-50 to-white border border-amber-200 rounded-2xl p-4">
            <p className="text-[11px] text-amber-700 font-semibold mb-1">⚡ 자동 제안 · 더 잘 받는 색</p>
            <p className="text-xs text-stone-500 mb-3">
              현재 <span className="font-medium text-stone-700">{d.color as string}</span> 대신 비슷한 핏의 잘 받는 색 {alternatives.length}가지
            </p>
            <div className="space-y-2">
              {alternatives.map((alt, j) => (
                <div key={j} className="flex items-center gap-3 p-2 bg-white rounded-lg border border-stone-100">
                  <div
                    className="w-10 h-10 rounded-full border border-stone-200 flex-shrink-0"
                    style={{ backgroundColor: alt.hex }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-stone-800">{alt.name}</p>
                    <p className="text-[11px] text-stone-500 leading-snug">{alt.reason}</p>
                  </div>
                  <span className="text-[10px] text-stone-400 font-mono">{alt.hex}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    // 옷장 매칭 카드 (reflect → suggest_closet_match 체이닝 결과)
    if (msg.msgType === "closet_match" && msg.data) {
      const d = msg.data;
      const matches = (d.matches as { label: string; color: string; category: string; fit: string; score: number }[]) || [];
      return (
        <div key={i} className="flex justify-start">
          <div className="max-w-[90%] bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-2xl p-4">
            <p className="text-[11px] text-blue-700 font-semibold mb-1">🗂 자동 안내 · 옷장에 비슷한 옷</p>
            <p className="text-xs text-stone-500 mb-3">
              <span className="font-medium text-stone-700">{d.label as string}</span>과 비슷한 옷이 옷장에 {matches.length}벌 있어요
            </p>
            <div className="space-y-1.5">
              {matches.map((m, j) => (
                <div key={j} className="flex items-center justify-between gap-2 p-2 bg-white rounded-lg border border-stone-100">
                  <div className="min-w-0">
                    <p className="text-sm text-stone-800 truncate">{m.color} {m.label}</p>
                    <p className="text-[11px] text-stone-400">{m.category}</p>
                  </div>
                  <span className="text-xs font-bold text-emerald-600 flex-shrink-0">{m.score}점</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-blue-600 mt-3 leading-snug">
              중복 구매일 수 있으니 한 번 더 생각해보세요.
            </p>
          </div>
        </div>
      );
    }

    // 에이전트 thinking 카드 — 판단 과정 시각화
    if (msg.msgType === "thinking" && msg.thinking) {
      const t = msg.thinking;
      const stepIcon = { perceive: "👁", decide: "🧠", act: "⚡" }[t.step] || "•";
      const stepLabel = { perceive: "관찰", decide: "판단", act: "실행" }[t.step] || t.step;
      const confColor = t.confidence === "높음"
        ? "text-emerald-600 bg-emerald-50"
        : t.confidence === "낮음"
        ? "text-red-600 bg-red-50"
        : "text-stone-600 bg-stone-100";
      return (
        <div key={i} className="flex justify-start">
          <div className="max-w-[85%] bg-stone-50 border-l-2 border-stone-300 pl-3 py-2 pr-3 rounded-r-lg text-xs">
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="text-sm leading-none">{stepIcon}</span>
              <span className="font-semibold text-stone-700">{stepLabel}</span>
              <span className="text-stone-400">·</span>
              <span className="text-stone-600">{t.label}</span>
              {t.confidence && (
                <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] ${confColor}`}>{t.confidence}</span>
              )}
            </div>
            {t.detail && <p className="text-stone-500 leading-snug whitespace-pre-wrap">{t.detail}</p>}
          </div>
        </div>
      );
    }

    // 톤 분석 결과 카드
    if (msg.msgType === "tone_result" && msg.data) {
      const d = msg.data!;
      const bestColors = (d.bestColors as ColorItem[]) || [];
      const worstColors = (d.worstColors as ColorItem[]) || [];
      return (
        <div key={i} className="flex justify-start">
          <div className="max-w-[85%] bg-gradient-to-br bg-white from-amber-50 border border-amber-200 rounded-2xl p-4">
            <p className="text-xs text-amber-600 font-semibold mb-2">퍼스널 톤 분석 결과</p>
            <p className="text-lg font-bold text-stone-800 mb-1">{d.season as string}</p>
            <p className="text-xs text-stone-500 mb-3">
              {d.undertone as string} · {d.brightness as string} · {d.saturation as string}
              {d.confidence && ` · 신뢰도: ${d.confidence as string}`}
            </p>
            {d.description && (
              <p className="text-xs text-stone-600 mb-3 leading-relaxed">{d.description as string}</p>
            )}
            {bestColors.length > 0 && (
              <div className="mb-2">
                <p className="text-[11px] text-stone-500 mb-1">어울리는 색상</p>
                <div className="flex gap-1.5 flex-wrap">
                  {bestColors.map((c, j) => (
                    <div
                      key={j}
                      className="w-6 h-6 rounded-full border border-stone-200 shadow-sm"
                      style={{ backgroundColor: c.hex }}
                      title={c.name ? `${c.name}${c.reason ? ` — ${c.reason}` : ""}` : c.hex}
                    />
                  ))}
                </div>
              </div>
            )}
            {worstColors.length > 0 && (
              <div>
                <p className="text-[11px] text-stone-500 mb-1">피해야 할 색상</p>
                <div className="flex gap-1.5 flex-wrap">
                  {worstColors.map((c, j) => (
                    <div
                      key={j}
                      className="w-5 h-5 rounded-full border border-stone-200 opacity-60"
                      style={{ backgroundColor: c.hex }}
                      title={c.name ? `${c.name}${c.reason ? ` — ${c.reason}` : ""}` : c.hex}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    // 옷 분석 결과 — 에이전트형 브리핑 카드
    if (msg.msgType === "clothing_result" && msg.data) {
      const d = msg.data!;
      const score = (d.score as number) || 50;
      const fit = (d.fit as string) || "애매함";
      const reasonTags = (d.reasonTags as string[]) || [];
      const headline = (d.headline as string) || "";
      const reason = (d.reason as string) || "";
      const tip = (d.tip as string) || "";
      const nextAction = (d.nextAction as string) || "";

      // 핏 아이콘/색상
      const fitConfig = score >= 75
        ? { icon: "✓", bg: "from-emerald-50 to-teal-50", border: "border-emerald-200", accent: "text-emerald-700", bar: "bg-emerald-400", badge: "bg-emerald-100 text-emerald-700" }
        : score >= 50
        ? { icon: "△", bg: "from-amber-50", border: "border-amber-200", accent: "text-amber-700", bar: "bg-amber-400", badge: "bg-amber-100 text-amber-700" }
        : { icon: "✕", bg: "from-red-50 to-rose-50", border: "border-red-200", accent: "text-red-700", bar: "bg-red-400", badge: "bg-red-100 text-red-700" };

      return (
        <div key={i} className="flex justify-start">
          <div className={`max-w-[88%] bg-gradient-to-br ${fitConfig.bg} border ${fitConfig.border} rounded-2xl overflow-hidden`}>
            {/* 헤더: 한 줄 판단 */}
            <div className="px-4 pt-4 pb-2">
              <div className="flex items-center gap-2 mb-2">
                <div className="flex items-center gap-1.5">
                  <div className="w-4 h-4 rounded-full border border-stone-300" style={{ backgroundColor: d.colorHex as string }} />
                  <span className="text-xs text-stone-500">{d.color as string} {d.label as string}</span>
                </div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${fitConfig.badge}`}>
                  {fit} {score}점
                </span>
              </div>
              {/* 점수 바 */}
              <div className="w-full h-1.5 bg-white/60 rounded-full overflow-hidden mb-3">
                <div className={`h-full rounded-full ${fitConfig.bar}`} style={{ width: `${score}%` }} />
              </div>
              {/* headline — 핵심 한 줄 판단 */}
              {headline && (
                <p className={`text-sm font-semibold ${fitConfig.accent} leading-snug`}>{headline}</p>
              )}
            </div>

            {/* 본문: 이유 + 팁 */}
            <div className="px-4 pb-3 space-y-1.5">
              {reason && (
                <p className="text-xs text-stone-600 leading-relaxed">{reason}</p>
              )}
              {tip && (
                <p className="text-xs text-stone-700 leading-relaxed font-medium">{tip}</p>
              )}
            </div>

            {/* 태그 */}
            {reasonTags.length > 0 && (
              <div className="px-4 pb-3 flex flex-wrap gap-1">
                {reasonTags.map((tag, j) => (
                  <span key={j} className="text-[10px] px-1.5 py-0.5 bg-white/70 text-stone-500 rounded">{tag}</span>
                ))}
              </div>
            )}

            {/* 다음 행동 제안 */}
            {nextAction && (
              <div className="px-4 pb-4 border-t border-black/5 pt-2">
                <p className="text-xs text-stone-500 leading-relaxed">{nextAction}</p>
              </div>
            )}
          </div>
        </div>
      );
    }

    // 액션 버튼
    if (msg.msgType === "actions" && msg.buttons) {
      return (
        <div key={i} className="flex justify-start">
          <div className="flex flex-wrap gap-2">
            {msg.buttons.map((btn, j) => (
              <button
                key={j}
                onClick={() => handleAction(btn.action)}
                disabled={loading}
                className="px-4 py-2 bg-amber-700 text-white text-sm rounded-xl font-medium hover:bg-amber-800 transition-colors disabled:opacity-50"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      );
    }

    // 일반 텍스트 메시지
    return (
      <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
        <div
          className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
            msg.role === "user"
              ? "bg-amber-700 text-white rounded-br-md"
              : "bg-white border border-stone-200 rounded-bl-md"
          }`}
        >
          {msg.imageUrl && msg.role === "user" && (
            <img src={msg.imageUrl} alt="업로드" className="w-full max-w-[200px] rounded-lg mb-2" />
          )}
          <div className="whitespace-pre-wrap">{msg.content}</div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col h-screen pb-20">
      <IntroModal
        forceOpen={showIntro}
        onClose={() => setShowIntro(false)}
        onDemoStart={() => loadDemoSeed()}
      />
      <ResumeModal tone={resumeTone} />
      {/* Header */}
      <div className="p-4 border-b border-stone-200 bg-white flex items-start justify-between">
        <div>
          <h1 className="text-lg font-bold">PaletteFit AI</h1>
          <p className="text-xs text-stone-400">퍼스널 톤 진단 · 옷 궁합 분석 · 옷장 매칭</p>
        </div>
        <button
          onClick={() => setShowIntro(true)}
          className="text-xs text-stone-400 hover:text-stone-700 px-2 py-1 rounded border border-stone-200"
          aria-label="앱 소개 다시 보기"
        >
          소개
        </button>
      </div>

      {/* Quick Actions (첫 화면) */}
      {messages.length <= 2 && (
        <div className="flex gap-2 px-4 pt-3 overflow-x-auto scrollbar-hide">
          {(hasTone
            ? ["옷 사진 분석", "옷장 베스트 보기", "톤 다시 보기"]
            : ["얼굴 사진으로 톤 분석", "톤 직접 선택하기"]
          ).map((label) => (
            <button
              key={label}
              onClick={() => {
                if (label === "얼굴 사진으로 톤 분석") handleImageUpload("tone");
                else if (label === "톤 직접 선택하기") setShowToneSelect(true);
                else if (label === "옷 사진 분석") handleImageUpload("clothing");
                else if (label === "옷장 베스트 보기") handleAction("ask_closet_top");
                else if (label === "톤 다시 보기") sendToAgent("내 퍼스널 톤 다시 알려줘", undefined, undefined, { silent: true, systemNote: "톤 다시 보기" });
              }}
              disabled={loading}
              className="px-3 py-1.5 bg-stone-100 rounded-full text-sm whitespace-nowrap text-stone-600 hover:bg-stone-200 transition-colors disabled:opacity-50"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 pb-20 space-y-3">
        {messages.map((msg, i) => renderMessage(msg, i))}
        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-stone-200 rounded-2xl rounded-bl-md px-4 py-3 text-sm text-stone-400">
              <span className="inline-block animate-pulse">생각하고 있어요...</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 톤 직접 선택 모달 */}
      {showToneSelect && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-end justify-center">
          <div className="bg-white rounded-t-2xl w-full max-w-lg p-5">
            <p className="text-sm font-bold text-stone-800 mb-3">퍼스널 톤을 선택하세요</p>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {SEASONS.map((s) => (
                <button
                  key={s}
                  onClick={() => handleSelectTone(s)}
                  className="px-4 py-3 border border-stone-200 rounded-xl text-sm hover:bg-amber-50 hover:border-amber-300 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
            <button onClick={() => setShowToneSelect(false)} className="w-full py-2 text-sm text-stone-400">
              취소
            </button>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="fixed bottom-[70px] left-0 right-0 p-3 bg-white border-t border-stone-200 z-40 max-w-lg mx-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendToAgent(input);
          }}
          className="flex gap-2 items-center"
        >
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (hasTone) {
                  setShowImageMenu((v) => !v);
                } else {
                  handleImageUpload("tone");
                }
              }}
              disabled={loading}
              className="w-10 h-10 flex items-center justify-center bg-stone-100 rounded-xl text-lg disabled:opacity-50"
              title="사진 업로드"
            >
              📷
            </button>
            {showImageMenu && (
              <div className="absolute bottom-12 left-0 bg-white border border-stone-200 rounded-xl shadow-lg overflow-hidden z-50 w-40">
                <button
                  type="button"
                  onClick={() => { setShowImageMenu(false); handleImageUpload("tone"); }}
                  className="w-full px-4 py-2.5 text-left text-sm hover:bg-stone-50 transition-colors"
                >
                  🎨 톤 재분석
                </button>
                <button
                  type="button"
                  onClick={() => { setShowImageMenu(false); handleImageUpload("clothing"); }}
                  className="w-full px-4 py-2.5 text-left text-sm hover:bg-stone-50 transition-colors border-t border-stone-100"
                >
                  👕 옷 궁합 분석
                </button>
              </div>
            )}
          </div>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="내 톤·옷장에 대해 물어보세요..."
            className="flex-1 px-4 py-2.5 bg-stone-100 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-700/30"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="px-4 py-2.5 bg-amber-700 text-white rounded-xl font-medium text-sm disabled:opacity-50"
          >
            전송
          </button>
        </form>
      </div>
    </div>
  );
}
