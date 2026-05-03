import type { Role } from "../types/conversation";

type Props = {
  side: Role;
  label?: string;
};

// チャット履歴の流れに馴染む「吹き出し型」のタイピングインジケータ。
// アバターターン: 右寄せ・緑系 / 相手ターン: 左寄せ・白系
export function TypingIndicator({ side, label }: Props) {
  const isAvatar = side === "avatar";
  return (
    <div className={`flex flex-col ${isAvatar ? "items-end" : "items-start"}`}>
      {label && (
        <div className="text-[10px] text-zinc-500 mb-1 px-1">{label}</div>
      )}
      <div
        className={[
          "rounded-2xl px-4 py-2.5 shadow-sm",
          isAvatar
            ? "bg-emerald-400/80 rounded-br-sm"
            : "bg-white border border-zinc-200 rounded-bl-sm",
        ].join(" ")}
      >
        <span className="inline-flex gap-1 items-end">
          <Dot delay="-0.24s" isAvatar={isAvatar} />
          <Dot delay="-0.12s" isAvatar={isAvatar} />
          <Dot delay="0s" isAvatar={isAvatar} />
        </span>
      </div>
    </div>
  );
}

function Dot({ delay, isAvatar }: { delay: string; isAvatar: boolean }) {
  return (
    <span
      className={[
        "w-1.5 h-1.5 rounded-full animate-bounce",
        isAvatar ? "bg-white" : "bg-zinc-400",
      ].join(" ")}
      style={{ animationDelay: delay }}
    />
  );
}
