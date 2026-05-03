import { useEffect, useRef, useState } from "react";
import { useGameStore } from "../state/gameStore";
import { TypingIndicator } from "./TypingIndicator";
import { TimeRemainingBar } from "./TimeRemainingBar";
import type { ChatTurn, PartnerStatus } from "../types/conversation";

export function ChatScreen() {
}

function PhasePill({ phase }: { phase: "playing" | "challenge" | "cleared" | "failed" }) {
}

// バブル間の表示遅延（ms）。1ターンが複数バブルに分割された時、LINE風に時間差で出現させる。
const BUBBLE_STAGGER_MS = 350;

// 秒数を「返信までにかかった時間」の人間可読表記にフォーマットする。
// TimeRemainingBar 側 formatRemaining と物差しを揃えるため、時間表示は
// floor時間 + round分の合算精度（"1時間30分後"）にする。これで
// 「バブルの個別表示の合計」と「バーの累積消費」の見え方が一致する。
function formatDelay(seconds: number | undefined): string | null {
}

function TurnBubbles({ turn }: { turn: ChatTurn }) {
}

function SingleBubble({
}

function PartnerStatusTag({ status }: { status: PartnerStatus }) {
}
