import type { Role } from "../types/conversation";

type Props = {
  side: Role;
  label?: string;
};

// チャット履歴の流れに馴染む「吹き出し型」のタイピングインジケータ。
// アバターターン: 右寄せ・緑系 / 相手ターン: 左寄せ・白系
export function TypingIndicator({ side, label }: Props) {
}

function Dot({ delay, isAvatar }: { delay: string; isAvatar: boolean }) {
}
