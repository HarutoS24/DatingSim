# アーキテクチャ — Matching Game

## 全体像

```
┌──────────────────────────────────────┐         ┌──────────────────────────────────────┐
│   Frontend (React + Vite + TS)       │  HTTP   │   Backend (Go + chi)                 │
│   localhost:5173                     │ ──────► │   localhost:8080                     │
│                                      │         │                                      │
│   PhoneShell                         │         │   GET  /api/health                   │
│    └ ChatScreen                      │         │   GET  /api/profiles                 │
│        ├ AdviceInput                 │         │   POST /api/chat/avatar              │
│        ├ TypingIndicator             │         │   POST /api/chat/avatar/check        │
│        ├ TimeRemainingBar            │         │   POST /api/chat/partner             │
│        ├ TokenUsageBadge             │         │   GET  /api/dev/base-personas        │
│        ├ LearningToast               │         │   POST /api/dev/chat                 │
│        ├ ProfileSheet                │         │                                      │
│        ├ DiscussionOverlay           │         │   ┌─ prompt/ (秘匿) ──────────────┐  │
│        └ EndingOverlay               │         │   │ avatar / partner / personas /│  │
│                                      │         │   │ base_personas / composite /  │  │
│   pages/DevPage                      │         │   │ avatar_profile               │  │
│    ├ DevAvatarTab                    │         │   └──────────────────────────────┘  │
│    └ DevPartnerTab                   │         │                                      │
│                                      │         │   internal/llm (Anthropic SDK)       │
│   state/gameStore (zustand)          │         └──────────────┬───────────────────────┘
│   api/client                         │                        │
│   types/conversation                 │                        ▼
└──────────────────────────────────────┘          ┌──────────────────────────────┐
                                                  │   Anthropic API              │
                                                  │   - Claude Haiku 4.5         │
                                                  │     (アバター/相手/dev 共通) │
                                                  │   - Prompt Caching 有効      │
                                                  └──────────────────────────────┘
```

## 3層 LLM 構造

このゲームの核は **「LLMが2人いる」** こと。

### 第1層：プレイヤー（人間）
- 入力：自然言語のアドバイス（例：「軽く自虐ジョークを混ぜて」）
- アドバイスはアバターに渡されるが、**相手には直接見えない**

### 第2層：アバター（LLM, Haiku 4.5）
- 役割：プレイヤーのアドバイスを解釈し、相手への送信メッセージを生成。情報不足の時はプレイヤーへ逆質問する（議論モード）
- 入力：アドバイス + 会話履歴 + 蓄積済み学習メモ + 議論ログ
- 出力：相手に送る1メッセージ、もしくは「コーチへの追加質問」
- v1の挙動：**アドバイスを素直に聞き入れる**（信頼度メーターは未導入：`docs/deferred.md` #1）

### 第3層：相手（LLM, Haiku 4.5）
- 役割：マッチング相手の人格をシミュレート
- 入力：会話履歴（アバターのメッセージ含む、ただし **アドバイスや学習メモは含まない**）
- 出力：返信メッセージ + 状態判定（`ongoing` / `accepted_date` / `rejected_date` / `ended_chat`）
- 個性付け：base persona の Composition と公開プロフィールから合成（秘匿対象）

> **モデル選択の経緯**：当初は相手 = Sonnet を想定していたが、コスト最適化判断で両LLMともに Haiku 4.5 に統一済（`docs/deferred.md` #5）。

## なぜバックエンド分離が必要か

フロント単体構成では困る要素：
1. **`ANTHROPIC_API_KEY`** がブラウザに露出する → コスト無限大の脆弱性
2. **system prompt（ペルソナ設計・ベース人格 Composition）** がフロントに含まれると一発でリバースエンジニアリングされる → ゲーム体験の崩壊
3. **ユーザー提供のドメイン知識**（女性に受ける応答の定石）も同じ理由でフロントには載せない

これらは **すべてバックエンドの `internal/prompt/`** 配下に閉じ込め、ハンドラを通してのみアクセスする。

## API エンドポイント（M1.6-C 時点 実装済）

`backend/cmd/server/main.go` で chi ルータに登録：

```
GET  /api/health
GET  /api/profiles
POST /api/chat/avatar
POST /api/chat/avatar/check
POST /api/chat/partner
GET  /api/dev/base-personas
POST /api/dev/chat
```

### GET /api/health
死活確認のみ。`{"status":"ok"}` 相当のミニマルレスポンス。

### GET /api/profiles
フロント表示用の公開プロフィールを返す。`?personaId=...` で相手を切替（M3 で複数ペルソナ拡充予定）。

