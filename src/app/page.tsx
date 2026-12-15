"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import {
  API, apiFetch, CLOSET_STORAGE_KEY, saveCloset, syncClosetToTone, toClothingItem, toSummary,
  type ColorItem, type ClothingItem,
} from "@/lib/api";
import { makeThumbnail, resizeImage } from "@/lib/image";
import IntroModal from "@/components/IntroModal";
import ResumeModal from "@/components/ResumeModal";
import { ColorText, ColorMapProvider, colorMapFrom } from "@/components/ColorText";
import ItemArt from "@/components/ItemArt";
import { SEASON_PRESETS, presetOf } from "@/lib/seasons";
import { Swatch, ToneCompareBlock, VariantPanel, type ToneCompare, type Variant } from "@/components/ColorInsight";

interface ThinkingStep {
  step: "perceive" | "decide" | "act" | "reflect";
  label: string;
  detail: string;
  confidence?: "높음" | "보통" | "낮음";
}

interface AgentMsg {
  role: "user" | "assistant";
  content: string;
  msgType: "text" | "tone_result" | "clothing_result" | "actions" | "thinking" | "system_note" | "alt_colors" | "closet_match" | "compare";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: Record<string, any>;
  imageUrl?: string;
  buttons?: { label: string; action: string }[];
  thinking?: ThinkingStep;
}

const SEASONS = SEASON_PRESETS.map((p) => p.season);

interface SendOpts {
  silent?: boolean;
  systemNote?: string;
  action?: string;
  retry?: boolean;
}

// 언더톤·밝기·선명도를 사람 말로 (톤 결과 카드)
const UNDERTONE_HINT: Record<string, string> = {
  웜톤: "노란빛·금빛이 도는 따뜻한 색",
  쿨톤: "푸른빛·은빛이 도는 차가운 색",
};
const BRIGHT_HINT: Record<string, string> = { 라이트: "밝고 가벼운", 딥: "깊고 진한" };
const SAT_HINT: Record<string, string> = { 클리어: "맑고 선명한", 소프트: "회색빛이 살짝 섞인 부드러운" };
const toneSentence = (undertone?: string, brightness?: string, saturation?: string) => {
  const base = UNDERTONE_HINT[undertone ?? ""];
  const detail = [BRIGHT_HINT[brightness ?? ""], SAT_HINT[saturation ?? ""]].filter(Boolean).join(", ");
  if (!base) return "";
  return detail ? `${base} 중에서도 ${detail} 색이 가장 잘 받아요.` : `${base}이 잘 받아요.`;
};

const RETRY_ACTIONS: AgentMsg = {
  role: "assistant",
  content: "",
  msgType: "actions",
  buttons: [{ label: "다시 시도", action: "retry" }],
};

const fitTone = (score: number) =>
  score >= 75 ? "text-emerald-600" : score >= 50 ? "text-amber-600" : "text-red-600";

const STORAGE_KEY = "palettefit_chat";
const CLOSET_KEY = CLOSET_STORAGE_KEY;
// 판단 과정 타임라인을 처음 한 번 펼쳐서 설명했는지
const TRACE_COACHED_KEY = "palettefit_trace_coached";

const STEP_META: Record<ThinkingStep["step"], { icon: string; label: string }> = {
  perceive: { icon: "👁", label: "관찰" },
  decide: { icon: "🧠", label: "판단" },
  act: { icon: "⚡", label: "실행" },
  reflect: { icon: "🔁", label: "돌아보기" },
};

