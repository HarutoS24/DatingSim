import { useGameStore } from "../state/gameStore";

// 累積会話時間（秒）の上限。バックエンドの maxCumulativeSeconds と揃える。
// これを超えるとバックエンドが強制的に「相手がアプリに飽きた」ゲームオーバーで終わらせる。
const MAX_CUMULATIVE_SECONDS = 86400; // 1日

// 残り時間表示の人間可読フォーマット。
// ChatScreen の formatDelay と物差しを揃える（floor時間 + round分の合算）。
// round で60分に繰り上がるエッジケースは時間繰り上げで処理する。
function formatRemaining(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s >= 3600) {
    let h = Math.floor(s / 3600);
    let m = Math.round((s % 3600) / 60);
    if (m === 60) {
      h += 1;
      m = 0;
    }
    return m > 0 ? `残り ${h}時間${m}分` : `残り ${h}時間`;
  }
  if (s >= 60) {
    return `残り ${Math.round(s / 60)}分`;
  }
  return `残り ${s}秒`;
}

export function TimeRemainingBar() {
  const history = useGameStore((s) => s.history);
  const phase = useGameStore((s) => s.gamePhase);

  // partner ターンの replyDelaySeconds を合計（avatar 側は累積対象外）
  const elapsed = history.reduce((acc, t) => {
    if (t.role !== "partner") return acc;
    return acc + (t.replyDelaySeconds ?? 0);
  }, 0);

  const remaining = Math.max(0, MAX_CUMULATIVE_SECONDS - elapsed);
  const usedPct = Math.min(100, (elapsed / MAX_CUMULATIVE_SECONDS) * 100);

  // 色は使用率で段階的に切り替える。70%超で警告、90%超で危険。
  const barColor =
    usedPct >= 90
      ? "bg-rose-500"
      : usedPct >= 70
        ? "bg-amber-400"
        : "bg-emerald-500";

  // すでにゲームが終わっている時はバーを薄く表示（情報としては残しておく）
  const dimmed = phase === "cleared" || phase === "failed";

  return (
    <div
      className={`px-3 py-1.5 bg-white border-b border-zinc-200 ${
        dimmed ? "opacity-60" : ""
      }`}
    >
      <div className="flex items-center justify-between text-[10px] text-zinc-500 mb-1">
        <span>{phase === "failed" ? "タイムアウト" : "相手の関心"}</span>
        <span className="tabular-nums">{formatRemaining(remaining)}</span>
      </div>
      <div className="h-1.5 w-full bg-zinc-200 rounded-full overflow-hidden">
        <div
          className={`h-full ${barColor} transition-[width] duration-500 ease-out`}
          style={{ width: `${100 - usedPct}%` }}
        />
      </div>
    </div>
  );
}
