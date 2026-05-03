import { useEffect, useState } from "react";
import { useGameStore } from "../state/gameStore";

// タカシが新しい知識を learned_note に書いた瞬間に表示されるトースト。
// store の recentLearningToast.id が変わったら再起動。約4秒後に自動消滅。
export function LearningToast() {
  const toast = useGameStore((s) => s.recentLearningToast);
  const dismiss = useGameStore((s) => s.dismissLearningToast);
  const profiles = useGameStore((s) => s.profiles);

  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!toast) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const t = setTimeout(() => {
      setVisible(false);
      // フェードアウト演出のために少し遅らせて store からも消す
      setTimeout(dismiss, 300);
    }, 4000);
    return () => clearTimeout(t);
  }, [toast?.id, dismiss]);

  if (!toast) return null;

  const avatarName = profiles?.avatar.displayName ?? "アバター";

  return (
    <div
      className={[
        "absolute left-1/2 top-14 -translate-x-1/2 z-40 pointer-events-none",
        "transition-all duration-300",
        visible ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-2",
      ].join(" ")}
    >
      <div className="pointer-events-auto bg-gradient-to-r from-amber-400 to-yellow-400 text-amber-900 rounded-full shadow-lg px-4 py-2 max-w-[260px] text-[11px] leading-snug border border-amber-300">
        <div className="flex items-start gap-1.5">
          <span className="text-base leading-none mt-px">💡</span>
          <div>
            <div className="font-semibold text-[10px] uppercase tracking-wider text-amber-800">
              {avatarName}が学びました
            </div>
            <div className="mt-0.5">{toast.text}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
