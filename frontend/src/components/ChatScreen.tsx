import { useEffect, useRef, useState } from "react";
import { useGameStore } from "../state/gameStore";
import { TypingIndicator } from "./TypingIndicator";
import { TimeRemainingBar } from "./TimeRemainingBar";
import type { ChatTurn, PartnerStatus } from "../types/conversation";

export function ChatScreen() {
  const history = useGameStore((s) => s.history);
  const status = useGameStore((s) => s.status);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const profiles = useGameStore((s) => s.profiles);
  const openProfile = useGameStore((s) => s.openProfile);
  const phase = useGameStore((s) => s.gamePhase);

  const partnerName = profiles?.partner.displayName ?? "...";
  const avatarName = profiles?.avatar.displayName ?? "あなたのアバター";
  const partnerSub = profiles
    ? `${profiles.partner.age}歳・${profiles.partner.occupation.split("（")[0]}`
    : "";

  const scrollRef = useRef<HTMLDivElement>(null);
  // 各ターン内のバブルが時間差で出現するので、合計バブル数も依存に入れる必要がある。
  // total bubble count を派生値として計算し、依存配列に入れることで、
  // 同一ターン内の追加バブル出現時にも自動スクロールが追従する。
  // 旧スキーマ（texts 不在）の履歴に対しては防御的に 0 として扱う。
  const totalBubbles = history.reduce((acc, t) => acc + (t.texts?.length ?? 0), 0);
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [totalBubbles, status]);

  const showAvatarTyping = status === "avatar_thinking";
  const showPartnerTyping = status === "partner_thinking";

  return (
    <div className="flex flex-col h-full bg-[#f6f7f9]">
      {/* ヘッダー: 左=相手プロフィールへ / 右=自分プロフィールへ */}
      <div className="px-3 py-2.5 border-b border-zinc-200 flex items-center justify-between bg-white">
        <button
          onClick={() => openProfile("partner")}
          className="flex items-center gap-3 hover:bg-zinc-100 rounded-lg px-2 py-1 -mx-2 -my-1 transition-colors"
        >
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-pink-400 to-purple-500" />
          <div className="text-left">
            <div className="text-sm font-semibold leading-tight text-zinc-900">
              {partnerName}
            </div>
            <div className="text-[10px] text-zinc-500 leading-tight mt-0.5">
              {partnerSub}
            </div>
          </div>
        </button>
        <div className="flex items-center gap-2">
          <PhasePill phase={phase} />
          <button
            onClick={() => openProfile("avatar")}
            className="text-[11px] px-2.5 py-1 rounded-md bg-zinc-100 border border-zinc-200 text-zinc-700 hover:bg-zinc-200"
          >
            あなた
          </button>
        </div>
      </div>

      {/* 累積会話時間（=相手の関心）バー。 */}
      <TimeRemainingBar />

      {/* メッセージリスト */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-3 py-4 space-y-2"
      >
        {history.length === 0 && status === "idle" && (
          <div className="text-center text-xs text-zinc-500 py-8 leading-relaxed">
            マッチしました ✨<br />
            あなたから声をかけてみよう。<br />
            上のヘッダーをタップでプロフィールが見られます。<br />
            下の枠に <span className="text-zinc-700 font-medium">アバターへのアドバイス</span>
            を書いて送信してください。
          </div>
        )}

        {history.map((turn, i) => (
          <TurnBubbles key={i} turn={turn} />
        ))}

        {showAvatarTyping && (
          <TypingIndicator side="avatar" label={`${avatarName}がメッセージを書いています…`} />
        )}

        {showPartnerTyping && (
          <TypingIndicator side="partner" label={`${partnerName}が返信を考えています…`} />
        )}

        {status === "error" && errorMessage && (
          <div className="text-rose-600 text-xs px-1">エラー: {errorMessage}</div>
        )}
      </div>
    </div>
  );
}

function PhasePill({ phase }: { phase: "playing" | "challenge" | "cleared" | "failed" }) {
  if (phase === "playing") {
    return null;
  }
  const map = {
    challenge: { label: "誘い中", className: "bg-amber-50 border-amber-300 text-amber-800" },
    cleared: { label: "成立", className: "bg-emerald-50 border-emerald-300 text-emerald-800" },
    failed: { label: "失敗", className: "bg-rose-50 border-rose-300 text-rose-800" },
  } as const;
  const m = map[phase];
  return (
    <span
      className={[
        "text-[10px] px-2 py-0.5 rounded-full border font-medium",
        m.className,
      ].join(" ")}
    >
      {m.label}
    </span>
  );
}

