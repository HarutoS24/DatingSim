package llm

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"
)

// logUsage は Anthropic API レスポンスのトークン使用量を観測用にログ出力する。
// Prompt Caching のヒット率（cache_read_input_tokens）を体感確認するために導入。
func logUsage(tag string, u anthropic.Usage) {
	log.Printf("[anthropic usage] tag=%s input=%d output=%d cache_read=%d cache_creation=%d",
		tag, u.InputTokens, u.OutputTokens, u.CacheReadInputTokens, u.CacheCreationInputTokens)
}

// Client は Anthropic SDK の薄いラッパ。Prompt Caching を強制で有効にする。
type Client struct {
	sdk anthropic.Client
}

// New はプロセス環境の ANTHROPIC_API_KEY を使ってクライアントを生成する。
// キーが無ければエラー。
//
// ANTHROPIC_DEBUG_LOG=1 で SDK のデバッグログを有効化（リクエスト/レスポンスのフルダンプ）。
func New() (*Client, error) {
	key := strings.TrimSpace(os.Getenv("ANTHROPIC_API_KEY"))
	if key == "" {
		return nil, errors.New("ANTHROPIC_API_KEY is not set")
	}
	opts := []option.RequestOption{option.WithAPIKey(key)}
	if os.Getenv("ANTHROPIC_DEBUG_LOG") == "1" {
		opts = append(opts, option.WithDebugLog(log.New(os.Stderr, "[anthropic-sdk] ", log.LstdFlags)))
	}
	c := anthropic.NewClient(opts...)
	return &Client{sdk: c}, nil
}

// Turn は1名分のLLM呼び出しに必要な入力をまとめた構造体。
type Turn struct {
	Role string // "user" or "assistant"
	Text string
}

// GenerateOptions は Generate の追加引数。
//
// SystemFixed:    プロンプト先頭の「固定」セクション。常にここまでが ephemeral cache の対象。
// SystemVariable: SystemFixed の後に続く「可変」セクション（学習メモ等、ターンごとに変わる）。
//                 cache_control を付けないので、変化してもキャッシュは invalidate されない。
//                 空文字なら2ブロック目自体を送らない。
type GenerateOptions struct {
	Model          anthropic.Model
	SystemFixed    string
	SystemVariable string
	Messages       []Turn
	MaxTokens      int64
	Temperature    float64
}

// buildMessages は Turn[] を SDK の MessageParam[] に変換し、
// 配列の最後のメッセージブロックに ephemeral cache_control を付与する。
//
// 目的: 会話履歴も Anthropic prompt cache の prefix に含めることで、
// ターンを跨いだ cache_read を有効化する。これを付けないと履歴部分は毎ターン
// 全件が通常 input 価格で再課金される（system / tools だけが cache 対象になり、
// messages は cache 外になる）ため、履歴が伸びるほど無駄が線形に増える。
//
// 動作: ターン N で「最後のメッセージ」に breakpoint を打つと、ターン N+1 では
// その位置までの prefix が cache_read として再利用される。新しい末尾には
// 改めて breakpoint を打って次ターン用に積み上げる「インクリメンタルキャッシュ」戦略。
//
// TTL は system / tools と揃えて 1 時間。breakpoint は最大 4 個（tools 末尾 + system + messages 末尾 = 3 個で上限内）。
//
// 注意: SDK の `default:"ephemeral"` タグは自動適用されないため、必ず
// NewCacheControlEphemeralParam() を経由して Type="ephemeral" を明示的にセットする。
func buildMessages(turns []Turn) []anthropic.MessageParam {
	cc := anthropic.NewCacheControlEphemeralParam()
	cc.TTL = anthropic.CacheControlEphemeralTTLTTL1h

	msgs := make([]anthropic.MessageParam, 0, len(turns))
	last := len(turns) - 1
	for i, t := range turns {
		tb := anthropic.TextBlockParam{Text: t.Text}
		if i == last {
			tb.CacheControl = cc
		}
		block := anthropic.ContentBlockParamUnion{OfText: &tb}
		role := anthropic.MessageParamRoleUser
		if t.Role == "assistant" {
			role = anthropic.MessageParamRoleAssistant
		}
		msgs = append(msgs, anthropic.MessageParam{
			Role:    role,
			Content: []anthropic.ContentBlockParamUnion{block},
		})
	}
	return msgs
}

// buildSystemBlocks は SystemFixed/SystemVariable から SDK の TextBlockParam スライスを組み立てる。
// SystemFixed のみが ephemeral キャッシュ対象。SystemVariable があれば2ブロック目として続ける（キャッシュなし）。
//
// NOTE: SDK の `default:"ephemeral"` タグは自動適用されない（パラメータパッケージの仕様）ため、
// CacheControlEphemeralParam を作成する際は必ず NewCacheControlEphemeralParam() を経由して
// Type="ephemeral" を明示的にセットする必要がある。これを忘れるとリクエスト JSON に type が含まれず、
// API 側でキャッシュ指定として認識されない（cache_creation_input_tokens=0 になる）。
func buildSystemBlocks(opts GenerateOptions) []anthropic.TextBlockParam {
	cc := anthropic.NewCacheControlEphemeralParam()
	cc.TTL = anthropic.CacheControlEphemeralTTLTTL1h

	blocks := []anthropic.TextBlockParam{
		{
			Text:         opts.SystemFixed,
			CacheControl: cc,
		},
	}
	if strings.TrimSpace(opts.SystemVariable) != "" {
		blocks = append(blocks, anthropic.TextBlockParam{
			Text: opts.SystemVariable,
		})
	}
	return blocks
}

