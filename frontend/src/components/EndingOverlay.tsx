import { useEffect, useState } from "react";
import { useGameStore } from "../state/gameStore";

export function EndingOverlay() {
  const phase = useGameStore((s) => s.gamePhase);
  const history = useGameStore((s) => s.history);
  const reset = useGameStore((s) => s.reset);
  const profiles = useGameStore((s) => s.profiles);
  const partnerName = profiles?.partner.displayName ?? "相手";

  // フル表示 ↔ 最小化バーのトグル。phase が変わるたびにフル表示で初期化。
  // リロード時の永続化はしない仕様（毎回フル表示から始まる）。
  const [minimized, setMinimized] = useState(false);
  useEffect(() => {
    setMinimized(false);
  }, [phase]);

  if (phase !== "cleared" && phase !== "failed") return null;

  const isClear = phase === "cleared";
  // 直近の partner ターンに gameOverReason が乗っていれば、強制終了の理由として使う。
  const lastPartnerTurn = [...history].reverse().find((t) => t.role === "partner");
  const isBoredOut = lastPartnerTurn?.gameOverReason === "partner_lost_interest";

  const icon = isClear ? "✅" : isBoredOut ? "⏰" : "❌";
  const headline = isClear
    ? "デート成立！"
    : isBoredOut
      ? "タイムアウト…"
      : "残念… 失敗";
  const sub = isClear
    ? `${partnerName}さんと会う約束ができました 🎉`
    : isBoredOut
      ? `${partnerName}さんがアプリに飽きてしまいました。返信に時間がかかりすぎたかも…`
      : `${partnerName}さんとの距離は縮められませんでした`;
  const resultColor = isClear ? "text-emerald-600" : "text-rose-600";
  const resultBorder = isClear ? "border-emerald-200" : "border-rose-200";

  // ── 最小化バー：会話履歴を観察可能にするため、画面下端に薄く固定表示 ──
  if (minimized) {
    return (
      <div className="absolute bottom-0 inset-x-0 z-40 px-2 pb-2 pointer-events-none">
        <div
          className={`pointer-events-auto flex items-center gap-2 bg-white border ${resultBorder} rounded-2xl shadow-lg px-3 py-2 animate-[bubblePop_200ms_ease-out]`}
        >
          <span className="text-base leading-none">{icon}</span>
          <div className={`text-xs font-semibold ${resultColor}`}>{headline}</div>
          <div className="flex-1" />
          <button
            onClick={() => setMinimized(false)}
            className="text-[11px] px-2 py-1 rounded-md border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            結果を見る
          </button>
          <button
            onClick={reset}
            className="text-[11px] px-2.5 py-1 rounded-md bg-emerald-500 text-white font-semibold hover:bg-emerald-600"
          >
            もう一度
          </button>
        </div>
      </div>
    );
  }

  // ── フル表示 ──
  return (
    <div className="absolute inset-0 z-40 flex items-end bg-zinc-900/30 backdrop-blur-[2px]">
      <div className="relative w-full bg-white border-t border-zinc-200 rounded-t-3xl shadow-2xl px-6 py-7 animate-[slideUp_220ms_ease-out]">
        {/* 縮小ボタン（右上）：会話履歴を観察したい時に押すと最小化バーになる */}
        <button
          onClick={() => setMinimized(true)}
          className="absolute top-3 right-3 w-8 h-8 rounded-full text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 flex items-center justify-center"
          title="閉じて会話を見る"
        >
          <span className="text-lg leading-none">×</span>
        </button>

        <div className="text-center">
          <div className="text-[11px] uppercase tracking-widest text-zinc-500 mb-1">
            RESULT
          </div>
          <div
            className={[
              "text-2xl font-bold mb-2",
              resultColor,
            ].join(" ")}
          >
            {headline}
          </div>
          <p className="text-sm text-zinc-700 leading-relaxed">{sub}</p>
        </div>
        <div className="mt-6 flex justify-center gap-3">
          <button
            onClick={() => setMinimized(true)}
            className="px-4 py-2.5 rounded-xl border border-zinc-300 text-zinc-700 text-sm font-medium hover:bg-zinc-100"
          >
            会話を見る
          </button>
          <button
            onClick={reset}
            className="px-5 py-2.5 rounded-xl bg-emerald-500 text-white text-sm font-semibold shadow-sm hover:bg-emerald-600"
          >
            もう一度プレイ
          </button>
        </div>
      </div>
    </div>
  );
}
