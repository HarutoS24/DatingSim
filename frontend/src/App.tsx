import { useEffect } from "react";
import { PhoneShell } from "./components/PhoneShell";
import { ChatScreen } from "./components/ChatScreen";
import { AdviceInput } from "./components/AdviceInput";
import { DiscussionOverlay } from "./components/DiscussionOverlay";
import { LearningToast } from "./components/LearningToast";
import { ProfileSheet } from "./components/ProfileSheet";
import { EndingOverlay } from "./components/EndingOverlay";
import { useGameStore } from "./state/gameStore";

function App() {
  const reset = useGameStore((s) => s.reset);
  const historyLen = useGameStore((s) => s.history.length);
  const memoCount = useGameStore((s) => s.learnedMemos.length);
  const loadProfiles = useGameStore((s) => s.loadProfiles);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  const showResetButton = historyLen > 0 || memoCount > 0;

  return (
    <PhoneShell>
      <div className="relative flex flex-col h-full">
        <div className="flex-1 min-h-0">
          <ChatScreen />
        </div>
        <AdviceInput />
        {showResetButton && (
          <button
            onClick={reset}
            className="text-[10px] text-zinc-500 hover:text-zinc-800 py-1 bg-white border-t border-zinc-200"
          >
            会話と学習をリセット
          </button>
        )}
        <ProfileSheet />
        <DiscussionOverlay />
        <LearningToast />
        <EndingOverlay />
      </div>
    </PhoneShell>
  );
}

export default App;