export default function AgentPage() {
  const [messages, setMessages] = useState<AgentMsg[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showToneSelect, setShowToneSelect] = useState(false);
  // 톤 선택 시트에서 고른 시즌 — '저장'을 눌러야 확정 (누르자마자 옷장 점수가 바뀌지 않게)
  const [pickSeason, setPickSeason] = useState<string | null>(null);
  // 지금 저장된 톤 시즌 — 예전 톤으로 분석한 카드를 구분하는 데 쓴다
  const [currentSeason, setCurrentSeason] = useState<string | null>(null);
  const [showIntro, setShowIntro] = useState(false);
  const [hasTone, setHasTone] = useState(false);
  // 분석한 옷 전체 기록 (옷장 기억력)
  const [closetMemory, setClosetMemory] = useState<ClothingItem[]>([]);
  const [resumeTone, setResumeTone] = useState<{ season?: string; analyzedAt?: string } | null>(null);
  // 대기 체감 — 요청 시작 시각과 1초 틱 (사진 분석은 10~20초 걸림)
  const [loadingSince, setLoadingSince] = useState(0);
  const [loadingWithImage, setLoadingWithImage] = useState(false);
  const [now, setNow] = useState(0);
  // 사진을 끌어다 놓는 중인지 (데스크톱 쇼핑몰 이미지 드래그)
  const [dragging, setDragging] = useState(false);
  // 실패 시 "다시 시도"용 마지막 요청
  const lastRequestRef = useRef<{ text: string; image?: string; imageIntent?: string; opts: SendOpts } | null>(null);
  const handleFileRef = useRef<(file: File) => void>(() => {});
  const bottomRef = useRef<HTMLDivElement>(null);
  const initialized = useRef(false);

  // 이번 대화에서 분석한 옷 후보들 — 메시지에서 파생 (새로고침해도 유지)
  const candidates: ClothingItem[] = messages
    .filter((m) => m.msgType === "clothing_result" && m.data?._item)
    .map((m) => m.data!._item as ClothingItem);
  const latestItem = candidates.length > 0 ? candidates[candidates.length - 1] : null;
  const lastClothing = latestItem;
  // 판단 과정 타임라인 — 처음 완료된 묶음 하나만 펼쳐서 설명 (이후엔 접힌 요약)
  const [coachStart, setCoachStart] = useState<number | null>(null);
  useEffect(() => {
    if (coachStart !== null || loading) return;
    if (localStorage.getItem(TRACE_COACHED_KEY)) {
      setCoachStart(-1);
      return;
    }
    const groups = traceGroups(messages);
    const first = groups.find((g) => g.length >= 3);
    if (first) {
      setCoachStart(first.start);
      localStorage.setItem(TRACE_COACHED_KEY, "1");
    }
  }, [messages, loading, coachStart]);

  useEffect(() => {
    if (!loading) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [loading]);
  const elapsed = loading ? Math.max(0, Math.floor((now - loadingSince) / 1000)) : 0;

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
          setCurrentSeason(d.season);
          // 다른 화면에서 톤을 바꿨으면 에이전트가 보는 옷장 점수도 지금 톤 기준으로
          syncClosetToTone(d.toneKey).then((synced) => {
            if (synced) setClosetMemory(synced.items);
          });
        }
      })
      .catch(() => {});
  }, []);

  // 초기화: localStorage에서 대화 복원 또는 초기 메시지 설정
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        // 예전 버전에서 저장된 '샘플 옷' 카드는 더 이상 그리지 않는다
        const parsed = (JSON.parse(saved) as AgentMsg[]).filter((m) => (m.msgType as string) !== "samples");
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
              { label: "데모 톤으로 체험", action: "demo_seed" },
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
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      } catch {
        // 용량 초과 — 카드 썸네일을 빼고 대화만이라도 보존
        const slim = toSave.map((m) =>
          m.data?._item ? { ...m, data: { ...m.data, _item: { ...m.data._item, imageUrl: "" } } } : m
        );
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(slim)); } catch { /* ignore */ }
      }
    }
  }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendToAgent = async (
    text: string,
    image?: string,
    imageIntent?: string,
    opts: SendOpts = {}
  ) => {
    if (loading) return;
    if (!text.trim() && !image && !opts.action) return;
    lastRequestRef.current = { text, image, imageIntent, opts };

    if (opts.retry) {
      // 다시 시도 — 말풍선은 이미 있음
      setMessages((prev) => [...prev, { role: "assistant", content: "다시 시도하는 중", msgType: "system_note" }]);
    } else if (image) {
      // 이미지는 항상 사용자 업로드로 표시 (같이 입력한 질문이 있으면 그 문장으로)
      setMessages((prev) => [
        ...prev,
        {
          role: "user",
          content:
            text.trim() ||
            (imageIntent === "tone" ? "이 사진으로 내 톤 봐줘" : imageIntent === "clothing" ? "이 옷 나한테 어울려?" : "이 사진 봐줘"),
          msgType: "text",
          imageUrl: image,
        },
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
    setLoadingSince(Date.now());
    setNow(Date.now());
    setLoadingWithImage(!!image);
    // 옷장 저장용 썸네일은 응답을 기다리는 동안 미리 만들어 둔다
    const thumbPromise = image ? makeThumbnail(image).catch(() => "") : Promise.resolve("");

    try {
      const res = await apiFetch(`${API.agent}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          image,
          imageIntent,
          action: opts.action,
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
                colorHex: (lastClothing.colorHex as string) || "",
              }
            : null,
        }),
      });

      if (!res.ok || !res.body) {
        const msg =
          res.status === 429
            ? "요청이 많아 잠시 쉬어가요. 1분쯤 뒤에 아래 버튼으로 다시 시도해주세요."
            : "서버가 응답하지 않아요. 잠시 후 다시 시도해주세요.";
        setMessages((prev) => [...prev, { role: "assistant", content: msg, msgType: "text" }, RETRY_ACTIONS]);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let streamedText = "";
      // SSE 이벤트가 네트워크 청크 경계에서 잘릴 수 있으므로 줄 단위로 버퍼링
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const raw = line.slice(6);
          if (raw === "[DONE]") continue;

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
              if (parsed.data?.season) setCurrentSeason(parsed.data.season);
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "tone_result", data: parsed.data },
              ]);
            } else if (parsed.type === "clothing_result") {
              // 자동 옷장 추가 X — 카드마다 저장 후보(_item)를 붙여 두고, 사용자가 고른 것만 저장
              const candidate = toClothingItem(parsed.data, await thumbPromise);
              setMessages((prev) => [
                ...prev,
                { role: "assistant", content: "", msgType: "clothing_result", data: { ...parsed.data, _item: candidate } },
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
        { role: "assistant", content: "서버 연결에 실패했어요. 네트워크를 확인한 뒤 다시 시도해주세요.", msgType: "text" },
        RETRY_ACTIONS,
      ]);
    } finally {
      setLoading(false);
    }
  };

  // 파일(사진 선택·붙여넣기·끌어다 놓기) 공통 처리 — 입력창에 적어둔 질문도 함께 보낸다
  const handleFile = async (file: File, intent?: string) => {
    if (loading) return;
    try {
      const imageData = await resizeImage(file);
      sendToAgent(input, imageData, intent);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: (err as Error).message, msgType: "text" },
      ]);
    }
  };

  useEffect(() => {
    handleFileRef.current = (file: File) => handleFile(file);
  });

  // 쇼핑몰 상품 이미지를 복사해 Ctrl/Cmd+V 로 바로 붙여넣기
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith("image/"));
      if (!file) return;
      e.preventDefault();
      handleFileRef.current(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const handleImageUpload = async (intent?: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      handleFile(file, intent);
    };
    input.click();
  };

  // 방금 분석한 옷을 옷장(가진 옷)에 넣는다 — 샀거나 이미 가진 옷일 때
  const latestSaved = !!latestItem && closetMemory.some((c) => c.id === latestItem.id);
  const saveLatestToCloset = () => {
    if (!latestItem || latestSaved) return;
    const next = [{ ...latestItem, status: "owned" as const, addedAt: Date.now() }, ...closetMemory];
    if (!saveCloset(next)) {
      setMessages((prev) => [...prev, { role: "assistant", content: "브라우저 저장 공간이 가득 찼어요. 옷장에서 안 쓰는 옷을 지운 뒤 다시 시도해주세요.", msgType: "text" }]);
      return;
    }
    setClosetMemory(next);
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: `${latestItem.label.includes(latestItem.color) ? "" : latestItem.color + " "}${latestItem.label} 옷장에 추가`, msgType: "system_note" },
      { role: "assistant", content: `옷장에 넣었어요. 이제 비슷한 색의 ${latestItem.category}를 분석하면 이미 가진 옷이라고 알려드릴게요.`, msgType: "text" },
    ]);
  };

  const handleAction = (action: string) => {
    if (action === "upload_tone") {
      handleImageUpload("tone");
    } else if (action === "clothing") {
      handleImageUpload("clothing");
    } else if (action === "select_tone") {
      setShowToneSelect(true);
    } else if (action === "better_color") {
      sendToAgent("", undefined, undefined, {
        silent: true,
        systemNote: "더 잘 받는 색 찾기",
        action: "better_color",
      });
    } else if (action === "open_closet") {
      window.location.href = "/closet";
    } else if (action === "retry") {
      const req = lastRequestRef.current;
      if (req) sendToAgent(req.text, req.image, req.imageIntent, { ...req.opts, retry: true });
    } else if (action === "compare") {
      showCompare();
    } else if (action === "ask_closet_top") {
      sendToAgent("내 옷장에서 톤에 가장 잘 받는 옷 알려줘", undefined, undefined, {
        silent: true,
        systemNote: "옷장 베스트 조회",
      });
    } else if (action === "demo_seed") {
      loadDemoSeed();
    } else if (action === "save_to_closet") {
      saveLatestToCloset();
    }
  };

  // 이번 대화에서 본 후보 옷 비교 — AI 호출 없이 점수로 정리 (살까 말까 결정 돕기)
  const showCompare = () => {
    if (candidates.length < 2) return;
    setMessages((prev) => [
      ...prev,
      { role: "user", content: `지금까지 본 옷 ${candidates.length}벌 비교해줘`, msgType: "text" },
      { role: "assistant", content: "", msgType: "compare", data: { ids: candidates.map((c) => c.id) } },
    ]);
  };

  const resetChat = () => {
    if (loading) return;
    if (!window.confirm("대화 내용을 지우고 새로 시작할까요? 톤과 옷장은 그대로 남아요.")) return;
    localStorage.removeItem(STORAGE_KEY);
    setMessages([
      {
        role: "assistant",
        content: hasTone
          ? "새 대화를 시작했어요. 옷 사진을 올리거나 톤·옷장에 대해 물어보세요."
          : "새 대화를 시작했어요. 먼저 퍼스널 톤을 알려주세요.",
        msgType: "text",
      },
      {
        role: "assistant",
        content: "",
        msgType: "actions",
        buttons: hasTone
          ? [
              { label: "옷 사진 분석하기", action: "clothing" },
              { label: "내 옷장 보기", action: "open_closet" },
            ]
          : [
              { label: "얼굴 사진 올리기", action: "upload_tone" },
              { label: "톤 직접 선택하기", action: "select_tone" },
              { label: "데모 톤으로 체험", action: "demo_seed" },
            ],
      },
    ]);
  };

  const loadDemoSeed = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`${API.demo.seed}`, { method: "POST" });
      if (!res.ok) throw new Error("seed failed");
      const data = await res.json();
      setHasTone(true);
      if (data.tone?.season) setCurrentSeason(data.tone.season);
      const seededRaw = (data.closet || []) as {
        label: string; color: string; category: string; fit: string; score: number; colorHex?: string;
        reasonTags?: string[]; headline?: string; reason?: string; tip?: string; suggestion?: string; }[];
      const seededCloset: ClothingItem[] = seededRaw.map((s, i) => ({
        id: `demo-${Date.now()}-${i}`,
        imageUrl: "",
        label: s.label,
        color: s.color,
        colorHex: s.colorHex || "#cccccc",
        category: s.category,
        fit: (s.fit as ClothingItem["fit"]) || "애매함",
        score: s.score,
        status: "owned",
        // 점수·설명은 서버가 실제 옷 분석과 같은 계산으로 매긴 값
        reasonTags: s.reasonTags || [],
        headline: s.headline || "",
        reason: s.reason || "",
        tip: s.tip || "",
        suggestion: s.suggestion || "",
        matchingRecommendation: "",
        toneKey: data.toneKey, // 데모 톤 기준으로 매긴 점수
        explainedBy: "rule", // 서버가 규칙으로 쓴 설명 — 옷장에서 열면 AI 설명으로 바뀐다
        addedAt: Date.now() - i * 1000,
      }));
      const ownedCount = seededCloset.length;
      setClosetMemory(seededCloset);
      saveCloset(seededCloset);
      setMessages([
        { role: "user", content: "데모 톤으로 체험해볼게요", msgType: "text" },
        {
          role: "assistant",
          content: "",
          msgType: "thinking",
          thinking: {
            step: "act",
            label: "데모 톤 적용",
            detail: `미리 분석된 ${data.tone.season} + 가진 옷 ${ownedCount}벌을 불러왔어요`,
            confidence: "높음",
          },
        },
        { role: "assistant", content: "", msgType: "tone_result", data: data.tone },
        {
          role: "assistant",
          content:
            `데모 사용자는 ${data.tone.season}이고, 가진 옷이 ${ownedCount}벌 있어요.\n사고 싶은 옷 사진을 올리면 이 톤 기준으로 온도감·밝기·선명도를 하나씩 비교해 드려요.`,
          msgType: "text",
        },
        { role: "assistant", content: "", msgType: "actions", buttons: [{ label: "👕 옷 사진 올리기", action: "clothing" }] },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: "데모 톤을 불러오지 못했어요. 잠시 후 다시 시도해주세요.", msgType: "text" },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectTone = async (season: string) => {
    setShowToneSelect(false);
    setHasTone(true);
    setLoading(true);

    // 톤 화면의 '직접 선택'과 같은 값 — 어디서 골라도 옷 점수가 같다
    const preset = presetOf(season);
    if (!preset) { setLoading(false); return; }
    const toneData = {
      season, undertone: preset.undertone, brightness: preset.brightness, saturation: preset.saturation,
      description: preset.description, bestColors: preset.bestColors, worstColors: preset.worstColors,
    };

    try {
      const res = await apiFetch(`${API.tone.update}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toneData),
      });
      if (!res.ok) throw new Error("tone save failed");
      const saved = await res.json().catch(() => null);
      setCurrentSeason(season);
      // 톤이 바뀌었으니 옷장 점수도 새 톤 기준으로
      const synced = await syncClosetToTone(saved?.toneKey);
      if (synced) setClosetMemory(synced.items);

      setMessages((prev) => [
        ...prev,
        { role: "user", content: `${season}으로 선택할게요`, msgType: "text" },
        {
          role: "assistant",
          content: "",
          msgType: "tone_result",
          data: toneData,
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

  const lastActionsIndex = messages.reduce((acc, m, idx) => (m.msgType === "actions" ? idx : acc), -1);
  const last = messages[messages.length - 1];
  const isStreamingText = loading && last?.role === "assistant" && last?.msgType === "text";

  // 상황별 추천 칩 — 지금 사용자가 다음에 할 법한 행동을 입력창 위에 항상 제시
  const chips: { label: string; run: () => void }[] = !hasTone
    ? [
        { label: "📸 얼굴 사진으로 톤 분석", run: () => handleImageUpload("tone") },
        { label: "톤 직접 선택", run: () => setShowToneSelect(true) },
        { label: "데모 톤으로 체험", run: () => loadDemoSeed() },
      ]
    : [
        ...(candidates.length >= 2
          ? [{ label: `⚖️ 본 옷 ${candidates.length}벌 비교`, run: showCompare }]
          : []),
        { label: "👕 옷 사진 분석", run: () => handleImageUpload("clothing") },
        ...(latestItem
          ? [{ label: "왜 이 점수야?", run: () => sendToAgent(`방금 분석한 ${latestItem.color} ${latestItem.label}이 왜 ${latestItem.score}점인지 알려줘`) }]
          : [{ label: "옷장 베스트", run: () => handleAction("ask_closet_top") }]),
        { label: "피해야 할 색은?", run: () => sendToAgent("나한테 피해야 할 색이 뭐야?") },
        { label: "톤 다시 보기", run: () => sendToAgent("내 퍼스널 톤 다시 알려줘", undefined, undefined, { silent: true, systemNote: "톤 다시 보기" }) },
      ];

  // 화면 전체의 색 이름 → 실제 색 (문장 속 색 이름 옆에 색 동그라미를 붙일 때 사용)
  // 뒤에 올수록 우선: 옷장 < 내 톤 팔레트 < 대안 색 < 이번 대화에서 분석한 옷 색
  const colorMap = useMemo(() => {
    const tone = [...messages].reverse().find((m) => m.msgType === "tone_result")?.data;
    const toneColors = tone ? [...((tone.bestColors as ColorItem[]) || []), ...((tone.worstColors as ColorItem[]) || [])] : [];
    return colorMapFrom(
      closetMemory.map((c) => ({ name: c.color, hex: c.colorHex })),
      toneColors,
      messages.filter((m) => m.msgType === "alt_colors").flatMap((m) => (m.data?.alternatives as ColorItem[]) || []),
      messages
        .filter((m) => m.msgType === "clothing_result")
        .flatMap((m) => [
          { name: m.data?.color as string, hex: m.data?.colorHex as string },
          ...((m.data?.variants as Variant[]) || []),
        ]),
    );
  }, [messages, closetMemory]);

  // ── 메시지 렌더링 ──
  const renderMessage = (msg: AgentMsg, i: number) => {
    // 시스템 한 줄 알림 (버튼 클릭 등으로 발생한 액션 마킹)
    if (msg.msgType === "system_note") {
      return (
        <div key={i} className="flex justify-center">
          <span className="text-[11px] text-stone-400 px-2 py-1">· <ColorText text={msg.content} /></span>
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
              현재 <span className="font-medium text-stone-700"><ColorText text={d.color as string} extra={d.colorHex ? { [d.color as string]: d.colorHex as string } : undefined} /></span> 대신 비슷한 핏의 잘 받는 색 {alternatives.length}가지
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
                    <p className="text-[11px] text-stone-500 leading-snug"><ColorText text={alt.reason} /></p>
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
              <span className="font-medium text-stone-700"><ColorText text={d.label as string} /></span>과 비슷한 옷이 옷장에 {matches.length}벌 있어요
            </p>
            <div className="space-y-1.5">
              {matches.map((m, j) => (
                <div key={j} className="flex items-center justify-between gap-2 p-2 bg-white rounded-lg border border-stone-100">
                  <div className="min-w-0">
                    <p className="text-sm text-stone-800 truncate"><ColorText text={`${m.color} ${m.label}`} /></p>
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

    // 후보 비교 카드 — 점수 순 정렬, 카드에서 바로 저장
    if (msg.msgType === "compare" && msg.data) {
      const ids = (msg.data.ids as string[]) || [];
      const items = ids
        .map((id) => candidates.find((c) => c.id === id))
        .filter((c): c is ClothingItem => !!c)
        .sort((a, b) => b.score - a.score);
      if (items.length === 0) return null;
      const best = items[0];
      const verdict =
        best.score >= 75
          ? `${best.color} ${best.label}이(가) 가장 잘 받아요 (${best.score}점).`
          : best.score >= 50
          ? `확실히 잘 받는 옷은 없어요. 그나마 ${best.color} ${best.label}이(가) 가장 나아요 (${best.score}점).`
          : "모두 톤과 충돌이 있어요. 마음에 드는 디자인의 다른 색을 찾아보는 게 좋아요.";
      return (
        <div key={i} className="flex justify-start">
          <div className="w-[90%] bg-white border border-stone-200 rounded-2xl p-4">
            <p className="text-[11px] text-stone-500 font-semibold mb-1">⚖️ 후보 비교 · 톤 점수 순</p>
            <p className="text-sm font-semibold text-stone-800 mb-3 leading-snug"><ColorText text={verdict} extra={{ [best.color]: best.colorHex }} /></p>
            <div className="space-y-1.5">
              {items.map((it, j) => (
                <div key={it.id} className="flex items-center gap-2.5 p-2 rounded-lg border border-stone-100">
                  <span className="w-4 text-xs text-stone-400 text-center">{j + 1}</span>
                  <ItemThumb item={it} size="w-10 h-10" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-stone-800 truncate"><ColorText text={`${it.color} ${it.label}`} extra={{ [it.color]: it.colorHex }} /></p>
                    <p className={`text-[11px] font-semibold ${fitTone(it.score)}`}>{it.fit} · {it.score}점</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }

    // 에이전트 thinking 카드 — 한 단계만 있을 때 (여러 단계는 TraceGroup으로 묶어서 렌더)
    if (msg.msgType === "thinking" && msg.thinking) {
      return (
        <div key={i} className="flex justify-start">
          <ThinkingCard t={msg.thinking} />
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
            <div className="flex flex-wrap gap-1 mb-2">
              {[d.undertone, d.brightness, d.saturation].filter(Boolean).map((k) => (
                <span key={k as string} className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-amber-200 text-stone-700">
                  {k as string}
                </span>
              ))}
              {d.confidence && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-500">신뢰도 {d.confidence as string}</span>
              )}
            </div>
            {/* 톤 용어를 사람 말로 */}
            <p className="text-[11px] text-stone-600 mb-3 leading-relaxed">
              {toneSentence(d.undertone as string, d.brightness as string, d.saturation as string)}
            </p>
            {d.description && (
              <p className="text-xs text-stone-600 mb-3 leading-relaxed"><ColorText text={d.description as string} /></p>
            )}
            {bestColors.length > 0 && (
              <div className="mb-3">
                <p className="text-[11px] font-semibold text-emerald-700 mb-1.5">★ 잘 받는 색 {bestColors.length}가지</p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {bestColors.map((c, j) => (
                    <div key={j} title={c.reason || c.hex} className="min-w-0">
                      <Swatch hex={c.hex} name={c.name || c.hex} size="w-5 h-5" />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {worstColors.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold text-red-700 mb-1.5">⚠ 피해야 할 색 {worstColors.length}가지</p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                  {worstColors.map((c, j) => (
                    <div key={j} title={c.reason || c.hex} className="min-w-0">
                      <Swatch hex={c.hex} name={c.name || c.hex} size="w-4 h-4" muted />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[10px] text-stone-400 mt-3">옷 사진을 올리면 이 팔레트와 비교해 점수를 매겨요.</p>
          </div>
        </div>
      );
    }

    // 옷 분석 결과 — 에이전트형 브리핑 카드
    if (msg.msgType === "clothing_result" && msg.data) {
      const d = msg.data!;
      const score = (d.score as number) ?? 50;
      const fit = (d.fit as string) || "애매함";
      const reasonTags = (d.reasonTags as string[]) || [];
      const headline = (d.headline as string) || "";
      const reason = (d.reason as string) || "";
      const tip = (d.tip as string) || "";
      const nextAction = (d.nextAction as string) || "";
      const item = d._item as ClothingItem | undefined;
      const variants = (d.variants as Variant[]) || [];
      const toneCompare = d.toneCompare as ToneCompare | undefined;
      const season = (d.userSeason as string) || toneCompare?.season || "";
      // 이 카드 문장 속 색 이름은 사진에서 잰 실제 색으로 칠한다
      const cardColors = colorMapFrom([{ name: d.color as string, hex: d.colorHex as string }, ...variants]);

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
              <div className="flex items-center gap-2.5 mb-2">
                {item && <ItemThumb item={item} size="w-12 h-12" />}
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-stone-800 truncate"><ColorText text={d.label as string} extra={cardColors} /></p>
                  {/* 무슨 색을 누구 기준으로 봤는지 명확히 */}
                  <div className="flex items-center gap-1 mt-0.5 text-[11px] text-stone-500 min-w-0">
                    <span className="flex-shrink-0">{variants.length ? "추천 색" : "옷 색"}</span>
                    <Swatch hex={d.colorHex as string} name={d.color as string} size="w-3.5 h-3.5" />
                    {season && (
                      <>
                        <span className="text-stone-300">·</span>
                        <span className="truncate">내 톤 <b className="text-stone-700 font-semibold">{season}</b></span>
                      </>
                    )}
                  </div>
                  <span className={`inline-block mt-1 text-xs px-2 py-0.5 rounded-full font-medium ${fitConfig.badge}`}>
                    {fitConfig.icon} {fit} {score}점
                  </span>
                  {season && currentSeason && season !== currentSeason && (
                    <p className="mt-1 text-[11px] text-stone-500 bg-white/70 border border-stone-200 rounded-md px-1.5 py-0.5 leading-snug">
                      이전 톤({season}) 기준 결과예요 · 지금은 {currentSeason}
                    </p>
                  )}
                </div>
              </div>
              {/* 점수 바 */}
              <div className="w-full h-1.5 bg-white/60 rounded-full overflow-hidden mb-3">
                <div className={`h-full rounded-full ${fitConfig.bar}`} style={{ width: `${score}%` }} />
              </div>
              {/* headline — 핵심 한 줄 판단 */}
              {headline && (
                <p className={`text-sm font-semibold ${fitConfig.accent} leading-snug`}><ColorText text={headline} extra={cardColors} /></p>
              )}
            </div>

            {/* 색상 옵션이 여러 개면 — 어떤 색을 고를지 먼저 */}
            {variants.length >= 2 && (
              <div className="px-4 pb-3">
                <VariantPanel
                  variants={variants}
                  summary={d.variantSummary as string}
                  season={season}
                />
              </div>
            )}

            {/* 내 톤 vs 이 옷 색 — 점수 근거 */}
            {toneCompare?.rows?.length ? (
              <div className="px-4 pb-3">
                <ToneCompareBlock tc={toneCompare} colorName={d.color as string} colorHex={d.colorHex as string} score={score} />
              </div>
            ) : null}

            {/* 본문: 이유 + 팁 */}
            <div className="px-4 pb-3 space-y-1.5">
              {reason && (
                <p className="text-xs text-stone-600 leading-relaxed"><ColorText text={reason} extra={cardColors} /></p>
              )}
              {tip && (
                <p className="text-xs text-stone-700 leading-relaxed font-medium"><ColorText text={tip} extra={cardColors} /></p>
              )}
            </div>

            {/* 태그 (비교표가 없던 예전 결과용) */}
            {!toneCompare && reasonTags.length > 0 && (
              <div className="px-4 pb-3 flex flex-wrap gap-1">
                {reasonTags.map((tag, j) => (
                  <span key={j} className="text-[10px] px-1.5 py-0.5 bg-white/70 text-stone-500 rounded">{tag}</span>
                ))}
              </div>
            )}

            {/* 다음 행동 제안 */}
            {nextAction && (
              <div className="px-4 pb-3 border-t border-black/5 pt-2">
                <p className="text-xs text-stone-500 leading-relaxed"><ColorText text={nextAction} extra={cardColors} /></p>
              </div>
            )}

          </div>
        </div>
      );
    }

    // 액션 버튼
    if (msg.msgType === "actions" && msg.buttons) {
      // 지난 버튼은 비활성화 — 지난 맥락의 버튼을 눌러 혼동하지 않도록
      const isStale = i !== lastActionsIndex;
      return (
        <div key={i} className="flex justify-start">
          <div className="flex flex-wrap gap-2">
            {msg.buttons.map((btn, j) => {
              // 첫 번째 버튼만 강조, 나머지는 보조 — 다음 행동이 한눈에 보이도록
              const primary = j === 0;
              const done = btn.action === "save_to_closet" && latestSaved;
              return (
                <button
                  key={j}
                  onClick={() => handleAction(btn.action)}
                  disabled={loading || isStale || done}
                  className={`px-4 py-2 text-sm rounded-xl font-medium transition-colors ${
                    isStale
                      ? "bg-stone-100 text-stone-400 cursor-default"
                      : primary
                      ? "bg-amber-700 text-white hover:bg-amber-800 disabled:opacity-50"
                      : "bg-white text-amber-800 border border-amber-300 hover:bg-amber-50 disabled:opacity-50"
                  }`}
                >
                  {done ? "옷장에 추가됨 ✓" : btn.label}
                </button>
              );
            })}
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
          <div className="whitespace-pre-wrap [overflow-wrap:anywhere]"><ColorText text={msg.content} /></div>
        </div>
      </div>
    );
  };

  return (
    <ColorMapProvider value={colorMap}>
    <div
      className="flex flex-col h-dvh relative"
      style={{ paddingBottom: "var(--nav-total)" }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!dragging) setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (loading) return;
        const file = Array.from(e.dataTransfer.files).find((f) => f.type.startsWith("image/"));
        if (file) {
          handleFile(file);
        } else {
          setMessages((prev) => [
            ...prev,
            { role: "assistant", content: "이미지 파일(JPG·PNG 등)만 놓을 수 있어요.", msgType: "text" },
          ]);
        }
      }}
    >
      {dragging && (
        <div className="absolute inset-0 z-[60] bg-amber-700/10 border-2 border-dashed border-amber-600 rounded-2xl flex items-center justify-center pointer-events-none">
          <div className="bg-white px-5 py-4 rounded-2xl shadow text-center">
            <p className="text-3xl mb-1">👕</p>
            <p className="text-sm font-semibold text-amber-800">여기에 놓으면 바로 분석해요</p>
            <p className="text-[11px] text-stone-500 mt-0.5">사고 싶은 옷 사진 · 얼굴 사진 모두 가능</p>
          </div>
        </div>
      )}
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
        <div className="flex gap-1.5">
          <button
            onClick={resetChat}
            disabled={loading}
            className="text-xs text-stone-400 hover:text-stone-700 px-2 py-1 rounded border border-stone-200 disabled:opacity-50"
            aria-label="새 대화 시작"
          >
            새 대화
          </button>
          <button
            onClick={() => setShowIntro(true)}
            className="text-xs text-stone-400 hover:text-stone-700 px-2 py-1 rounded border border-stone-200"
            aria-label="앱 소개 다시 보기"
          >
            소개
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-6 space-y-3">
        {(() => {
          // 연속된 thinking(2단계 이상)은 하나의 타임라인으로 묶는다
          const groupAt = new Map(traceGroups(messages).filter((g) => g.length >= 2).map((g) => [g.start, g.length]));
          const out: React.ReactNode[] = [];
          for (let i = 0; i < messages.length; i++) {
            const len = groupAt.get(i);
            if (len) {
              out.push(
                <div key={`trace-${i}`} className="flex justify-start">
                  <TraceGroup
                    steps={messages.slice(i, i + len).map((m) => m.thinking!)}
                    live={loading && i + len === messages.length}
                    coach={coachStart === i}
                  />
                </div>
              );
              i += len - 1;
            } else {
              out.push(renderMessage(messages[i], i));
            }
          }
          return out;
        })()}
        {loading && !isStreamingText && (
          <div className="flex justify-start">
            <div className="bg-white border border-stone-200 rounded-2xl rounded-bl-md px-4 py-3 text-sm text-stone-400">
              <span className="inline-block animate-pulse">
                {last?.msgType === "thinking" ? "다음 단계 진행 중..." : "생각하고 있어요..."}
              </span>
              {elapsed > 0 && <span className="ml-1.5 text-xs text-stone-300 tabular-nums">{elapsed}초</span>}
              {loadingWithImage && elapsed >= 3 && (
                <p className="text-[11px] text-stone-400 mt-1">
                  {elapsed < 25 ? "사진 분석은 보통 10~20초 걸려요" : "평소보다 오래 걸리고 있어요. 조금만 더 기다려주세요"}
                </p>
              )}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 톤 직접 선택 모달 */}
      {showToneSelect && (
        <div className="fixed inset-0 bg-black/40 z-[70] flex items-end justify-center" onClick={() => { setShowToneSelect(false); setPickSeason(null); }}>
          <div className="bg-white rounded-t-3xl w-full max-w-lg sheet-pad shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-stone-200" aria-hidden />
            <p className="text-base font-bold text-stone-800 mb-4">퍼스널 톤을 선택하세요</p>
            <div className="grid grid-cols-2 gap-2 mb-3">
              {SEASONS.map((s) => (
                <button
                  key={s}
                  onClick={() => setPickSeason(s)}
                  aria-pressed={pickSeason === s}
                  className={`px-4 py-3 border rounded-xl text-sm transition-colors ${
                    pickSeason === s
                      ? "border-amber-700 bg-amber-700/10 text-amber-800 font-semibold"
                      : "border-stone-200 hover:border-amber-300"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            {pickSeason && closetMemory.length > 0 && pickSeason !== currentSeason && (
              <p className="text-xs text-stone-500 text-center mb-2">
                저장하면 옷장 옷 {closetMemory.length}벌 점수가 {pickSeason} 기준으로 다시 매겨져요
              </p>
            )}
            <button
              onClick={() => { if (pickSeason) { handleSelectTone(pickSeason); setPickSeason(null); } }}
              disabled={!pickSeason}
              className="w-full py-3 rounded-xl bg-amber-700 text-white text-sm font-medium disabled:opacity-40"
            >
              {pickSeason ? `${pickSeason}으로 저장` : "톤을 골라주세요"}
            </button>
            <button onClick={() => { setShowToneSelect(false); setPickSeason(null); }} className="w-full py-2 mt-1 text-sm text-stone-400">
              취소
            </button>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="shrink-0 px-3 pt-2 pb-3 bg-white border-t border-stone-200">
        {!loading && (
          <div className="flex gap-1.5 mb-2 overflow-x-auto scrollbar-hide -mx-3 px-3">
            {chips.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={c.run}
                className="px-3 py-1.5 bg-stone-100 rounded-full text-xs whitespace-nowrap text-stone-600 hover:bg-amber-50 hover:text-amber-800 transition-colors"
              >
                {c.label}
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendToAgent(input);
          }}
          className="flex gap-2 items-center"
        >
          <button
            type="button"
            onClick={() => handleImageUpload()}
            disabled={loading}
            className="w-10 h-10 flex-shrink-0 flex items-center justify-center bg-stone-100 rounded-xl text-lg disabled:opacity-50"
            title="사진 올리기 — 얼굴인지 옷인지 AI가 판단해요"
            aria-label="사진 올리기"
          >
            📷
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="질문하거나 옷 사진을 끌어다 놓으세요"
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
    </ColorMapProvider>
  );
}

function ItemThumb({ item, size }: { item: ClothingItem; size: string }) {
  if (item.imageUrl) {
    return <img src={item.imageUrl} alt={item.label} className={`${size} rounded-lg object-cover flex-shrink-0 border border-stone-200`} />;
  }
  return (
    <div className={`${size} rounded-lg flex-shrink-0 border border-stone-200 overflow-hidden`}>
      <ItemArt colorHex={item.colorHex} category={item.category} label={item.label} />
    </div>
  );
}

function ThinkingCard({ t }: { t: ThinkingStep }) {
  const meta = STEP_META[t.step] ?? { icon: "•", label: t.step };
  const confColor = t.confidence === "높음"
    ? "text-emerald-600 bg-emerald-50"
    : t.confidence === "낮음"
    ? "text-red-600 bg-red-50"
    : "text-stone-600 bg-stone-100";
  return (
    <div className="max-w-[85%] bg-stone-50 border-l-2 border-stone-300 pl-3 py-2 pr-3 rounded-r-lg text-xs">
      <div className="flex items-center gap-1.5 mb-0.5">
        <span className="text-sm leading-none">{meta.icon}</span>
        <span className="font-semibold text-stone-700">{meta.label}</span>
        <span className="text-stone-400">·</span>
        <span className="text-stone-600"><ColorText text={t.label} /></span>
        {t.confidence && (
          <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] ${confColor}`}>{t.confidence}</span>
        )}
      </div>
      {t.detail && <p className="text-stone-500 leading-snug whitespace-pre-wrap"><ColorText text={t.detail} /></p>}
    </div>
  );
}

/** 연속된 thinking 메시지 묶음 — 시작 인덱스와 길이. */
function traceGroups(messages: AgentMsg[]): { start: number; length: number }[] {
  const groups: { start: number; length: number }[] = [];
  messages.forEach((m, i) => {
    if (m.msgType !== "thinking") return;
    const last = groups[groups.length - 1];
    if (last && last.start + last.length === i) last.length += 1;
    else groups.push({ start: i, length: 1 });
  });
  return groups;
}

/**
 * 에이전트가 한 번의 요청에서 거친 판단 단계를 하나의 타임라인으로 묶어 보여준다.
 * 접혀 있을 때도 단계 흐름(관찰→판단→실행→돌아보기)과 "규칙으로 판단 / AI 호출 절약" 같은 핵심은 보이게.
 */
function TraceGroup({ steps, live, coach }: { steps: ThinkingStep[]; live: boolean; coach: boolean }) {
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? (live || coach);
  const text = steps.map((s) => `${s.label} ${s.detail}`).join(" ");
  const badges = [
    /규칙/.test(text) && "규칙으로 판단",
    /AI 호출 0회|재사용/.test(text) && "AI 호출 절약",
    /기억/.test(text) && "지난 결정 기억",
    /자동 제시|중복 안내/.test(text) && "후속 행동 스스로 선택",
  ].filter(Boolean) as string[];

  return (
    <div className="w-[92%] rounded-xl border border-stone-200 bg-stone-50/70 overflow-hidden">
      <button
        type="button"
        onClick={() => setUserOpen(!open)}
        className="w-full text-left px-3 py-2 flex items-center gap-2"
        aria-expanded={open}
      >
        <span className="text-xs font-semibold text-stone-700">🧠 AI가 스스로 판단한 과정</span>
        <span className="text-[10px] text-stone-400">
          {live ? "진행 중…" : `${steps.length}단계`}
        </span>
        <span className="ml-auto text-[10px] text-stone-400">{open ? "접기 ▴" : "펼치기 ▾"}</span>
      </button>
      {!open && (
        <div className="px-3 pb-2 -mt-1 flex flex-wrap items-center gap-1 text-[10px] text-stone-500">
          {steps.map((s, j) => (
            <span key={j} className="flex items-center gap-1">
              {j > 0 && <span className="text-stone-300">→</span>}
              <span>{STEP_META[s.step]?.icon} {STEP_META[s.step]?.label}</span>
            </span>
          ))}
          {badges.map((b) => (
            <span key={b} className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">{b}</span>
          ))}
        </div>
      )}
      {open && (
        <div className="px-2 pb-2 space-y-1.5">
          {coach && !live && userOpen === null && (
            <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-snug">
              💡 처음이라 펼쳐뒀어요. 정해진 순서대로 실행한 게 아니라, AI가 사진 종류를 직접 알아보고 결과를 돌아본 뒤
              다음 행동(대안 색·중복 구매 안내 등)을 스스로 고른 기록이에요. 점수가 분명할 땐 AI를 부르지 않고 규칙으로 정해 비용을 아껴요.
            </p>
          )}
          {steps.map((s, j) => (
            <ThinkingCard key={j} t={s} />
          ))}
          {badges.length > 0 && (
            <div className="flex flex-wrap gap-1 px-1 pt-0.5">
              {badges.map((b) => (
                <span key={b} className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">{b}</span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
