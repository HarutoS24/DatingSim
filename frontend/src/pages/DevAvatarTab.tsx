import { useState } from "react";
import { postDevChat } from "../api/client";
import type { DevChatTurn } from "../types/conversation";

export function DevAvatarTab() {
  const [history, setHistory] = useState<DevChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    const newHistory: DevChatTurn[] = [
      ...history,
      { role: "you", text: message },
    ];
    setHistory(newHistory);
    setDraft("");
    try {
      const res = await postDevChat({
        who: "avatar",
        personaId: "persona_001",
        history,
        message,
      });
      setHistory([...newHistory, { role: "them", text: res.reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b border-zinc-200 bg-white">
        <div className="text-sm font-semibold text-zinc-900">
          アバター（タカシ）と直接対話
        </div>
        <div className="text-[11px] text-zinc-500 mt-0.5">
          あなたが「相手」となり、アバターの素の人格をチェックする。アドバイス機構は介在しない。
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-[#f6f7f9]">
        {history.length === 0 && (
          <div className="text-xs text-zinc-500 py-6 text-center">
            メッセージを送るとアバターが応答します。
          </div>
        )}
        {history.map((t, i) => (
          <div
            key={i}
            className={`flex ${
              t.role === "you" ? "justify-end" : "justify-start"
            }`}
          >
            <div
              className={[
                "max-w-[78%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words shadow-sm",
                t.role === "you"
                  ? "bg-sky-500 text-white rounded-br-sm"
                  : "bg-white text-zinc-900 border border-zinc-200 rounded-bl-sm",
              ].join(" ")}
            >
              {t.text}
            </div>
          </div>
        ))}
        {sending && (
          <div className="text-[11px] text-zinc-500 px-1">アバターが応答中…</div>
        )}
        {error && <div className="text-rose-600 text-xs px-1">エラー: {error}</div>}
      </div>

      <DevInput
        draft={draft}
        setDraft={setDraft}
        sending={sending}
        onSend={send}
        onReset={() => {
          setHistory([]);
          setError(null);
        }}
      />
    </div>
  );
}

function DevInput({
  draft,
  setDraft,
  sending,
  onSend,
  onReset,
}: {
  draft: string;
  setDraft: (s: string) => void;
  sending: boolean;
  onSend: () => void;
  onReset: () => void;
}) {
  return (
    <div className="border-t border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="text-[10px] uppercase tracking-widest text-zinc-500">
          あなたが入力 → LLM へ
        </div>
        <button
          onClick={onReset}
          className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
        >
          会話リセット
        </button>
      </div>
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
              onSend();
            }
          }}
          rows={2}
          placeholder="アバターに何か話しかけてください"
          className="flex-1 resize-none rounded-xl bg-zinc-50 border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-emerald-500 focus:bg-white"
        />
        <button
          onClick={onSend}
          disabled={!draft.trim() || sending}
          className={[
            "px-4 py-2 rounded-xl text-sm font-semibold shadow-sm",
            draft.trim() && !sending
              ? "bg-emerald-500 text-white hover:bg-emerald-600"
              : "bg-zinc-200 text-zinc-400",
          ].join(" ")}
        >
          {sending ? "…" : "送信"}
        </button>
      </div>
      <div className="text-[10px] text-zinc-500 mt-1">
        Enter で送信 / Shift + Enter で改行
      </div>
    </div>
  );
}
