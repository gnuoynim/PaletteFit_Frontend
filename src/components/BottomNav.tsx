"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/", label: "AI 에이전트", icon: "✨", exact: true },
  { href: "/tone", label: "톤 분석", icon: "🎨", exact: false },
  { href: "/closet", label: "내 옷장", icon: "👕", exact: false },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur border-t border-stone-200 z-50"
      style={{ paddingBottom: "var(--safe-b)" }}
    >
      <div className="max-w-lg mx-auto flex" style={{ height: "var(--nav-h)" }}>
        {tabs.map((tab) => {
          const isActive = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[11px] transition-colors ${
                isActive
                  ? "text-amber-700 font-semibold"
                  : "text-stone-400 hover:text-stone-600"
              }`}
            >
              <span className="text-xl leading-none">{tab.icon}</span>
              {tab.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