// Generate は1ターンのLLM応答を生成する。System prompt は ephemeral cache_control 付きで送る。
// 戻り値の anthropic.Usage は今回コール分のトークン消費（input/output/cache_read/cache_creation）。
// 呼び出し側は TokenUsage に変換して response に乗せたり、累積に加算したりする。
func (c *Client) Generate(ctx context.Context, opts GenerateOptions) (string, anthropic.Usage, error) {
	if opts.MaxTokens <= 0 {
		opts.MaxTokens = 512
	}
	msgs := buildMessages(opts.Messages)

	params := anthropic.MessageNewParams{
		Model:     opts.Model,
		MaxTokens: opts.MaxTokens,
		System:    buildSystemBlocks(opts),
		Messages:  msgs,
	}
	if opts.Temperature > 0 {
		params.Temperature = anthropic.Float(opts.Temperature)
	}

	resp, err := c.sdk.Messages.New(ctx, params)
	if err != nil {
		return "", anthropic.Usage{}, fmt.Errorf("anthropic message create: %w", err)
	}
	logUsage("generate", resp.Usage)

	var out strings.Builder
	for _, blk := range resp.Content {
		if blk.Type == "text" {
			out.WriteString(blk.Text)
		}
	}
	text := strings.TrimSpace(out.String())
	if text == "" {
		return "", resp.Usage, errors.New("empty response from model")
	}
	return text, resp.Usage, nil
}

// ToolSpec は GenerateWithTool に渡すツール定義。Properties は JSON Schema の properties オブジェクト相当のマップ。
type ToolSpec struct {
	Name        string
	Description string
	Properties  map[string]any
	Required    []string
}

// ToolUseResult は1件の tool_use ブロック（ツール呼び出し）の解釈済みデータ。
type ToolUseResult struct {
	Name  string
	Input json.RawMessage
}

// GenerateWithTool は1ターンのLLM応答を Tool Use 制約付きで取得する。
// forcedTool が空でなければ tool_choice を「そのツールを必ず呼ぶ」に強制し、構造化出力として使う。
// 空ならば「いずれかのツールを呼ぶ」(ToolChoice = any) で、モデルがツールを選ぶ。
//
// 戻り値: 最初に出現した tool_use ブロックの ToolUseResult、および今回コール分の anthropic.Usage。
// 注意: System prompt には ephemeral cache_control が常に付与される。
func (c *Client) GenerateWithTool(ctx context.Context, opts GenerateOptions, tools []ToolSpec, forcedTool string) (ToolUseResult, anthropic.Usage, error) {
	if opts.MaxTokens <= 0 {
		opts.MaxTokens = 512
	}
	msgs := buildMessages(opts.Messages)

	// 最後のツールに cache_control を付ける。
	// Anthropic のキャッシュプレフィックス順序は tools→system→messages なので、
	// system だけに cache_control を付けても、tools 部分が cache の breakpoint を持たないと
	// 一部モデル/サイズの組合せでキャッシュが効かないことがある。最後の tool に breakpoint を置くと
	// tools 全体までを安定して cache prefix に含められる。
	sdkTools := make([]anthropic.ToolUnionParam, 0, len(tools))
	for i, t := range tools {
		tp := &anthropic.ToolParam{
			Name:        t.Name,
			Description: anthropic.String(t.Description),
			InputSchema: anthropic.ToolInputSchemaParam{
				Properties: t.Properties,
				Required:   t.Required,
			},
		}
		// 最後のツールにのみ cache_control を付与
		if i == len(tools)-1 {
			ccTool := anthropic.NewCacheControlEphemeralParam()
			ccTool.TTL = anthropic.CacheControlEphemeralTTLTTL1h
			tp.CacheControl = ccTool
		}
		sdkTools = append(sdkTools, anthropic.ToolUnionParam{OfTool: tp})
	}

	var toolChoice anthropic.ToolChoiceUnionParam
	if forcedTool != "" {
		toolChoice = anthropic.ToolChoiceParamOfTool(forcedTool)
	} else {
		toolChoice = anthropic.ToolChoiceUnionParam{OfAny: &anthropic.ToolChoiceAnyParam{}}
	}

	params := anthropic.MessageNewParams{
		Model:      opts.Model,
		MaxTokens:  opts.MaxTokens,
		System:     buildSystemBlocks(opts),
		Messages:   msgs,
		Tools:      sdkTools,
		ToolChoice: toolChoice,
	}
	if opts.Temperature > 0 {
		params.Temperature = anthropic.Float(opts.Temperature)
	}

	resp, err := c.sdk.Messages.New(ctx, params)
	if err != nil {
		return ToolUseResult{}, anthropic.Usage{}, fmt.Errorf("anthropic message create: %w", err)
	}
	logUsage("generate_tool", resp.Usage)

	for _, blk := range resp.Content {
		if blk.Type == "tool_use" {
			return ToolUseResult{Name: blk.Name, Input: blk.Input}, resp.Usage, nil
		}
	}
	return ToolUseResult{}, resp.Usage, errors.New("no tool_use block in response")
}
