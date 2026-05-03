export type Role = "avatar" | "partner";

// 1コール分のトークン消費（バックエンドの handler.TokenUsage と JSON 形状が一致）。
// バックエンドの各レスポンスに optional で付与され、フロント側で累積カウンタへ加算する。
export type TokenUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
};

export type PartnerStatus =
  | "ongoing"
  | "accepted_date"
  | "rejected_date"
  | "ended_chat";

export type GamePhase = "playing" | "challenge" | "cleared" | "failed";

// 議論モード中のターン（タカシの質問 / コーチの返答）
export type DiscussionTurn =
  | { role: "avatar_question"; text: string; reason?: string }
  | { role: "user_reply"; text: string };

export type ChatTurn = {
  role: Role;
  // 1ターンを構成する複数バブル（バックエンドで文単位に分割された結果）。
  // 1要素ならシンプルな1バブル表示、複数なら時間差でスタガー表示する。
  texts: string[];
  // role==="avatar" の時のみ意味を持つ。
  // 文字列ありなら「ユーザーがそのアドバイスを与えた」、空文字なら「アドバイスをしない」が選ばれた。
  // undefined は履歴復元など由来が不明な場合のみ。
  sourceAdvice?: string;
  // 当該アバター発言を生成する直前に行われた議論履歴（あれば）
  discussionLog?: DiscussionTurn[];
  // role==="avatar" の時に true なら「タカシがデートに誘ったメッセージ」
  isDateInvitation?: boolean;
  // role==="partner" の時の彼女のスタンス
  partnerStatus?: PartnerStatus;
  // 当該発言者が「相手のメッセージを受け取ってから返信するまで」に要した時間（秒）。
  // LLMが興味度・状況に応じて自分で決める。
  replyDelaySeconds?: number;
  // バックエンド側で強制ゲームオーバーになった理由（partner ターンのみで意味を持つ）。
  gameOverReason?: string;
};

export type AvatarTurnRequest = {
  personaId: string;
  history: ChatTurn[];
  advice: string;
  discussionLog?: DiscussionTurn[];
  // true のとき、議論モードを強制終了して必ず send_message_to_partner を呼ばせる
  forceFinish?: boolean;
  // これまでにタカシが学んだメモ（system prompt の可変部に注入される）
  learnedMemos?: string[];
};

// バックエンドからの kind 識別ユニオン
export type AvatarTurnResult =
  | {
      kind: "message";
      messages: string[];
      isDateInvitation: boolean;
      // 今ターンでタカシが学んだメモ。空文字なら学習なし。
      learnedNote?: string;
      // 相手のメッセージを受信してから返信するまでの秒数。
      replyDelaySeconds: number;
      usage?: TokenUsage;
    }
  | {
      kind: "request_info";
      question: string;
      reason: string;
      usage?: TokenUsage;
    };

export type PartnerTurnRequest = {
  personaId: string;
  history: ChatTurn[]; // 末尾に直近のアバター発言を含む
};

// /api/chat/avatar/check の入出力。
// 相手返信直後に「タカシが議論したいか」だけ判定する軽量チェック。
export type AvatarCheckRequest = {
  personaId: string;
  history: ChatTurn[]; // 末尾は partner 発言である前提
  learnedMemos?: string[];
};

export type AvatarCheckResult =
  | { kind: "request_info"; question: string; reason: string; usage?: TokenUsage }
  | { kind: "no_discussion"; usage?: TokenUsage };

export type PartnerTurnResponse = {
  partnerMessages: string[];
  status: PartnerStatus;
  replyDelaySeconds: number;
  // バックエンド側で強制的にゲームオーバーになった理由（あれば）。
  //   - "partner_lost_interest" : 累積会話時間が閾値を超え、相手がアプリ自体に飽きた
  gameOverReason?: string;
  usage?: TokenUsage;
};

export type PublicProfile = {
  side: Role;
  displayName: string;
  age: number;
  occupation: string;
  bio: string;
  hobbies: string[];
  photoSeed: string;
};

export type ProfilesResponse = {
  avatar: PublicProfile;
  partner: PublicProfile;
};

// --- Developer-only types ---

export type BasePersona = {
  id: string;
  displayName: string;
  trait: string;
};

export type DevWho = "avatar" | "partner";

export type DevChatTurn = {
  role: "you" | "them";
  text: string;
};

export type DevChatRequest = {
  who: DevWho;
  personaId: string;
  composition?: Record<string, number>;
  history: DevChatTurn[];
  message: string;
};

export type DevChatResponse = {
  reply: string;
};
