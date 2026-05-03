package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"matchinggame/backend/internal/llm"
	"matchinggame/backend/internal/prompt"

	"github.com/anthropics/anthropic-sdk-go"
)

const (
	roleAvatar  = "avatar"
	rolePartner = "partner"
)

// TokenUsage は1コール分のトークン使用量をフロントへ返すための JSON 形状。
// anthropic.Usage の必要フィールドだけを抽出した DTO で、フロントの累積カウンタへ加算される。
type TokenUsage struct {
	InputTokens         int64 `json:"inputTokens"`
	OutputTokens        int64 `json:"outputTokens"`
	CacheReadTokens     int64 `json:"cacheReadTokens"`
	CacheCreationTokens int64 `json:"cacheCreationTokens"`
}

// toTokenUsage は anthropic.Usage を DTO に変換する。
func toTokenUsage(u anthropic.Usage) *TokenUsage {
	return &TokenUsage{
		InputTokens:         u.InputTokens,
		OutputTokens:        u.OutputTokens,
		CacheReadTokens:     u.CacheReadInputTokens,
		CacheCreationTokens: u.CacheCreationInputTokens,
	}
}

// ChatTurn は1メッセージのやりとりを表す。
// Texts は1ターンを構成する複数バブル（LLMが出力した1メッセージを文単位で分割した結果）。
// 履歴としてLLMに渡す時は改行で連結して1メッセージとして扱う。
// 注意: アドバイスは履歴に含めない（毎ターンの一時情報として avatar エンドポイントの advice フィールドで渡す）。
type ChatTurn struct {
	Role  string   `json:"role"` // "avatar" or "partner"
	Texts []string `json:"texts"`
	// ReplyDelaySeconds は当該発言者が「相手のメッセージを受け取ってから返信するまで」に要した時間（秒）。
	// LLMコンテキストには流さない（過去の数字に引っ張られるのを防ぐため、表示・累積判定用のみ）。
	ReplyDelaySeconds int `json:"replyDelaySeconds,omitempty"`
}

// joinTexts は ChatTurn の Texts を改行で連結して1メッセージ文字列として返す（LLMコンテキスト構築用）。
func (t ChatTurn) joinTexts() string {
	return strings.Join(t.Texts, "\n")
}

// DiscussionTurn は議論モード内の1往復。
// Role は "avatar_question"（タカシがコーチに質問した）または "user_reply"（コーチが追加情報を返した）。
type DiscussionTurn struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

type avatarTurnRequest struct {
	PersonaID     string           `json:"personaId"`
	History       []ChatTurn       `json:"history"`
	Advice        string           `json:"advice"`
	DiscussionLog []DiscussionTurn `json:"discussionLog,omitempty"`
	// ForceFinish が true のとき、議論モードを強制終了して必ず send_message_to_partner を呼ばせる。
	ForceFinish bool `json:"forceFinish,omitempty"`
	// LearnedMemos は過去ターンで蓄積された「タカシが学んだこと」。system prompt の可変部分として注入される。
	LearnedMemos []string `json:"learnedMemos,omitempty"`
}

// avatarTurnResponse は kind で識別されるユニオン。
//   - kind="message"      : messages (バブル分割済み配列) + isDateInvitation (+ learnedNote 任意) + replyDelaySeconds
//   - kind="request_info" : question + reason（議論モードの質問は分割しない、時間情報も持たない）
type avatarTurnResponse struct {
	Kind             string   `json:"kind"`
	Messages         []string `json:"messages,omitempty"`
	IsDateInvitation bool     `json:"isDateInvitation,omitempty"`
	// LearnedNote は今ターンでタカシが学んだことのメモ（埋まっていれば）。空なら学習なし。
	LearnedNote string `json:"learnedNote,omitempty"`
	// ReplyDelaySeconds はタカシが「相手のメッセージを受け取ってから返信するまで」に要した時間（秒）。
	// kind="message" の時のみ意味を持つ。
	ReplyDelaySeconds int    `json:"replyDelaySeconds,omitempty"`
	Question          string `json:"question,omitempty"`
	Reason            string `json:"reason,omitempty"`
	// Usage は今回の avatar コール1回分のトークン消費。フロント側で累積カウンタへ加算する。
	Usage *TokenUsage `json:"usage,omitempty"`
}

