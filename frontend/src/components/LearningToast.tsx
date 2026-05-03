import { useEffect, useState } from "react";
import { useGameStore } from "../state/gameStore";

// タカシが新しい知識を learned_note に書いた瞬間に表示されるトースト。
// store の recentLearningToast.id が変わったら再起動。約4秒後に自動消滅。
export function LearningToast() {
}
