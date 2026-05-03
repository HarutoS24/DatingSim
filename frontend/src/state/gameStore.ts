import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type {
  ChatTurn,
  DiscussionTurn,
  GamePhase,
  ProfilesResponse,
  Role,
  TokenUsage,
} from "../types/conversation";
import {
  getProfiles,
  postAvatarCheck,
  postAvatarTurn,
  postPartnerTurn,
} from "../api/client";

export type Status =
  | "idle"
  | "avatar_thinking"
  | "partner_thinking"
  | "error";

// 議論モードの状態。タカシが追加情報を求めている時のみ active。
type DiscussionState = {
  active: boolean;
  pendingQuestion: { question: string; reason: string } | null;
  userAccepted: boolean;
  log: DiscussionTurn[];
  rootAdvice: string;
};

const emptyDiscussion: DiscussionState = {
  active: false,
  pendingQuestion: null,
  userAccepted: false,
  log: [],
  rootAdvice: "",
};

// 学習トースト：タカシが何かを学んだ瞬間にUIに出す通知。
// id を変えるたびに UI の useEffect で setTimeout を再起動させる。
type LearningToast = {
  id: number;
  text: string;
} | null;

// 当該ブラウザセッションで累積したトークン消費。
// localStorage には永続化しない（partialize で除外）。リロードや「ニューゲーム」でリセットする想定。
export type TokenStats = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  // 加算した LLM コール回数。1ラウンドあたりの平均消費を出す等の用途。
  callCount: number;
};

const emptyTokenStats: TokenStats = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheCreationTokens: 0,
  callCount: 0,
};

type GameState = {
  personaId: string;
  history: ChatTurn[];
  status: Status;
  errorMessage: string | null;
  profiles: ProfilesResponse | null;
  viewingProfile: Role | null;
  gamePhase: GamePhase;
  discussion: DiscussionState;
  learnedMemos: string[];
  recentLearningToast: LearningToast;
  tokenStats: TokenStats;

  loadProfiles: () => Promise<void>;
  openProfile: (which: Role) => void;
  closeProfile: () => void;
  sendAdvice: (advice: string) => Promise<void>;
  reset: () => void;

  // 議論モード操作
  acceptDiscussion: () => void;
  declineDiscussion: () => Promise<void>;
  submitDiscussionReply: (text: string) => Promise<void>;
  forceFinishDiscussion: () => Promise<void>;

  // 学習トースト操作
  dismissLearningToast: () => void;

  // トークン使用量
  addUsage: (u: TokenUsage | undefined) => void;
  resetTokenStats: () => void;
};

