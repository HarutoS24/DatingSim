package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"time"

	"matchinggame/backend/internal/llm"
	"matchinggame/backend/internal/prompt"

	"github.com/anthropics/anthropic-sdk-go"
)

// DevHandler は開発者向けの直接チャット用エンドポイントを束ねる。
type DevHandler struct {
	llmClient *llm.Client
}

func NewDevHandler(c *llm.Client) *DevHandler {
}

// ServeBasePersonas は GET /api/dev/base-personas。
// 基底ペルソナの一覧（id, displayName, trait）を返す。説明本文は秘匿（system prompt 専用）。
func (h *DevHandler) ServeBasePersonas(w http.ResponseWriter, r *http.Request) {
}

// devChatTurn は「開発者から見たやり取り」の1メッセージ。
//   role:"you"  = developer
//   role:"them" = the LLM character
type devChatTurn struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

type devChatRequest struct {
	// "avatar" もしくは "partner"
	Who string `json:"who"`
	// 相手プロフィール参照用（"avatar" のときアバターが認識する相手のpersonaID, "partner"のとき自分のプロフィールに使うpersonaID）
	PersonaID string `json:"personaId"`
	// "partner" の場合のみ参照される。基底ペルソナの重みマップ。
	Composition map[string]float64 `json:"composition"`
	// 過去の会話履歴
	History []devChatTurn `json:"history"`
	// 今回 developer が送信するメッセージ
	Message string `json:"message"`
}

type devChatResponse struct {
	Reply string `json:"reply"`
}

// ServeDevChat は POST /api/dev/chat。
// who に応じて、developer が「相手」として LLM キャラと1往復する。
func (h *DevHandler) ServeDevChat(w http.ResponseWriter, r *http.Request) {
}
