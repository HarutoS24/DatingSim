import { useGameStore } from "../state/gameStore";

// 累積会話時間（秒）の上限。バックエンドの maxCumulativeSeconds と揃える。
// これを超えるとバックエンドが強制的に「相手がアプリに飽きた」ゲームオーバーで終わらせる。
const MAX_CUMULATIVE_SECONDS = 86400; // 1日

// 残り時間表示の人間可読フォーマット。
// ChatScreen の formatDelay と物差しを揃える（floor時間 + round分の合算）。
// round で60分に繰り上がるエッジケースは時間繰り上げで処理する。
function formatRemaining(seconds: number): string {
}

export function TimeRemainingBar() {
}