export const useGameStore = create<GameState>()(
  persist(
    (set, get) => ({
      personaId: "persona_001",
      history: [],
      status: "idle",
      errorMessage: null,
      profiles: null,
      viewingProfile: null,
      gamePhase: "playing",
      discussion: emptyDiscussion,
      learnedMemos: [],
      recentLearningToast: null,
      tokenStats: emptyTokenStats,

      async loadProfiles() {
        if (get().profiles) return;
        try {
          const p = await getProfiles(get().personaId);
          set({ profiles: p });
        } catch (err) {
          set({ errorMessage: err instanceof Error ? err.message : String(err) });
        }
      },
      openProfile(which) {
        set({ viewingProfile: which });
      },
      closeProfile() {
        set({ viewingProfile: null });
      },

      async sendAdvice(advice: string) {
        const s = get();
        if (s.status === "avatar_thinking" || s.status === "partner_thinking") return;
        if (s.gamePhase === "cleared" || s.gamePhase === "failed") return;
        if (s.discussion.active) return;

        await runAvatarTurn(set, get, {
          advice,
          discussionLog: [],
          forceFinish: false,
          rootAdvice: advice,
        });
      },

      acceptDiscussion() {
        const d = get().discussion;
        if (!d.active || !d.pendingQuestion) return;
        set({
          discussion: {
            ...d,
            userAccepted: true,
            log: [
              ...d.log,
              { role: "avatar_question", text: d.pendingQuestion.question, reason: d.pendingQuestion.reason },
            ],
            pendingQuestion: null,
          },
        });
      },

      async declineDiscussion() {
        const d = get().discussion;
        if (!d.active) return;
        await runAvatarTurn(set, get, {
          advice: d.rootAdvice,
          discussionLog: [],
          forceFinish: true,
          rootAdvice: d.rootAdvice,
        });
      },

      async submitDiscussionReply(text: string) {
        const d = get().discussion;
        if (!d.active || !d.userAccepted) return;
        const newLog: DiscussionTurn[] = [...d.log, { role: "user_reply", text }];
        set({ discussion: { ...d, log: newLog } });

        await runAvatarTurn(set, get, {
          advice: d.rootAdvice,
          discussionLog: newLog,
          forceFinish: false,
          rootAdvice: d.rootAdvice,
        });
      },

      async forceFinishDiscussion() {
        const d = get().discussion;
        if (!d.active) return;
        await runAvatarTurn(set, get, {
          advice: d.rootAdvice,
          discussionLog: d.log,
          forceFinish: true,
          rootAdvice: d.rootAdvice,
        });
      },

      dismissLearningToast() {
        set({ recentLearningToast: null });
      },

      addUsage(u) {
        if (!u) return;
        const cur = get().tokenStats;
        set({
          tokenStats: {
            inputTokens: cur.inputTokens + (u.inputTokens ?? 0),
            outputTokens: cur.outputTokens + (u.outputTokens ?? 0),
            cacheReadTokens: cur.cacheReadTokens + (u.cacheReadTokens ?? 0),
            cacheCreationTokens:
              cur.cacheCreationTokens + (u.cacheCreationTokens ?? 0),
            callCount: cur.callCount + 1,
          },
        });
      },

      resetTokenStats() {
        set({ tokenStats: emptyTokenStats });
      },

      reset() {
        // 直近 partner ターンの gameOverReason が "partner_lost_interest"（=時間切れで相手がアプリに飽きた）
        // の場合に限り、タカシが獲得した学習メモだけは引き継ぐ。
        // 会話ログ・ゲーム状態はリセットして新しい相手と一からやり直し。
        // それ以外の終了（クリア／違和感アウト等）では学習も含めて全リセット。
        const s = get();
        const lastPartner = [...s.history]
          .reverse()
          .find((t) => t.role === "partner");
        const carryOver =
          lastPartner?.gameOverReason === "partner_lost_interest"
            ? s.learnedMemos
            : [];

        set({
          history: [],
          status: "idle",
          errorMessage: null,
          gamePhase: "playing",
          discussion: emptyDiscussion,
          learnedMemos: carryOver,
          recentLearningToast:
            carryOver.length > 0
              ? {
                  id: ++toastIdSeq,
                  text: `前回の学び ${carryOver.length}件を引き継ぎました`,
                }
              : null,
          // ニューゲームでトークン累積もゼロから始める。
          tokenStats: emptyTokenStats,
        });
      },
    }),
    {
      name: "matching-game-store-v4",
      version: 4,
      storage: createJSONStorage(() => localStorage),
      // 永続化対象を明示的に絞る。実行時の一時状態（status, profiles, トースト等）は保存しない。
      partialize: (state) => ({
        personaId: state.personaId,
        history: state.history,
        gamePhase: state.gamePhase,
        discussion: state.discussion,
        learnedMemos: state.learnedMemos,
      }),
      // 永続化された履歴が現スキーマ（texts: string[]）に合致しない場合は破棄する。
      // バージョン不一致 / 旧フォーマット混入 / HMR で残った旧オブジェクトのいずれにも対応。
      migrate: (persisted, version) => {
        const p = persisted as Partial<GameState> | undefined;
        if (!p) return p as never;
        const looksValid = Array.isArray(p.history)
          ? p.history.every(
              (t) => t && Array.isArray((t as ChatTurn).texts),
            )
          : true;
        if (version !== 4 || !looksValid) {
          return {
            ...p,
            history: [],
            gamePhase: "playing" as GamePhase,
            discussion: emptyDiscussion,
            learnedMemos: [],
          } as never;
        }
        return p as never;
      },
    },
  ),
);

// --- 内部ヘルパ ---

type RunAvatarParams = {
  advice: string;
  discussionLog: DiscussionTurn[];
  forceFinish: boolean;
  rootAdvice: string;
};

let toastIdSeq = 0;

