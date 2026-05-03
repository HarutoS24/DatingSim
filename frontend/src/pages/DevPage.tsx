import { useState } from "react";
import { Link } from "react-router-dom";
import { DevAvatarTab } from "./DevAvatarTab";
import { DevPartnerTab } from "./DevPartnerTab";

type Tab = "avatar" | "partner";

export function DevPage() {
  const [tab, setTab] = useState<Tab>("partner");

  return (
    <div className="min-h-screen w-full bg-[#eef0f3] flex flex-col items-center p-4">
      <div className="w-full max-w-3xl bg-white rounded-2xl border border-zinc-300 shadow-2xl overflow-hidden flex flex-col h-[88vh]">
        {/* ヘッダー */}
        <div className="px-4 py-3 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
          <div>
            <div className="text-sm font-bold tracking-wider text-zinc-800">
              MATCHING GAME — DEVELOPER PANEL
            </div>
            <div className="text-[10px] text-zinc-500">
              ペルソナ単体動作確認用。本番ビルドではこのページは無効。
            </div>
          </div>
          <Link
            to="/"
            className="text-[11px] px-2.5 py-1 rounded-full border border-zinc-300 text-zinc-700 hover:bg-zinc-100"
          >
            ← ゲームへ戻る
          </Link>
        </div>
        {/* タブ */}
        <div className="border-b border-zinc-200 bg-white flex">
          <TabButton
            active={tab === "partner"}
            onClick={() => setTab("partner")}
            label="相手キャラ（重ね合わせ）"
          />
          <TabButton
            active={tab === "avatar"}
            onClick={() => setTab("avatar")}
            label="アバター（タカシ）"
          />
        </div>
        {/* コンテンツ */}
        <div className="flex-1 min-h-0">
          {tab === "avatar" ? <DevAvatarTab /> : <DevPartnerTab />}
        </div>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={[
        "flex-1 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
        active
          ? "border-emerald-500 text-emerald-700"
          : "border-transparent text-zinc-500 hover:text-zinc-800 hover:bg-zinc-50",
      ].join(" ")}
    >
      {label}
    </button>
  );
}