// avatarCheckRequest は /api/chat/avatar/check の入力。
// 相手返信直後に「タカシが議論したいか判定だけ」走らせるためのもの。
type avatarCheckRequest struct {
	PersonaID    string     `json:"personaId"`
	History      []ChatTurn `json:"history"`
	LearnedMemos []string   `json:"learnedMemos,omitempty"`
}

// avatarCheckResponse は判定結果。
//   - kind="request_info"  : タカシは議論したい → frontend で議論モードを起動
//   - kind="no_discussion" : 困ってない → frontend は何もせずプレイヤー入力待ちに戻る
type avatarCheckResponse struct {
	Kind     string `json:"kind"`
	Question string `json:"question,omitempty"`
	Reason   string `json:"reason,omitempty"`
	// Usage は今回の avatar/check コール1回分のトークン消費。
	Usage *TokenUsage `json:"usage,omitempty"`
}

type partnerTurnRequest struct {
	PersonaID string `json:"personaId"`
	// History は末尾に「今回のアバター発言」が含まれている前提
	History []ChatTurn `json:"history"`
}

type partnerTurnResponse struct {
	PartnerMessages []string `json:"partnerMessages"`
	Status          string   `json:"status"` // "ongoing" | "accepted_date" | "rejected_date" | "ended_chat"
	// ReplyDelaySeconds は相手が「自分のメッセージを受け取ってから返信するまで」に要した時間（秒）。
	ReplyDelaySeconds int `json:"replyDelaySeconds"`
	// GameOverReason は強制的にゲームオーバーになった原因。空文字なら通常進行。
	//   - "partner_lost_interest" : 累積会話時間が閾値を超え、相手がアプリ自体に飽きた
	GameOverReason string `json:"gameOverReason,omitempty"`
	// Usage は今回の partner コール1回分のトークン消費。
	// 累積時間切れで LLM をスキップした「飽きた」固定応答時は nil。
	Usage *TokenUsage `json:"usage,omitempty"`
}

type errorResponse struct {
	Error string `json:"error"`
}

// ChatHandler は LLM クライアントを保持し、2つのターンエンドポイントを提供する。
type ChatHandler struct {
	llmClient *llm.Client
}

func NewChatHandler(c *llm.Client) *ChatHandler {
	return &ChatHandler{llmClient: c}
}

// --- Tool definitions (structured output via Anthropic Tool Use) ---

var sendMessageToolName = "send_message_to_partner"

var sendMessageTool = llm.ToolSpec{
	Name:        sendMessageToolName,
	Description: "マッチング相手に1メッセージを送信する。message に本文、is_date_invitation はそのメッセージが具体的なデート（会う約束）への誘いを含む場合のみ true。reply_delay_seconds は「相手のメッセージを受け取ってからこのメッセージを送信するまでの経過時間（秒）」。learned_note は今ターンで本当に新規かつ持続的に価値ある気づきを得た時のみ任意で埋める。",
	Properties: map[string]any{
		"message": map[string]any{
			"type":        "string",
			"description": "相手に送信するメッセージ本文。プレフィックス・カギ括弧・解説禁止、1メッセージのみ。",
		},
		"is_date_invitation": map[string]any{
			"type":        "boolean",
			"description": "このメッセージが実際に会う約束への明確な誘いを含むなら true（『今度会いませんか？』『土曜空いてますか？』など）。普通の会話や願望表現程度なら false。",
		},
		"reply_delay_seconds": map[string]any{
			"type":        "integer",
			"description": "相手のメッセージを受け取ってからこのメッセージを送るまでに何秒経ったか。**興味度・テンション・状況に応じて自分で決める**。レンジ目安：強い興味/盛り上がり=1〜120秒、通常=120〜1800秒、考え事/忙しい=1800〜10800秒、迷っている/微妙=10800〜86400秒。範囲は1〜259200（3日まで）。",
		},
		"learned_note": map[string]any{
			"type":        "string",
			"description": "（任意）このターンで本当に新規かつ持続的に価値ある気づき（相手の趣味・価値観・性格・嫌うもの）、またはコーチの一貫した方針が読み取れた時のみ、1〜2文の自分用メモを残す。それ以外のターンでは空文字または省略。",
		},
	},
	Required: []string{"message", "is_date_invitation", "reply_delay_seconds"},
}