```json
{
  "avatar":  { "side": "avatar",  "displayName": "タカシ",  "age": 25, ... },
  "partner": { "side": "partner", "displayName": "みなみ", "age": 20, ... }
}
```

### POST /api/chat/avatar
プレイヤーのアドバイスを受けて、アバター（タカシ）が「相手にメッセージを送る」か「コーチに追加情報を求める（議論モード）」かを判断する。

リクエスト：
```json
{
  "personaId": "persona_001",
  "history": [
    { "role": "partner", "text": "はじめまして〜" },
    { "role": "avatar",  "text": "こんばんは！" }
  ],
  "advice": "もう少しテンション高めに、絵文字もOK",
  "discussionLog": [],
  "forceFinish": false,
  "learnedMemos": ["タカシは初対面で敬語を抜く方が良い結果が出る"]
}
```

レスポンス（kind = `message` の例）：
```json
{
  "kind": "message",
  "messages": ["わ、見つけてくれてありがとう✨", "早速だけど…"],
  "isDateInvitation": false,
  "learnedNote": "プロフィールの『カフェ巡り』を会話の入口にすると盛り上がる",
  "replyDelaySeconds": 12,
  "usage": { "inputTokens": 2048, "outputTokens": 96, "cacheReadTokens": 1900, "cacheCreationTokens": 0 }
}
```

レスポンス（kind = `discussion` の例：タカシが追加情報を求めた）：
```json
{
  "kind": "discussion",
  "question": "彼女の趣味の中で、どれを話題にしてほしい？",
  "reason": "プロフィールに3つ書かれていてどれも触れていないので",
  "usage": { ... }
}
```

`forceFinish: true` を指定すると、議論モードを強制打ち切り（`tool_choice` を `send_message_to_partner` に固定）。

### POST /api/chat/avatar/check
アドバイス入力前に、タカシ側に「先に聞きたいことがあるか」を打診する事前チェック。レスポンスは `kind = none | discussion`。`discussion` なら `question` / `reason` を伴う。

### POST /api/chat/partner
直前のアバターメッセージを含む履歴を渡し、相手LLMの返信を得る。返り値の `status` でゲーム状態遷移を駆動。

```json
{
  "personaId": "persona_001",
  "history": [ ... ]
}
```

```json
{
  "partnerMessages": ["いえいえ、こちらこそ😊"],
  "status": "ongoing",
  "replyDelaySeconds": 23,
  "gameOverReason": "",
  "usage": { ... }
}
```

`gameOverReason` が `partner_lost_interest` の時は累積会話時間オーバーで相手が「アプリに飽きた」終了。`status` が `accepted_date` ならクリア。

### GET /api/dev/base-personas / POST /api/dev/chat
Dev Page から呼び出す開発専用エンドポイント。複数の base persona を一覧したり、Composition を指定して直接 LLM を叩いて挙動確認するために使用。プロダクション UI（PhoneShell）からは呼ばれない。

## プロフィール構造

```
backend/internal/prompt/
├── avatar.go          アバターの人格コア + system prompt 構築
├── avatar_profile.go  アバター（タカシ）のプロフィール定義（公開＋相手から見える情報）
├── partner.go         Persona 構造体 / PublicProfile / partner system prompt 構築
├── personas.go        persona_001 = みなみ など具体ペルソナの定義
├── base_personas.go   合成元になる base persona（性格軸ごとの素材）の定義
└── composite.go       Composition（base persona の混合比）から partner system prompt を組み立てる
```

### 公開プロフィール vs 秘匿情報

| 情報 | アバター視点 | 相手LLM視点 | フロント表示 |
|---|---|---|---|
| 名前・年齢・職業・自己紹介・趣味 | ◎（自分） / ◎（相手公開） | ◎（自分） / ◎（相手公開） | ◎ |
| ペルソナの「刺さる軸／嫌う軸」（base persona の性格軸） | ✕ | ◎（自分のもの） | ✕ |
| ペルソナのメッセージスタイル詳細 | ✕ | ◎（自分のもの） | ✕ |
| プレイヤーのアドバイス本文 | ◎（user メッセージで受け取る） | ✕ | ◎（自分が書いたもの） |
| 学習メモ（learnedMemos） | ◎（system prompt 可変部に注入） | ✕ | ◎（プロフィール画面に表示） |

**設計原則：** 「アプリの画面上で見えている情報」だけが両LLM・フロントで共有される。プレイヤーが探り当てるべき要素（base persona の性格軸など）は相手LLMの内部にだけ存在する。

## ステート管理（v1）
- バックエンドは **ステートレス**：会話履歴・議論ログ・学習メモはフロントが保持し、毎回送り返す
- プロフィールはアプリ起動時に1回 `/api/profiles` で取得し、Zustand に保持
- **localStorage 永続化**：会話履歴・ゲーム状態・学習メモ・議論モード状態を `matching-game-store-v1` キーで保存。プロフィールや一時状態（status, トースト）は除外
- 認証は v1 範囲外（`docs/deferred.md` #4 参照）

