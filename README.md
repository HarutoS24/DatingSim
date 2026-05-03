# Matching Game — LLM-Coached Matching App Simulator

ゲーム会社プログラマー職向けポートフォリオ作品。

## 一行コンセプト

> プレイヤーは **チャットしない**。LLMで動く自分のアバターに **自由記述でアドバイスを与え**、アバターがそれを解釈してマッチング相手（こちらもLLM）と会話する。

## 3層 LLM 構造

```
プレイヤー（人間）
   │
   │ 自然言語のアドバイス
   ▼
アバター（LLM, Claude Haiku 4.5）
   │
   │ アドバイスを解釈して送信メッセージ生成
   │（情報不足時はプレイヤーへ逆質問＝議論モード）
   ▼
相手（LLM, Claude Haiku 4.5, base persona の Composition で個性化）
```

詳細は [`docs/architecture.md`](docs/architecture.md) を参照。当初は相手 = Sonnet を想定していたが、コスト最適化で両LLMともに Haiku 4.5 に統一済（経緯は [`docs/deferred.md`](docs/deferred.md) #5）。

## 技術スタック

| レイヤ | スタック |
|---|---|
| フロント | React 19 + Vite 8 + TypeScript 6 + Tailwind CSS 4 + Zustand |
| バック | Go 1.24 (chi router + Anthropic Go SDK) |
| LLM | Anthropic Claude Haiku 4.5（アバター/相手/dev 共通、Prompt Caching 有効） |

## ローカル起動

### 前提
- Node.js 20+
- Go 1.24+
- `backend/.env` に `ANTHROPIC_API_KEY` を設定（`backend/.env.example` を参考に）

### 起動（推奨：Makefile 経由）

ルートで Makefile が両プロセスをバックグラウンド管理する：

```bash
make up        # backend + frontend をバックグラウンドで起動
make logs      # 両方の最新ログを tail
make down      # 両方を停止
make restart   # 再起動
make ip        # LAN 経由アクセス用 URL を表示
make status    # PID と稼働状況を確認
```

ログと PID は `/tmp/mg_backend.{log,pid}`, `/tmp/mg_vite.{log,pid}` に出力。

### 起動（手動：個別フォアグラウンド）

ターミナル2枚で個別に動かす場合：

```bash
# Terminal 1: backend
cd backend
go run ./cmd/server
# → http://localhost:8080

# Terminal 2: frontend
cd frontend
npm install
npm run dev
# → http://localhost:5173
```

## マイルストーン

- **M0** 基盤スキャフォルド
- **M1** 会話の縦割り貫通（1ペルソナで会話往復が動く）
- **M1.5** 公開プロフィール構造とプロフィール画面
- **M1.6-C** 議論モード・学習メモ機構・Prompt Caching 2ブロック化・Dev Page ← *現在ここ*
- **M2** フェーズ機構＋ゴール判定
- **M3** 複数ペルソナ＋多様性軸
- **M4** 演出・ドット絵差し込み・企画書整備

## ドキュメント

- [企画書ドラフト (`docs/concept.md`)](docs/concept.md)
- [アーキテクチャ解説 (`docs/architecture.md`)](docs/architecture.md)
- [後回し検討課題 (`docs/deferred.md`)](docs/deferred.md)
