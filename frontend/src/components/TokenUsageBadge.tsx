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
}

function estimateUsd(stats: {
}

export function TokenUsageBadge() {
}

function Row({ label, value }: { label: string; value: string }) {
}