async function runAvatarTurn(
  set: (
    partial:
      | Partial<GameState>
      | ((s: GameState) => Partial<GameState>),
  ) => void,
  get: () => GameState,
  params: RunAvatarParams,
) {
  const s = get();
  set({ status: "avatar_thinking", errorMessage: null });

  let result: Awaited<ReturnType<typeof postAvatarTurn>>;
  try {
    result = await postAvatarTurn({
      personaId: s.personaId,
      history: s.history,
      advice: params.advice,
      discussionLog: params.discussionLog,
      forceFinish: params.forceFinish,
      learnedMemos: s.learnedMemos,
    });
    get().addUsage(result.usage);
  } catch (err) {
    set({
      status: "error",
      errorMessage: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  if (result.kind === "request_info") {
    const cur = get().discussion;
    // 議論モードに既に入っていてユーザーが承諾済みなら、追加質問は log に直接積む（会話画面風UIで自然にバブル追加）。
    // 議論モードの初回突入時のみ pendingQuestion + userAccepted=false でモーダル相当の選択UIを出す。
    const newDiscussion: DiscussionState =
      cur.active && cur.userAccepted
        ? {
            ...cur,
            pendingQuestion: null,
            log: [
              ...cur.log,
              {
                role: "avatar_question",
                text: result.question,
                reason: result.reason,
              },
            ],
          }
        : {
            active: true,
            pendingQuestion: { question: result.question, reason: result.reason },
            userAccepted: false,
            log: [],
            rootAdvice: params.rootAdvice,
          };
    set({
      status: "idle",
      discussion: newDiscussion,
    });
    return;
  }

  // kind === "message"
  const finalLog: DiscussionTurn[] = params.discussionLog;
  const isDateInv = result.isDateInvitation;
  const learnedNote = (result.learnedNote ?? "").trim();

  const historyAfterAvatar: ChatTurn[] = [
    ...s.history,
    {
      role: "avatar",
      texts: result.messages,
      sourceAdvice: params.rootAdvice,
      discussionLog: finalLog.length > 0 ? finalLog : undefined,
      isDateInvitation: isDateInv,
      replyDelaySeconds: result.replyDelaySeconds,
    },
  ];
  const phaseAfterAvatar: GamePhase = isDateInv ? "challenge" : s.gamePhase;

  // 学習発生時：メモを蓄積し、トーストを発火
  const updatedMemos = learnedNote
    ? [...s.learnedMemos, learnedNote]
    : s.learnedMemos;
  const toast: LearningToast = learnedNote
    ? { id: ++toastIdSeq, text: learnedNote }
    : get().recentLearningToast;

  set({
    history: historyAfterAvatar,
    status: "partner_thinking",
    gamePhase: phaseAfterAvatar,
    discussion: emptyDiscussion,
    learnedMemos: updatedMemos,
    recentLearningToast: toast,
  });

  try {
    const p = await postPartnerTurn({
      personaId: s.personaId,
      history: historyAfterAvatar,
    });
    get().addUsage(p.usage);
    let resolvedPhase: GamePhase = isDateInv ? "challenge" : get().gamePhase;
    if (p.status === "accepted_date") {
      resolvedPhase = "cleared";
    } else if (p.status === "rejected_date" || p.status === "ended_chat") {
      resolvedPhase = "failed";
    }
    const historyAfterPartner: ChatTurn[] = [
      ...get().history,
      {
        role: "partner",
        texts: p.partnerMessages,
        partnerStatus: p.status,
        replyDelaySeconds: p.replyDelaySeconds,
        gameOverReason: p.gameOverReason,
      },
    ];
    set({
      history: historyAfterPartner,
      status: "idle",
      gamePhase: resolvedPhase,
    });

    // 相手返信が来た直後の判定モード（B案・案を採用）。
    // ゲームが続行中（ongoing）の時のみ走らせる。タカシが「議論したい」と判定したら
    // 議論モードを起動する。困ってないなら何もせずプレイヤー入力待ちに戻る。
    if (resolvedPhase === "playing" || resolvedPhase === "challenge") {
      try {
        const check = await postAvatarCheck({
          personaId: s.personaId,
          history: historyAfterPartner,
          learnedMemos: get().learnedMemos,
        });
        get().addUsage(check.usage);
        if (check.kind === "request_info") {
          set({
            discussion: {
              active: true,
              pendingQuestion: {
                question: check.question,
                reason: check.reason,
              },
              userAccepted: false,
              log: [],
              // rootAdvice は空文字（プレイヤーがまだ何もアドバイスしていない段階）
              rootAdvice: "",
            },
          });
        }
        // no_discussion ならそのまま idle のまま（追加の状態変更不要）
      } catch (err) {
        // チェック失敗はゲーム進行を妨げないようにサイレントにスキップ
        console.warn("avatar check failed (skipped):", err);
      }
    }
  } catch (err) {
    set({
      status: "error",
      errorMessage: err instanceof Error ? err.message : String(err),
    });
  }
}
