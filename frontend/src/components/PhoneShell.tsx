import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { TokenUsageBadge } from "./TokenUsageBadge";

type Props = {
  children: ReactNode;
};

export function PhoneShell({ children }: Props) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4">
      <div className="relative w-full max-w-[390px] h-[780px] bg-white rounded-[40px] border border-zinc-300 shadow-2xl overflow-hidden flex flex-col">
        <div className="h-7 bg-zinc-100 border-b border-zinc-200 flex items-center justify-center text-[10px] tracking-widest text-zinc-500 relative">
          MATCHING GAME
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            <TokenUsageBadge />
            {import.meta.env.DEV && (
              <Link
                to="/dev"
                className="text-[9px] px-1.5 py-0.5 rounded bg-white border border-zinc-300 text-zinc-700 hover:bg-zinc-50"
              >
                Dev →
              </Link>
            )}
          </div>
        </div>
        <div className="flex-1 min-h-0">{children}</div>
      </div>
    </div>
  );
}
