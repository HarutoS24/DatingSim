import { useEffect } from "react";
import { useGameStore } from "../state/gameStore";
import type { PublicProfile } from "../types/conversation";

const GRADIENTS: Record<string, string> = {
  avatar_default: "from-sky-400 to-indigo-500",
  persona_001: "from-pink-400 to-purple-500",
};

export function ProfileSheet() {
  const viewing = useGameStore((s) => s.viewingProfile);
  const profiles = useGameStore((s) => s.profiles);
  const close = useGameStore((s) => s.closeProfile);
  const loadProfiles = useGameStore((s) => s.loadProfiles);
  const learnedMemos = useGameStore((s) => s.learnedMemos);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  if (!viewing) return null;
  if (!profiles) {
    return (
      <Backdrop onClick={close}>
        <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-white border-t border-zinc-200 p-6 text-zinc-500 text-sm shadow-xl">
          読み込み中…
        </div>
      </Backdrop>
    );
  }

  const profile: PublicProfile =
    viewing === "avatar" ? profiles.avatar : profiles.partner;
  const heading = viewing === "avatar" ? "あなたのプロフィール" : "相手のプロフィール";

  return (
    <Backdrop onClick={close}>
      <div
        className="absolute inset-x-0 bottom-0 max-h-[88%] overflow-y-auto rounded-t-3xl bg-white border-t border-zinc-200 p-5 shadow-xl animate-[slideUp_180ms_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="text-[10px] uppercase tracking-widest text-zinc-500">
            {heading}
          </div>
          <button
            onClick={close}
            className="text-xs text-zinc-500 hover:text-zinc-800 px-2 py-1"
          >
            閉じる
          </button>
        </div>

        <div className="flex items-center gap-4 mb-5">
          <div
            className={`w-20 h-20 rounded-2xl bg-gradient-to-br ${
              GRADIENTS[profile.photoSeed] ?? "from-zinc-300 to-zinc-500"
            }`}
          />
          <div>
            <div className="text-lg font-semibold text-zinc-900">
              {profile.displayName}{" "}
              <span className="text-sm text-zinc-500 font-normal">
                / {profile.age}歳
              </span>
            </div>
            <div className="text-xs text-zinc-600 mt-1">
              {profile.occupation}
            </div>
          </div>
        </div>

        {profile.bio && (
          <Section label="自己紹介">
            <p className="text-sm text-zinc-800 whitespace-pre-wrap leading-relaxed">
              {profile.bio}
            </p>
          </Section>
        )}

        {profile.hobbies?.length > 0 && (
          <Section label="趣味">
            <ul className="flex flex-wrap gap-2">
              {profile.hobbies.map((h) => (
                <li
                  key={h}
                  className="text-xs px-2.5 py-1 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-700"
                >
                  {h}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {viewing === "avatar" && learnedMemos.length > 0 && (
          <Section label="これまでに学んだこと">
            <ul className="space-y-1.5">
              {learnedMemos.map((m, i) => (
                <li
                  key={i}
                  className="text-xs leading-snug bg-amber-50 border border-amber-200 text-zinc-800 rounded-lg px-2.5 py-1.5"
                >
                  <span className="text-amber-700 mr-1">💡</span>
                  {m}
                </li>
              ))}
            </ul>
            <p className="text-[10px] text-zinc-500 mt-2 leading-snug">
              アドバイスや議論を経て、あなたのアバターが身につけた知見の蓄積。次のメッセージ生成時にこれらが反映されます。
            </p>
          </Section>
        )}

        <p className="text-[10px] text-zinc-500 mt-6 leading-relaxed">
          ※ このプロフィールは相手・自分が「アプリ上で見えている情報」です。<br />
          プレイヤーが書くアドバイスや、AIキャラ同士の内部情報はここには表示されません。
        </p>
      </div>
    </Backdrop>
  );
}

function Backdrop({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <div
      className="absolute inset-0 z-30 bg-zinc-900/40 backdrop-blur-sm flex items-end"
      onClick={onClick}
    >
      {children}
    </div>
  );
}

function Section({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-4">
      <div className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2">
        {label}
      </div>
      {children}
    </div>
  );
}
