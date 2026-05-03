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
	return &DevHandler{llmClient: c}
}

// ServeBasePersonas は GET /api/dev/base-personas。
// 基底ペルソナの一覧（id, displayName, trait）を返す。説明本文は秘匿（system prompt 専用）。
func (h *DevHandler) ServeBasePersonas(w http.ResponseWriter, r *http.Request) {
	type item struct {
		ID          string `json:"id"`
		DisplayName string `json:"displayName"`
		Trait       string `json:"trait"`
	}
	out := make([]item, 0, len(prompt.BasePersonaRegistry))
	for _, b := range prompt.BasePersonaRegistry {
		out = append(out, item{ID: b.ID, DisplayName: b.DisplayName, Trait: b.Trait})
	}
	writeJSON(w, http.StatusOK, out)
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
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var req devChatRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json: "+err.Error())
		return
	}
	if req.Message == "" {
		writeError(w, http.StatusBadRequest, "message is required")
		return
	}
	if req.PersonaID == "" {
		req.PersonaID = "persona_001"
	}

	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()

	var (
		systemPrompt string
		err          error
	)
	switch req.Who {
	case "avatar":
		persona := prompt.GetPersona(req.PersonaID)
		systemPrompt = prompt.BuildAvatarSystemPrompt(prompt.DefaultAvatar, persona.PublicProfile())
	case "partner":
		persona := prompt.GetPersona(req.PersonaID)
		comp := prompt.Composition{Weights: req.Composition}
		systemPrompt = prompt.BuildCompositePartnerSystemPrompt(comp, persona.PublicProfile(), prompt.DefaultAvatar.PublicProfile())
	default:
		writeError(w, http.StatusBadRequest, "who must be 'avatar' or 'partner'")
		return
	}

	turns := make([]llm.Turn, 0, len(req.History)+1)
	for _, t := range req.History {
		switch t.Role {
		case "you":
			turns = append(turns, llm.Turn{Role: "user", Text: t.Text})
		case "them":
			turns = append(turns, llm.Turn{Role: "assistant", Text: t.Text})
		}
	}
	turns = append(turns, llm.Turn{Role: "user", Text: req.Message})

	if len(turns) == 0 {
		writeError(w, http.StatusBadRequest, "no turns")
		return
	}

	reply, _, err := h.llmClient.Generate(ctx, llm.GenerateOptions{
		Model:       anthropic.ModelClaudeHaiku4_5,
		SystemFixed: systemPrompt,
		Messages:    turns,
		MaxTokens:   400,
		Temperature: 0.9,
	})
	if err != nil {
		log.Printf("dev chat failed: %v", err)
		writeError(w, http.StatusBadGateway, "dev chat failed: "+err.Error())
		return
	}
	if reply == "" {
		writeError(w, http.StatusBadGateway, errors.New("empty reply").Error())
		return
	}
	writeJSON(w, http.StatusOK, devChatResponse{Reply: reply})
}
