import { useState } from "react";
import { useGameStore } from "../state/gameStore";

export function AdviceInput() {
  const [draft, setDraft] = useState("");
  const status = useGameStore((s) => s.status);
  const sendAdvice = useGameStore((s) => s.sendAdvice);

  const phase = useGameStore((s) => s.gamePhase);
  const discussionActive = useGameStore((s) => s.discussion.active);
  const isTerminal = phase === "cleared" || phase === "failed";
  const isSending =
    status === "avatar_thinking" || status === "partner_thinking";
  const canSend =
    draft.trim().length > 0 && !isSending && !isTerminal && !discussionActive;
  const canPass = !isSending && !isTerminal && !discussionActive;

  // 議論モード中は AdviceInput は非表示。代わりに DiscussionPanel が表示される。
  if (discussionActive) return null;

  async function handleSend() {
    if (!canSend) return;
    const text = draft.trim();
    setDraft("");
    await sendAdvice(text);
  }

  // 「そのままでいい」: アドバイス無しでアバターに任せる。
  // バックエンドは advice="" を受け取ると、アバターの素の人格 + 相手の直近メッセージだけで
  // 発言を生成する。下書き中のテキストは捨てる（明示的に "アドバイスしない" 選択なので）。
  async function handlePass() {
    if (!canPass) return;
    setDraft("");
    await sendAdvice("");
  }

  return (
    <div className="border-t border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] uppercase tracking-widest text-zinc-500">
          アバターへのアドバイス（相手には見えない）
        </div>
        <button
          onClick={handlePass}
          disabled={!canPass}
          className={[
            "text-[11px] px-2.5 py-1 rounded-full border transition-colors",
            canPass
              ? "border-zinc-300 text-zinc-700 hover:bg-zinc-100"
              : "border-zinc-200 text-zinc-400",
          ].join(" ")}
          title="アドバイスせずアバターに任せる"
        >
          アドバイスをしない
        </button>
      </div>
      <div className="flex gap-2">
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter のみで送信。Shift+Enter は改行（textarea 既定動作に任せる）。
            // IME 変換中の Enter は送信しない（isComposing / keyCode 229）。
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
          placeholder="例：軽くタメ口で。絵文字を少し混ぜて。"
          className="flex-1 resize-none rounded-xl bg-zinc-50 border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:bg-white"
        />
        <button
          onClick={handleSend}
          disabled={!canSend}
          className={[
            "px-4 py-2 rounded-xl text-sm font-semibold shadow-sm",
            canSend
              ? "bg-emerald-500 text-white hover:bg-emerald-600"
              : "bg-zinc-200 text-zinc-400",
          ].join(" ")}
        >
          {isSending ? "…" : "送信"}
        </button>
      </div>
      <div className="text-[10px] text-zinc-500 mt-1">
        Enter で送信 / Shift + Enter で改行
      </div>
    </div>
  );
}
