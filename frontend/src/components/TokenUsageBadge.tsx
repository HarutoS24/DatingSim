import { useState } from "react";
import { useGameStore } from "../state/gameStore";

// Haiku 4.5 の公開価格（$/M tokens）。
// 出典: Anthropic 公式 pricing ページ（変動の可能性あり）。
// 表示は概算（≈）として扱い、誤解を避けるため UI 側で「≈」マークを付ける。
//
// バックエンド側は cache TTL=1h を使用しているため、cache_creation の単価は
// 通常 input の 2 倍（5min TTL の場合は 1.25 倍）。
const HAIKU_45_PRICING = {
  input: 0.8,
  output: 4.0,
  cacheRead: 0.08,
  cacheCreation1h: 1.6,
};

// 大きな数を 1.2K / 3.4M にコンパクト整形する。
function compact(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}K`;
  return `${(n / 1_000_000).toFixed(2)}M`;
}

function estimateUsd(stats: {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}): number {
  // input は cache_read / cache_creation 分が含まれるか含まれないかが SDK 側で明確に分離されているので、
  // ここでは「inputTokens は通常 input（非キャッシュ）の累積」「cacheReadTokens は cache hit 分」
  // 「cacheCreationTokens は cache 作成分」として加算する想定。
  // 通常 input = inputTokens のみで、cache 系は別カウント。
  const usd =
    (stats.inputTokens * HAIKU_45_PRICING.input) / 1_000_000 +
    (stats.outputTokens * HAIKU_45_PRICING.output) / 1_000_000 +
    (stats.cacheReadTokens * HAIKU_45_PRICING.cacheRead) / 1_000_000 +
    (stats.cacheCreationTokens * HAIKU_45_PRICING.cacheCreation1h) / 1_000_000;
  return usd;
}

export function TokenUsageBadge() {
  const stats = useGameStore((s) => s.tokenStats);
  const reset = useGameStore((s) => s.resetTokenStats);
  const [open, setOpen] = useState(false);

  const usd = estimateUsd(stats);
  const cacheableTotal = stats.cacheReadTokens + stats.cacheCreationTokens;
  const cacheHitRate =
    cacheableTotal > 0 ? (stats.cacheReadTokens / cacheableTotal) * 100 : 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-[9px] px-1.5 py-0.5 rounded bg-white border border-zinc-300 text-zinc-700 hover:bg-zinc-50 leading-tight font-mono"
        title="クリックでトークン使用量の詳細を表示"
      >
        in:{compact(stats.inputTokens)} cache:{compact(stats.cacheReadTokens)} ≈$
        {usd.toFixed(4)}
      </button>

      {open && (
        <>
          {/* 背景クリックで閉じる */}
          <div
            className="absolute inset-0 z-30 bg-black/30"
            onClick={() => setOpen(false)}
          />
          <div className="absolute top-7 right-2 z-40 w-[260px] rounded-md border border-zinc-300 bg-white shadow-xl text-[11px] text-zinc-700">
            <div className="px-3 py-2 border-b border-zinc-200 flex items-center justify-between">
              <span className="font-semibold">トークン使用量（累積）</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                ✕
              </button>
            </div>
            <div className="px-3 py-2 space-y-1 font-mono">
              <Row label="LLM コール数" value={String(stats.callCount)} />
              <Row label="input (通常課金)" value={compact(stats.inputTokens)} />
              <Row
                label="cache_read (≈1/10価格)"
                value={compact(stats.cacheReadTokens)}
              />
              <Row
                label="cache_creation (≈2倍, 1h TTL)"
                value={compact(stats.cacheCreationTokens)}
              />
              <Row label="output" value={compact(stats.outputTokens)} />
              <div className="border-t border-zinc-200 mt-1 pt-1">
                <Row
                  label="cache hit 率"
                  value={
                    cacheableTotal > 0 ? `${cacheHitRate.toFixed(1)}%` : "—"
                  }
                />
                <Row label="概算コスト" value={`≈ $${usd.toFixed(5)}`} />
              </div>
            </div>
            <div className="px-3 py-2 border-t border-zinc-200 flex items-center justify-between text-[10px] text-zinc-500">
              <span>Haiku 4.5 の公開価格で概算</span>
              <button
                type="button"
                onClick={() => {
                  reset();
                  setOpen(false);
                }}
                className="px-2 py-0.5 rounded border border-zinc-300 text-zinc-700 hover:bg-zinc-50"
              >
                リセット
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-zinc-500">{label}</span>
      <span className="text-zinc-800">{value}</span>
    </div>
  );
}
