import { useEffect, useRef, useState } from "react";
import { useGameStore } from "../state/gameStore";
import { TypingIndicator } from "./TypingIndicator";
import type { DiscussionTurn } from "../types/conversation";

// 議論モードを「タカシvsユーザーの会話画面」として全画面で出す。
// PhoneShell 内の他のレイヤーを覆うが、PhoneShell 外（壁紙など）は隠さない。
// 視覚的には ChatScreen と同じバブル表現を採用：
//   - タカシ: 左側、白バブル
//   - ユーザー: 右側、緑バブル
export function DiscussionOverlay() {
}

// 通常の議論バブル：タカシ=左白、ユーザー=右緑
function DiscussionBubble({ turn }: { turn: DiscussionTurn }) {
}

// 承諾前の保留質問バブル（log にはまだ積まれていない）
function PendingQuestionBubble({
}