// バブル間の表示遅延（ms）。1ターンが複数バブルに分割された時、LINE風に時間差で出現させる。
const BUBBLE_STAGGER_MS = 350;

// 秒数を「返信までにかかった時間」の人間可読表記にフォーマットする。
// TimeRemainingBar 側 formatRemaining と物差しを揃えるため、時間表示は
// floor時間 + round分の合算精度（"1時間30分後"）にする。これで
// 「バブルの個別表示の合計」と「バーの累積消費」の見え方が一致する。
function formatDelay(seconds: number | undefined): string | null {
  if (seconds === undefined || seconds <= 0) return null;
  if (seconds < 60) return `${seconds}秒後`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}分後`;
  if (seconds < 86400) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds % 3600) / 60);
    if (m === 60) {
      // round で 60 分に繰り上がるケースは時間に繰り上げて分は0
      return `${h + 1}時間後`;
    }
    return m > 0 ? `${h}時間${m}分後` : `${h}時間後`;
  }
  const d = Math.floor(seconds / 86400);
  const remH = Math.round((seconds % 86400) / 3600);
  if (remH === 24) {
    return d + 1 === 1 ? "翌日" : `${d + 1}日後`;
  }
  if (d === 1 && remH === 0) return "翌日";
  return remH > 0 ? `${d}日${remH}時間後` : `${d}日後`;
}

function TurnBubbles({ turn }: { turn: ChatTurn }) {
  const isAvatar = turn.role === "avatar";
  const hasAdviceInfo = isAvatar && turn.sourceAdvice !== undefined;
  const hasDiscussion = isAvatar && (turn.discussionLog?.length ?? 0) > 0;
  const expandable = hasAdviceInfo || hasDiscussion;
  const [expanded, setExpanded] = useState(false);

  // 旧スキーマ（texts 不在）の履歴に対する防御。空配列扱いにすれば描画しないだけで済む。
  const texts = turn.texts ?? [];

  // 表示済みバブル数。setTimeout で1個ずつ増える（連投風の演出）。
  // 履歴復元時（既存ターン）は即座に全バブル表示する。
  const totalBubbles = texts.length;
  const [shownCount, setShownCount] = useState(1);

  useEffect(() => {
    if (shownCount >= totalBubbles) return;
    const timer = setTimeout(() => {
      setShownCount((c) => Math.min(c + 1, totalBubbles));
    }, BUBBLE_STAGGER_MS);
    return () => clearTimeout(timer);
  }, [shownCount, totalBubbles]);

  const adviceText = turn.sourceAdvice ?? "";
  const hasNonEmptyAdvice = adviceText.trim().length > 0;

  // 「返信までにかかった時間」のラベル。先頭バブルの直前に1回だけ薄く表示する。
  const delayLabel = formatDelay(turn.replyDelaySeconds);

  // 同一ターンの複数バブルは縦に並べる。アバター/相手の左右配置と max-width はバブルごとに維持。
  return (
    <div className="space-y-1.5">
      {delayLabel && (
        <div
          className={`flex ${
            isAvatar ? "justify-end" : "justify-start"
          } px-1`}
        >
          <span className="text-[10px] text-zinc-400 leading-tight">
            {delayLabel}
          </span>
        </div>
      )}
      {texts.slice(0, shownCount).map((text, i) => {
        const isLast = i === texts.length - 1;
        return (
          <SingleBubble
            key={i}
            text={text}
            isAvatar={isAvatar}
            // バブル展開（議論ログ・アドバイス確認）は最後のバブルにのみ機能を付ける
            showDateBadge={isAvatar && turn.isDateInvitation && i === 0}
            expandable={expandable && isLast}
            expanded={expanded && isLast}
            onToggle={() => setExpanded((v) => !v)}
            hasDiscussion={hasDiscussion}
            partnerStatus={!isAvatar && isLast ? turn.partnerStatus : undefined}
          />
        );
      })}

      {/* 展開した補足情報（最後のバブルの後に配置） */}
      {expandable && expanded && shownCount === totalBubbles && (
        <div className={`flex ${isAvatar ? "justify-end" : "justify-start"}`}>
          <div
            className={`max-w-[85%] text-[11px] bg-amber-50 border border-amber-200 text-zinc-800 rounded-lg px-2.5 py-1.5 leading-snug space-y-1.5 ${
              isAvatar ? "items-end" : "items-start"
            }`}
          >
            {hasAdviceInfo && (
              <div>
                {hasNonEmptyAdvice ? (
                  <>
                    <span className="text-amber-700 font-semibold">
                      あなたのアドバイス：
                    </span>
                    <br />
                    <span>「{adviceText}」</span>
                  </>
                ) : (
                  <span className="text-zinc-600">
                    このメッセージは <span className="font-semibold">アドバイスなし</span> で生成されました
                  </span>
                )}
              </div>
            )}
            {hasDiscussion && (
              <div className="border-t border-amber-200 pt-1.5">
                <span className="text-amber-700 font-semibold">議論の経緯：</span>
                <ul className="mt-1 space-y-0.5">
                  {turn.discussionLog!.map((d, i) => (
                    <li key={i} className="leading-snug">
                      {d.role === "avatar_question" ? (
                        <>
                          <span className="text-amber-700">タカシ→</span>
                          <span>「{d.text}」</span>
                        </>
                      ) : (
                        <>
                          <span className="text-emerald-700">あなた→</span>
                          <span>「{d.text}」</span>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SingleBubble({
  text,
  isAvatar,
  showDateBadge,
  expandable,
  expanded,
  onToggle,
  hasDiscussion,
  partnerStatus,
}: {
  text: string;
  isAvatar: boolean;
  showDateBadge: boolean;
  expandable: boolean;
  expanded: boolean;
  onToggle: () => void;
  hasDiscussion: boolean;
  partnerStatus?: PartnerStatus;
}) {
  const bubbleClass = [
    "rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words shadow-sm text-left",
    isAvatar
      ? "bg-emerald-500 text-white rounded-br-sm"
      : "bg-white text-zinc-900 border border-zinc-200 rounded-bl-sm",
    expandable ? "cursor-pointer hover:brightness-110" : "cursor-default",
    "animate-[bubblePop_240ms_ease-out]",
  ].join(" ");

  return (
    <div className={`flex ${isAvatar ? "justify-end" : "justify-start"}`}>
      <div
        className={`flex flex-col gap-1 max-w-[85%] ${
          isAvatar ? "items-end" : "items-start"
        }`}
      >
        {showDateBadge && (
          <div className="text-[10px] text-rose-600 font-semibold flex items-center gap-1">
            <span>❤️</span>
            <span>デートのお誘い</span>
          </div>
        )}

        <button
          type="button"
          onClick={expandable ? onToggle : undefined}
          disabled={!expandable}
          className={bubbleClass}
        >
          {text}
          {expandable && (
            <span className="ml-1.5 text-[10px] opacity-80 align-middle">
              {hasDiscussion ? "💭" : "💬"}
            </span>
          )}
        </button>

        {partnerStatus && partnerStatus !== "ongoing" && (
          <PartnerStatusTag status={partnerStatus} />
        )}
      </div>
    </div>
  );
}

function PartnerStatusTag({ status }: { status: PartnerStatus }) {
  const map: Record<Exclude<PartnerStatus, "ongoing">, { label: string; className: string }> = {
    accepted_date: {
      label: "✅ デート承諾",
      className: "bg-emerald-50 border-emerald-200 text-emerald-700",
    },
    rejected_date: {
      label: "❌ デート断り",
      className: "bg-rose-50 border-rose-200 text-rose-700",
    },
    ended_chat: {
      label: "🚫 会話打ち切り",
      className: "bg-rose-50 border-rose-200 text-rose-700",
    },
  };
  const m = map[status as Exclude<PartnerStatus, "ongoing">];
  if (!m) return null;
  return (
    <span
      className={[
        "text-[10px] px-2 py-0.5 rounded-full border font-medium",
        m.className,
      ].join(" ")}
    >
      {m.label}
    </span>
  );
}
