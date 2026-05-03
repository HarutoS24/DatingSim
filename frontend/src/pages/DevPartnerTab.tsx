import { useEffect, useMemo, useState } from "react";
import { getBasePersonas, postDevChat } from "../api/client";
import type { BasePersona, DevChatTurn } from "../types/conversation";

type Mode = "configure" | "dialog";

export function DevPartnerTab() {
  const [bases, setBases] = useState<BasePersona[]>([]);
  // 生の重み(0..100)を id ごとに保持。dev は自由に弄る。
  const [rawWeights, setRawWeights] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<DevChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("configure");

  useEffect(() => {
    getBasePersonas()
      .then((bs) => {
        setBases(bs);
        // 初期は4基底に均等(25%ずつ)割り振る → 送信時には sum=1 に正規化
        const initial: Record<string, number> = {};
        bs.forEach((b) => (initial[b.id] = 25));
        setRawWeights(initial);
      })
      .catch((err) => setError(String(err)));
  }, []);

  // 正規化後の確率振幅 |c_i|² (sum = 1)
  const normalized = useMemo(() => {
    const total = Object.values(rawWeights).reduce((a, b) => a + b, 0);
    if (total === 0) {
      const eq: Record<string, number> = {};
      bases.forEach((b) => (eq[b.id] = 1 / Math.max(bases.length, 1)));
      return eq;
    }
    const out: Record<string, number> = {};
    Object.entries(rawWeights).forEach(([id, w]) => {
      out[id] = w / total;
    });
    return out;
  }, [rawWeights, bases]);

  // 重み降順でTop表示用配列
  const ranked = useMemo(() => {
    return bases
      .map((b) => ({ base: b, prob: normalized[b.id] ?? 0 }))
      .filter((x) => x.prob >= 0.03)
      .sort((a, b) => b.prob - a.prob);
  }, [bases, normalized]);

  function enterDialog() {
    // 重みを確定し、対話モードに入る。クリーン評価のため履歴はリセット。
    setHistory([]);
    setError(null);
    setMode("dialog");
  }
  function backToConfigure() {
    setHistory([]);
    setError(null);
    setMode("configure");
  }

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
        who: "partner",
        personaId: "persona_001",
        composition: normalized,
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

  if (mode === "configure") {
    return (
      <ConfigureMode
        bases={bases}
        rawWeights={rawWeights}
        normalized={normalized}
        onChangeWeight={(id, v) =>
          setRawWeights((prev) => ({ ...prev, [id]: v }))
        }
        onProceed={enterDialog}
        error={error}
      />
    );
  }

  return (
    <DialogMode
      ranked={ranked}
      history={history}
      draft={draft}
      sending={sending}
      error={error}
      onDraft={setDraft}
      onSend={send}
      onBack={backToConfigure}
      onResetChat={() => {
        setHistory([]);
        setError(null);
      }}
    />
  );
}

// ----------------------------------------------------------------------
// Configure mode: 重ね合わせ係数を作って「対話モードに移行」する
// ----------------------------------------------------------------------
function ConfigureMode({
  bases,
  rawWeights,
  normalized,
  onChangeWeight,
  onProceed,
  error,
}: {
  bases: BasePersona[];
  rawWeights: Record<string, number>;
  normalized: Record<string, number>;
  onChangeWeight: (id: string, value: number) => void;
  onProceed: () => void;
  error: string | null;
}) {
  const totalRaw = Object.values(rawWeights).reduce((a, b) => a + b, 0);
  return (
    <div className="flex flex-col h-full">
      <div className="px-5 py-4 border-b border-zinc-200 bg-white">
        <div className="text-sm font-semibold text-zinc-900">
          相手キャラの「重ね合わせ係数」を設定
        </div>
        <div className="text-[11px] text-zinc-500 mt-0.5">
          基底ペルソナの重み |c_i|² を調整。対話モードに入ると、その時点の重ね合わせで応答する女性キャラとの1対1チャットになります。
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-5 bg-[#f6f7f9]">
        <div className="grid grid-cols-1 gap-4 max-w-2xl mx-auto">
          {bases.map((b) => {
            const norm = normalized[b.id] ?? 0;
            const raw = rawWeights[b.id] ?? 0;
            return (
              <div
                key={b.id}
                className="bg-white border border-zinc-200 rounded-xl p-4 shadow-sm"
              >
                <div className="flex items-baseline justify-between mb-1">
                  <div className="text-sm font-semibold text-zinc-900">
                    {b.displayName}
                  </div>
                  <div className="tabular-nums text-sm font-semibold text-emerald-700">
                    {(norm * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="text-[11px] text-zinc-500 mb-3 leading-snug">
                  {b.trait}
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={raw}
                  onChange={(e) => onChangeWeight(b.id, Number(e.target.value))}
                  className="w-full accent-emerald-500"
                />
                <div className="text-[10px] text-zinc-400 text-right mt-1">
                  raw: {raw}
                </div>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="text-rose-600 text-xs mt-4 text-center">エラー: {error}</div>
        )}
      </div>

      <div className="border-t border-zinc-200 bg-white px-5 py-4 flex items-center justify-between">
        <div className="text-[11px] text-zinc-500">
          合計 raw: {totalRaw} → 正規化して送信（合計100%）
        </div>
        <button
          onClick={onProceed}
          disabled={bases.length === 0}
          className={[
            "px-5 py-2.5 rounded-xl text-sm font-semibold shadow-sm",
            bases.length > 0
              ? "bg-emerald-500 text-white hover:bg-emerald-600"
              : "bg-zinc-200 text-zinc-400",
          ].join(" ")}
        >
          対話モードに移行 →
        </button>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------
// Dialog mode: 対話画面。重ね合わせサマリと「編集に戻る」ボタンを表示。
// ----------------------------------------------------------------------
function DialogMode({
  ranked,
  history,
  draft,
  sending,
  error,
  onDraft,
  onSend,
  onBack,
  onResetChat,
}: {
  ranked: { base: BasePersona; prob: number }[];
  history: DevChatTurn[];
  draft: string;
  sending: boolean;
  error: string | null;
  onDraft: (s: string) => void;
  onSend: () => void;
  onBack: () => void;
  onResetChat: () => void;
}) {
  return (
    <div className="flex flex-col h-full">
      {/* 重ね合わせサマリ */}
      <div className="px-4 py-2.5 border-b border-zinc-200 bg-white flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <span className="text-[10px] uppercase tracking-widest text-zinc-500 shrink-0">
            重ね合わせ
          </span>
          {ranked.length === 0 && (
            <span className="text-[11px] text-zinc-400">設定なし</span>
          )}
          {ranked.map((r) => (
            <span
              key={r.base.id}
              className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 tabular-nums"
            >
              {r.base.displayName} {(r.prob * 100).toFixed(0)}%
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onResetChat}
            className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            会話リセット
          </button>
          <button
            onClick={onBack}
            className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            ← ペルソナ編集に戻る
          </button>
        </div>
      </div>

      {/* チャット */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2 bg-[#f6f7f9]">
        {history.length === 0 && (
          <div className="text-xs text-zinc-500 py-6 text-center">
            メッセージを送ると重ね合わせのキャラが応答します。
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
          <div className="text-[11px] text-zinc-500 px-1">相手が応答中…</div>
        )}
        {error && (
          <div className="text-rose-600 text-xs px-1">エラー: {error}</div>
        )}
      </div>

      <div className="border-t border-zinc-200 bg-white p-3">
        <div className="flex gap-2">
          <textarea
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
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
            placeholder="相手キャラに話しかける（あなた=男性・タカシ役の入力）"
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
    </div>
  );
}