var requestInfoToolName = "request_more_info_from_coach"

var requestInfoTool = llm.ToolSpec{
	Name:        requestInfoToolName,
	Description: "コーチ（プレイヤー）に追加情報や相談を要求する。発動条件：(A) コーチのアドバイスが情報不足で返信を作れない、(B) アドバイスが無い／抽象的でも、相手から答えにくい質問が来た／不得手な話題になった／会話が停滞した等で『話題に困った』時。乱用しないこと（明確に困っていて、コーチに相談した方が良いと思える時のみ）。",
	Properties: map[string]any{
		"question": map[string]any{
			"type":        "string",
			"description": "コーチに尋ねたい具体的な質問。1〜2文。例：『K-POPに詳しくないんですが、どう答えればいいですか？』『次の話題に困ってます、何振りましょう？』",
		},
		"reason": map[string]any{
			"type":        "string",
			"description": "なぜその情報・相談が必要なのかを短く（1文）。例：『推しの詳細を聞かれて自分の知識では答えられないため』『会話が止まりそうで次のネタが思いつかないため』",
		},
	},
	Required: []string{"question", "reason"},
}

// discussionCheckTool は「partner ターンが終わって相手から返信が来た直後」に、
// タカシが議論を希望するか『判定だけ』するための専用ツール。
// 通常の send_message_to_partner / request_more_info_from_coach とは別系統で、
// メッセージ生成は行わない（should_discuss=true なら議論モード起動、false なら何もせずプレイヤー入力待ちに戻る）。
var discussionCheckToolName = "discussion_decision"

var discussionCheckTool = llm.ToolSpec{
	Name:        discussionCheckToolName,
	Description: "判定モード専用ツール。相手から返信が来た直後、これからコーチに相談（議論モード）すべきかどうかだけ判定する。実際のメッセージはまだ書かない。困っている時のみ should_discuss=true。",
	Properties: map[string]any{
		"should_discuss": map[string]any{
			"type":        "boolean",
			"description": "コーチに相談したい時は true。判断基準：相手から答えにくい質問が来た／不得手領域の話題／会話の停滞／自信がない難局面、など。普通に返信を作れる状況なら false。プレイヤー入力を煩わせないよう、本当に困った時だけ true。",
		},
		"question": map[string]any{
			"type":        "string",
			"description": "should_discuss=true の時のみ、コーチに尋ねたい具体的な質問（1〜2文）。false の時は空文字。",
		},
		"reason": map[string]any{
			"type":        "string",
			"description": "should_discuss=true の時のみ、なぜ相談が必要なのかを短く（1文）。false の時は空文字。",
		},
	},
	Required: []string{"should_discuss"},
}

var replyToolName = "reply"

var replyTool = llm.ToolSpec{
	Name:        replyToolName,
	Description: "相手に1メッセージで返信する。status は今のスタンス。reply_delay_seconds は「相手のメッセージを受け取ってからこの返信を送るまでの経過時間（秒）」。",
	Properties: map[string]any{
		"message": map[string]any{
			"type":        "string",
			"description": "返信本文。プレフィックスや解説なし、1メッセージのみ。",
		},
		"status": map[string]any{
			"type":        "string",
			"enum":        []string{"ongoing", "accepted_date", "rejected_date", "ended_chat"},
			"description": "ongoing=通常会話継続 / accepted_date=デート誘いを受諾 / rejected_date=デート誘いを断る / ended_chat=会話打ち切り。デートに誘われていない時は必ず ongoing。",
		},
		"reply_delay_seconds": map[string]any{
			"type":        "integer",
			"description": "相手のメッセージを受け取ってから返信を送るまでに何秒経ったか。**興味度・状況に応じて自分で決める**。**実際の女性は返信が遅めであることを前提にする**。レンジ目安：強い興味/盛り上がり=1〜120秒、普通の会話継続=360〜14400秒（6分〜4時間）、微妙/冷淡フェーズ=21600〜50400秒（6〜14時間・目安10時間）、興味薄い/流したい=50400〜172800秒（14時間〜2日）、ended_chat直前/既読スルー的=86400〜259200秒（1〜3日）。範囲は1〜259200（3日まで）。",
		},
	},
	Required: []string{"message", "status", "reply_delay_seconds"},
}

