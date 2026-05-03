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
  const discussion = useGameStore((s) => s.discussion);
  const status = useGameStore((s) => s.status);
  const profiles = useGameStore((s) => s.profiles);
  const accept = useGameStore((s) => s.acceptDiscussion);
  const decline = useGameStore((s) => s.declineDiscussion);
  const submit = useGameStore((s) => s.submitDiscussionReply);
  const forceFinish = useGameStore((s) => s.forceFinishDiscussion);

  const [draft, setDraft] = useState("");

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [discussion.log.length, discussion.pendingQuestion, status]);

  if (!discussion.active) return null;

  const avatarName = profiles?.avatar.displayName ?? "アバター";
  const isBusy = status === "avatar_thinking" || status === "partner_thinking";
  const showAccept = !discussion.userAccepted && discussion.pendingQuestion !== null;
  const showInput = discussion.userAccepted;
  const canSend = draft.trim().length > 0 && !isBusy;

  async function handleSend() {
    if (!canSend) return;
    const text = draft.trim();
    setDraft("");
    await submit(text);
  }

  return (
    <div className="absolute inset-0 z-30 flex flex-col bg-amber-50">
      {/* ヘッダー：タカシと相談中 + 強制送信ボタン */}
      <div className="px-3 py-2.5 border-b border-amber-300 bg-amber-100 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-400 to-indigo-500 flex items-center justify-center">
            <span className="text-base">💭</span>
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight text-zinc-900">
              {avatarName}と相談
            </div>
            <div className="text-[10px] text-amber-800 leading-tight mt-0.5">
              内的な議論（相手には見えません）
            </div>
          </div>
        </div>
        {discussion.userAccepted && (
          <button
            onClick={forceFinish}
            disabled={isBusy}
            className="text-[11px] px-2.5 py-1 rounded-full border border-amber-500 bg-white text-amber-800 hover:bg-amber-50 disabled:opacity-50"
            title="議論を打ち切ってメッセージを送らせる"
          >
            打ち切って送信
          </button>
        )}
      </div>

      {/* メッセージリスト */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-4 space-y-2">
        {/* 議論ログのバブル表示 */}
        {discussion.log.map((t, i) => (
          <DiscussionBubble key={i} turn={t} />
        ))}

        {/* 未承諾の保留質問（最初の質問。承諾したら log に積まれる） */}
        {discussion.pendingQuestion && !discussion.userAccepted && (
          <PendingQuestionBubble
            question={discussion.pendingQuestion.question}
            reason={discussion.pendingQuestion.reason}
          />
        )}

        {/* 思考中表示 */}
        {status === "avatar_thinking" && (
          <TypingIndicator side="partner" label={`${avatarName}が考えています…`} />
        )}
      </div>

      {/* フッター：承諾UI または 入力欄 */}
      {showAccept && (
        <div className="border-t border-amber-300 bg-white p-3">
          <div className="text-[11px] text-zinc-600 mb-2 leading-snug">
            返信を作るのに情報が足りないようです。<br />
            議論しますか？それとも今のアドバイスでなんとか書かせますか？
          </div>
          <div className="flex gap-2">
            <button
              onClick={decline}
              disabled={isBusy}
              className="flex-1 py-2.5 text-sm rounded-xl border border-zinc-300 text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              任せる（強制送信）
            </button>
            <button
              onClick={accept}
              disabled={isBusy}
              className="flex-1 py-2.5 text-sm font-semibold rounded-xl bg-amber-500 text-white hover:bg-amber-600 disabled:opacity-50"
            >
              議論する
            </button>
          </div>
        </div>
      )}

      {showInput && (
        <div className="border-t border-amber-300 bg-white p-3">
          <div className="flex gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing &&
                  e.keyCode !== 229
                ) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              rows={2}
              placeholder={`${avatarName}への返信を入力`}
              className="flex-1 resize-none rounded-xl bg-zinc-50 border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-amber-500 focus:bg-white"
            />
            <button
              onClick={handleSend}
              disabled={!canSend}
              className={[
                "px-4 py-2 rounded-xl text-sm font-semibold shadow-sm",
                canSend
                  ? "bg-amber-500 text-white hover:bg-amber-600"
                  : "bg-zinc-200 text-zinc-400",
              ].join(" ")}
            >
              {isBusy ? "…" : "返信"}
            </button>
          </div>
          <div className="text-[10px] text-zinc-500 mt-1">
            Enter で送信 / Shift + Enter で改行
          </div>
        </div>
      )}
    </div>
  );
}

// 通常の議論バブル：タカシ=左白、ユーザー=右緑
function DiscussionBubble({ turn }: { turn: DiscussionTurn }) {
  if (turn.role === "avatar_question") {
    return (
      <div className="flex justify-start">
        <div className="flex flex-col gap-1 max-w-[85%] items-start">
          <div className="rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words shadow-sm bg-white text-zinc-900 border border-zinc-200 rounded-bl-sm">
            {turn.text}
          </div>
          {turn.reason && (
            <div className="text-[10px] text-zinc-500 leading-snug ml-1">
              └ {turn.reason}
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%]">
        <div className="rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words shadow-sm bg-emerald-500 text-white rounded-br-sm">
          {turn.text}
        </div>
      </div>
    </div>
  );
}

// 承諾前の保留質問バブル（log にはまだ積まれていない）
function PendingQuestionBubble({
  question,
  reason,
}: {
  question: string;
  reason: string;
}) {
  return (
    <div className="flex justify-start">
      <div className="flex flex-col gap-1 max-w-[85%] items-start">
        <div className="rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words shadow-sm bg-white text-zinc-900 border border-amber-300 rounded-bl-sm">
          {question}
        </div>
        {reason && (
          <div className="text-[10px] text-zinc-500 leading-snug ml-1">
            └ {reason}
          </div>
        )}
      </div>
    </div>
  );
}