## Prompt Caching 戦略

`backend/internal/llm/client.go` でアバター側 system prompt を 2 ブロックで構築：

```
[Block 1: 固定部 (cache_control: ephemeral 5m)]
- ペルソナコア（タカシの人格定義）
- アバターの自己プロフィール
- マッチした相手の公開プロフィール
- ツール使用ルール（send_message_to_partner / request_more_info_from_coach）

[Block 2: 可変部 (キャッシュ無し)]
- ## あなたが過去に学んだこと（自分用メモ）
- 議論やアドバイスを通じて蓄積した learnedMemos
```

→ 学習メモが増えてもブロック1は固定なのでキャッシュヒットし続ける。可変部のみ毎ターン新規入力。

相手側も同様に system prompt をキャッシュ対象に含めている。

## 議論機能

タカシが情報不足と判断した時、`request_more_info_from_coach` ツールでプレイヤーに質問する仕組み。

### Tool 構成（avatar 側、tool_choice=any）

| ツール | 役割 | 必須引数 | 任意引数 |
|---|---|---|---|
| `send_message_to_partner` | 相手にメッセージ送信 | `message`, `is_date_invitation` | `learned_note` |
| `request_more_info_from_coach` | コーチに追加情報を求める | `question`, `reason` | — |

`forceFinish: true` のリクエストでは `tool_choice` を `send_message_to_partner` に強制して議論打ち切り。

### 議論モードの状態（フロント側）

フロントの `gameStore.discussion` で管理：
- `active: boolean` — 議論モード中
- `pendingQuestion` — モーダル表示用の最新質問
- `userAccepted: boolean` — モーダル承諾済みフラグ（パネル表示判定）
- `log: DiscussionTurn[]` — 議論往復ログ（次回リクエストでバックエンドへ送る）
- `rootAdvice: string` — 議論の発端となった元アドバイス

### 暗黙終了

タカシが `send_message_to_partner` を呼んだ瞬間、議論は終了し相手LLMへフローが渡る。専用「議論終了」ツールは設けない。

### 事前チェック（avatar/check）

アドバイス送信ボタンを押す **前に** `/api/chat/avatar/check` を呼び、タカシが「先に聞きたい」と返してきた場合は議論モードを起動する。これにより、無駄なアドバイス文をプレイヤーに書かせる前に必要情報を聞ける。

## タカシの学習メモ機構

「アバターはアドバイスや議論を経て成長する」をゲームメカとして実装。

### フロー

1. タカシが `send_message_to_partner` を呼ぶ際、**本当に新規で価値ある気づき** がある時のみ optional の `learned_note` を埋める
2. フロントは `learnedMemos: string[]` に蓄積し、`recentLearningToast` を発火（💡トースト表示）
3. 次回以降の avatar リクエストで `learnedMemos` をバックエンドへ送る
4. バックエンドは system prompt の **可変ブロック** にメモを埋め込む
5. タカシは過去の学びを参照しながら次のメッセージを生成

### ペルソナと学習の優先度

system prompt 冒頭の「★ペルソナと成長に関する重要ルール★」セクションで明示：
- 初期ペルソナ（敬語が抜けない、空回り等）は **初期状態** であり、学習で上書きされてよい
- 基本属性（25歳・男性・IT営業・名前タカシ）は固定
- 学習内容と初期癖が衝突する場合は学習を優先

### UI

- **学習トースト**：`💡 タカシが学びました：〜〜` を画面上部に4秒間表示（`LearningToast.tsx`）
- **プロフィール画面**：自分プロフィール（タカシ）に「これまでに学んだこと」セクションを表示（`ProfileSheet.tsx`）
- **吹き出し展開**：議論を経たメッセージは 💭 マーカーで識別。タップ展開で議論ログを表示（`ChatScreen.tsx` の `Bubble`）

### リセット時の引き継ぎ

`reset()` 時は原則として `learnedMemos` も含めて全消去。例外として「相手がアプリに飽きた（`partner_lost_interest`）」終了時のみ学習を引き継ぐ（`docs/deferred.md` #16）。

## 開発・観察用 UI（Dev Page）

`/dev` ルートに `DevPage`。`DevAvatarTab` / `DevPartnerTab` でそれぞれ：
- base persona / composition のプレビュー
- system prompt のレンダリング結果確認
- 任意のメッセージで LLM を直接叩く（`/api/dev/chat`）

プロダクションUI（PhoneShell）と独立しており、プレイヤー体験には影響しない。