// --- Handlers ---

// ServeAvatarTurn は POST /api/chat/avatar を処理する。
// 入力: 過去履歴 + コーチからのアドバイス（+ 議論履歴 + 強制終了フラグ）。
// 出力: kind 別ユニオン（送信メッセージ or 追加情報リクエスト）。
func (h *ChatHandler) ServeAvatarTurn(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var req avatarTurnRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json: "+err.Error())
		return
	}
	if req.PersonaID == "" {
		req.PersonaID = "persona_001"
	}

	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()

	resp, err := h.generateAvatar(ctx, req.PersonaID, req.History, req.Advice, req.DiscussionLog, req.ForceFinish, req.LearnedMemos)
	if err != nil {
		log.Printf("avatar generation failed: %v", err)
		writeError(w, http.StatusBadGateway, "avatar generation failed: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// ServePartnerTurn は POST /api/chat/partner を処理する。
// 入力: 末尾にアバター発言を含む履歴。出力: 相手の返信本文と status。
func (h *ChatHandler) ServePartnerTurn(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var req partnerTurnRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json: "+err.Error())
		return
	}
	if req.PersonaID == "" {
		req.PersonaID = "persona_001"
	}
	if len(req.History) == 0 || req.History[len(req.History)-1].Role != roleAvatar {
		writeError(w, http.StatusBadRequest, "history must end with an avatar turn")
		return
	}

	// 累積会話時間（partner ターンの replyDelaySeconds 合計）が閾値を超えていたら、
	// LLM 呼び出しをスキップして「相手がアプリに飽きた」固定応答を返す。
	// ここで履歴に既に入っている partner ターン分だけで超えていれば即終了。
	prevElapsed := sumPartnerDelays(req.History)
	if prevElapsed >= maxCumulativeSeconds {
		// バブル時間表示が消えないよう symbolic な遅延値（=数時間相当）を返す
		writeJSON(w, http.StatusOK, buildBoredOutResponse(7200))
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
	defer cancel()

	msg, status, delay, usage, err := h.generatePartner(ctx, req.PersonaID, req.History)
	if err != nil {
		log.Printf("partner generation failed: %v", err)
		writeError(w, http.StatusBadGateway, "partner generation failed: "+err.Error())
		return
	}
	clampedDelay := clampDelay(delay)

	// 今ターンの delay を加えた合計が閾値を跨いだ場合も「飽きた」演出に上書きする。
	// LLM の生成結果は捨て、固定文言＋ended_chat で終わらせる。
	// LLM コール自体はもう発生しているので usage は計上する（捨てない）。
	if prevElapsed+clampedDelay >= maxCumulativeSeconds {
		// 跨いだ瞬間の delay は LLM が出した値をそのまま使う（演出として「飽きた瞬間の最後の一言」）。
		resp := buildBoredOutResponse(clampedDelay)
		resp.Usage = usage
		writeJSON(w, http.StatusOK, resp)
		return
	}

	writeJSON(w, http.StatusOK, partnerTurnResponse{
		PartnerMessages:   splitIntoBubbles(msg),
		Status:            status,
		ReplyDelaySeconds: clampedDelay,
		Usage:             usage,
	})
}

// ServeAvatarCheck は POST /api/chat/avatar/check を処理する。
// 相手の返信直後に「タカシが議論したいか」だけ判定するための軽量エンドポイント。
// メッセージ生成は行わず、judgment ツール（discussion_decision）のみ強制呼び出し。
//
// 入力: 履歴（末尾に直近の partner 発言を含む前提）+ learnedMemos
// 出力: kind="request_info"（議論したい・question/reason 付き）or kind="no_discussion"
func (h *ChatHandler) ServeAvatarCheck(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeError(w, http.StatusMethodNotAllowed, "POST only")
		return
	}
	var req avatarCheckRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid json: "+err.Error())
		return
	}
	if req.PersonaID == "" {
		req.PersonaID = "persona_001"
	}
	// 履歴末尾は partner 発言である前提（「相手からの返信が届いた直後」の判定なので）
	if len(req.History) == 0 || req.History[len(req.History)-1].Role != rolePartner {
		writeError(w, http.StatusBadRequest, "history must end with a partner turn")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()

	resp, err := h.generateAvatarCheck(ctx, req.PersonaID, req.History, req.LearnedMemos)
	if err != nil {
		log.Printf("avatar check failed: %v", err)
		writeError(w, http.StatusBadGateway, "avatar check failed: "+err.Error())
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

// --- Generation ---

// generateAvatarCheck は判定モード専用の LLM 呼び出し。
// 履歴（末尾は partner 発言）を元に、タカシが「コーチに相談すべき状況か」だけ判定する。
// 結果が should_discuss=true なら kind="request_info" として question/reason を返す。
// false なら kind="no_discussion" を返す。
func (h *ChatHandler) generateAvatarCheck(
	ctx context.Context,
	personaID string,
	history []ChatTurn,
	learnedMemos []string,
) (avatarCheckResponse, error) {
	turns := make([]llm.Turn, 0, len(history)+1)
	for i, t := range history {
		joined := t.joinTexts()
		switch t.Role {
		case roleAvatar:
			turns = append(turns, llm.Turn{Role: "assistant", Text: joined})
		case rolePartner:
			text := joined
			// 末尾の partner 発言には判定指示を付加
			if i == len(history)-1 {
				text = joined + "\n\n[判定モード] 相手から返信が来た直後の判定タイミング。" +
					"これからコーチに相談（議論モード）したいかどうかだけ決めてください。" +
					"`discussion_decision` ツールを必ず呼び、本当に困っている時のみ should_discuss=true、" +
					"自分で返信を作れる状況なら should_discuss=false。" +
					"判定基準：相手から答えにくい質問が来た／不得手領域の話題／会話が停滞している／" +
					"アドバイスが空でも自分の判断で行ける、など。**実際のメッセージはまだ書かない**。"
			}
			turns = append(turns, llm.Turn{Role: "user", Text: text})
		}
	}
	if len(turns) == 0 {
		return avatarCheckResponse{}, errors.New("no turns to send to avatar check")
	}

	persona := prompt.GetPersona(personaID)
	res, usage, err := h.llmClient.GenerateWithTool(ctx, llm.GenerateOptions{
		// 議論判定は軽量タスクなのでコスト優先で Haiku 4.5 を維持。
		Model:          anthropic.ModelClaudeHaiku4_5,
		SystemFixed:    prompt.BuildAvatarSystemPrompt(prompt.DefaultAvatar, persona.PublicProfile()),
		SystemVariable: prompt.BuildAvatarLearnedSection(learnedMemos),
		Messages:       turns,
		MaxTokens:      300,
		Temperature:    0.7,
	}, []llm.ToolSpec{discussionCheckTool}, discussionCheckToolName)
	if err != nil {
		return avatarCheckResponse{}, err
	}

	var parsed struct {
		ShouldDiscuss bool   `json:"should_discuss"`
		Question      string `json:"question"`
		Reason        string `json:"reason"`
	}
	if err := json.Unmarshal(res.Input, &parsed); err != nil {
		return avatarCheckResponse{}, fmt.Errorf("parse discussion_decision tool input: %w", err)
	}

	if parsed.ShouldDiscuss && parsed.Question != "" {
		return avatarCheckResponse{
			Kind:     "request_info",
			Question: parsed.Question,
			Reason:   parsed.Reason,
			Usage:    toTokenUsage(usage),
		}, nil
	}
	// should_discuss=true でも question が空ならゴミ判定とみなして「議論不要」扱い
	return avatarCheckResponse{
		Kind:  "no_discussion",
		Usage: toTokenUsage(usage),
	}, nil
}

// generateAvatar はアバター視点の履歴 + 今回のアドバイス + 議論履歴からアバターのツール呼び出しを生成する。
// history はまだ今回のアバター発言を含まない前提（生成対象なので）。
// forceFinish=true の場合、tool_choice を send_message_to_partner に強制し、必ずメッセージ送信させる（議論打ち切り）。
// それ以外は tool_choice=any（send_message_to_partner と request_more_info_from_coach の両方を許可）。
func (h *ChatHandler) generateAvatar(
	ctx context.Context,
	personaID string,
	history []ChatTurn,
	advice string,
	discussionLog []DiscussionTurn,
	forceFinish bool,
	learnedMemos []string,
) (avatarTurnResponse, error) {
	// 議論ログをプロンプト層用の型に変換
	disc := make([]prompt.DiscussionTurn, 0, len(discussionLog))
	for _, d := range discussionLog {
		disc = append(disc, prompt.DiscussionTurn{Role: d.Role, Text: d.Text})
	}

	turns := make([]llm.Turn, 0, len(history)+1)
	for i, t := range history {
		joined := t.joinTexts()
		switch t.Role {
		case roleAvatar:
			turns = append(turns, llm.Turn{Role: "assistant", Text: joined})
		case rolePartner:
			text := joined
			if i == len(history)-1 {
				text = prompt.BuildAvatarUserContent(joined, advice, disc)
			}
			turns = append(turns, llm.Turn{Role: "user", Text: text})
		}
	}
	needAdviceOnly := len(history) == 0 ||
		history[len(history)-1].Role == roleAvatar
	if needAdviceOnly {
		turns = append(turns, llm.Turn{
			Role: "user",
			Text: prompt.BuildAvatarUserContent("", advice, disc),
		})
	}
	if len(turns) == 0 {
		return avatarTurnResponse{}, errors.New("no turns to send to avatar")
	}

	persona := prompt.GetPersona(personaID)

	// 議論ハードキャップ：これまでにタカシが発した質問が一定数を超えていたら、
	// LLMの判断に関わらず必ず send_message_to_partner を呼ばせる。
	// ユーザーが質問されすぎてうざがらないための上限。
	const maxAvatarQuestions = 4
	avatarQuestionCount := 0
	for _, d := range discussionLog {
		if d.Role == "avatar_question" {
			avatarQuestionCount++
		}
	}
	hardCap := avatarQuestionCount >= maxAvatarQuestions

	// ツール群と tool_choice の決定。
	// - forceFinish or hardCap: 必ず send_message_to_partner（議論打ち切り）
	// - 通常: any（モデルが2ツールから選ぶ）
	var tools []llm.ToolSpec
	var forced string
	if forceFinish || hardCap {
		tools = []llm.ToolSpec{sendMessageTool}
		forced = sendMessageToolName
	} else {
		tools = []llm.ToolSpec{sendMessageTool, requestInfoTool}
		forced = ""
	}

	res, usage, err := h.llmClient.GenerateWithTool(ctx, llm.GenerateOptions{
		// コスト優先で Haiku 4.5 を採用（avatar 本生成）。
		Model:          anthropic.ModelClaudeHaiku4_5,
		SystemFixed:    prompt.BuildAvatarSystemPrompt(prompt.DefaultAvatar, persona.PublicProfile()),
		SystemVariable: prompt.BuildAvatarLearnedSection(learnedMemos),
		Messages:       turns,
		MaxTokens:      400,
		Temperature:    0.9,
	}, tools, forced)
	if err != nil {
		return avatarTurnResponse{}, err
	}

	switch res.Name {
	case sendMessageToolName:
		var parsed struct {
			Message           string `json:"message"`
			IsDateInvitation  bool   `json:"is_date_invitation"`
			ReplyDelaySeconds int    `json:"reply_delay_seconds"`
			LearnedNote       string `json:"learned_note"`
		}
		if err := json.Unmarshal(res.Input, &parsed); err != nil {
			return avatarTurnResponse{}, fmt.Errorf("parse avatar send_message tool input: %w", err)
		}
		if parsed.Message == "" {
			return avatarTurnResponse{}, errors.New("avatar returned empty message")
		}
		return avatarTurnResponse{
			Kind:              "message",
			Messages:          splitIntoBubbles(parsed.Message),
			IsDateInvitation:  parsed.IsDateInvitation,
			ReplyDelaySeconds: clampDelay(parsed.ReplyDelaySeconds),
			LearnedNote:       parsed.LearnedNote,
			Usage:             toTokenUsage(usage),
		}, nil
	case requestInfoToolName:
		var parsed struct {
			Question string `json:"question"`
			Reason   string `json:"reason"`
		}
		if err := json.Unmarshal(res.Input, &parsed); err != nil {
			return avatarTurnResponse{}, fmt.Errorf("parse avatar request_info tool input: %w", err)
		}
		if parsed.Question == "" {
			return avatarTurnResponse{}, errors.New("avatar returned empty question")
		}
		return avatarTurnResponse{
			Kind:     "request_info",
			Question: parsed.Question,
			Reason:   parsed.Reason,
			Usage:    toTokenUsage(usage),
		}, nil
	default:
		return avatarTurnResponse{}, fmt.Errorf("unexpected tool used by avatar: %q", res.Name)
	}
}

// generatePartner は相手視点の履歴（末尾にアバター発言を含む）から相手の返信を生成する。
// 戻り値: (message, status, replyDelaySeconds, usage, err)
func (h *ChatHandler) generatePartner(ctx context.Context, personaID string, history []ChatTurn) (string, string, int, *TokenUsage, error) {
	turns := make([]llm.Turn, 0, len(history))
	for _, t := range history {
		joined := t.joinTexts()
		switch t.Role {
		case roleAvatar:
			turns = append(turns, llm.Turn{Role: "user", Text: joined})
		case rolePartner:
			turns = append(turns, llm.Turn{Role: "assistant", Text: joined})
		}
	}
	persona := prompt.GetPersona(personaID)
	system := prompt.BuildPartnerSystemPrompt(persona, prompt.DefaultAvatar.PublicProfile())
	res, usage, err := h.llmClient.GenerateWithTool(ctx, llm.GenerateOptions{
		// コスト優先で Haiku 4.5 を採用（partner 生成）。
		Model:       anthropic.ModelClaudeHaiku4_5,
		SystemFixed: system,
		Messages:    turns,
		MaxTokens:   400,
		Temperature: 0.9,
	}, []llm.ToolSpec{replyTool}, replyToolName)
	if err != nil {
		return "", "", 0, nil, err
	}

	var parsed struct {
		Message           string `json:"message"`
		Status            string `json:"status"`
		ReplyDelaySeconds int    `json:"reply_delay_seconds"`
	}
	if err := json.Unmarshal(res.Input, &parsed); err != nil {
		return "", "", 0, nil, fmt.Errorf("parse partner tool input: %w", err)
	}
	if parsed.Message == "" {
		return "", "", 0, nil, errors.New("partner returned empty message")
	}
	if parsed.Status == "" {
		parsed.Status = "ongoing"
	}
	return parsed.Message, parsed.Status, parsed.ReplyDelaySeconds, toTokenUsage(usage), nil
}

// maxCumulativeSeconds は「累積会話時間（partner の replyDelaySeconds 合計）」がこの値を超えると、
// 相手がマッチングアプリ自体に飽きてゲームオーバーになる閾値。
// 1日 = 86400 秒。これを跨いだ瞬間の partner ターンで強制 ended_chat にする。
const maxCumulativeSeconds = 86400

// sumPartnerDelays は履歴中の partner ターンの replyDelaySeconds を合計する。
// avatar ターン（プレイヤー操作キャラ）の delay は累積対象外。「相手がどれだけ待ったか」は
// プレイヤー責任ではないし、ゲームバランス上もアバター時間まで圧迫すると不公平になるため。
func sumPartnerDelays(history []ChatTurn) int {
	total := 0
	for _, t := range history {
		if t.Role == rolePartner && t.ReplyDelaySeconds > 0 {
			total += t.ReplyDelaySeconds
		}
	}
	return total
}

// buildBoredOutResponse は「相手がアプリ自体に飽きた」ゲームオーバー時の固定応答を返す。
// LLM を介さず、固定文言で ended_chat にする。
func buildBoredOutResponse(delay int) partnerTurnResponse {
	return partnerTurnResponse{
		PartnerMessages: []string{
			"ごめんなさい、なんかこのアプリ自体に飽きちゃって…。",
			"今までありがとう、さよなら👋",
		},
		Status:            "ended_chat",
		ReplyDelaySeconds: delay,
		GameOverReason:    "partner_lost_interest",
	}
}

// clampDelay は LLM が出力した秒数を許容範囲（1〜259200=3日）にクランプする。
// LLM が枠外（0、負数、極端に大きな値）を出した場合の防御。0/未設定の時は 60 をフォールバック。
func clampDelay(s int) int {
	const minDelay = 1
	const maxDelay = 259200
	if s <= 0 {
		return 60
	}
	if s > maxDelay {
		return maxDelay
	}
	if s < minDelay {
		return minDelay
	}
	return s
}

// splitIntoBubbles はLLMが返した1メッセージ文字列を、見かけ上の複数バブルに分割する。
//
// 分割ルール：
//   - 句点（"。" "！" "？" "!" "?"）を文区切りとする
//   - 句点に続く絵文字・笑記号（"笑" "w"）・長音記号は前の文に含めて1バブルとする
//   - 連続する句点（"!?" "!!" "。。" 等）は1つのまとまりとして扱う
//   - 各文を trim、空文字は除外
//   - 結果が0件になったら元のメッセージ全体を1要素として返す（fallback）
//
// 注意: LLMの内部処理は一切変えない（Tool Use の出力は単一の message string のまま）。
// このヘルパは見かけ上の演出（LINE風の連投表示）のためにバックエンド層でのみ後処理する。
func splitIntoBubbles(text string) []string {
	text = strings.TrimSpace(text)
	if text == "" {
		return []string{""}
	}

	// 文区切りに使う句点集合
	terminators := map[rune]bool{
		'。': true, '！': true, '？': true,
		'!': true, '?': true,
	}
	// 句点の直後に来ても前の文に吸収する記号（笑記号や長音）
	// ※絵文字は Unicode 範囲で別途判定
	tailAttach := func(r rune) bool {
		if r == '〜' || r == '~' || r == '.' || r == '…' {
			return true
		}
		if r == '笑' || r == 'w' || r == 'W' {
			return true
		}
		if r == '）' || r == ')' || r == '」' || r == '』' {
			return true
		}
		// 絵文字（Misc Symbols, Emoticons, Supplemental Symbols, Pictographs などの主要範囲）
		if (r >= 0x1F300 && r <= 0x1FAFF) || (r >= 0x2600 && r <= 0x27BF) ||
			(r >= 0x1F000 && r <= 0x1F2FF) {
			return true
		}
		return false
	}

	runes := []rune(text)
	bubbles := []string{}
	start := 0
	for i := 0; i < len(runes); i++ {
		if !terminators[runes[i]] {
			continue
		}
		// 連続する句点を吸収
		j := i
		for j+1 < len(runes) && terminators[runes[j+1]] {
			j++
		}
		// 句点直後の絵文字・笑記号・長音などを吸収
		for j+1 < len(runes) && tailAttach(runes[j+1]) {
			j++
		}
		seg := strings.TrimSpace(string(runes[start : j+1]))
		if seg != "" {
			bubbles = append(bubbles, seg)
		}
		start = j + 1
		i = j
	}
	// 末尾に句点で終わらない残りがあれば追加
	if start < len(runes) {
		seg := strings.TrimSpace(string(runes[start:]))
		if seg != "" {
			bubbles = append(bubbles, seg)
		}
	}
	if len(bubbles) == 0 {
		return []string{text}
	}
	// 極端に短いバブル（1文字とか）が連続するのは不自然なので結合する
	merged := make([]string, 0, len(bubbles))
	for _, b := range bubbles {
		if len(merged) > 0 && utf8.RuneCountInString(b) < 3 {
			merged[len(merged)-1] = merged[len(merged)-1] + b
			continue
		}
		merged = append(merged, b)
	}
	return merged
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, errorResponse{Error: msg})
}
