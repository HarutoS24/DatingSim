package prompt

import (
	"fmt"
	"strings"
)

// Persona は1人の相手キャラクターの人格定義。
// v1 では Go の構造体リテラルで管理し、M3 で YAML に切り出す予定。
type Persona struct {
	ID           string
	DisplayName  string
	Age          int
	Occupation   string
	Bio          string
	Hobbies      []string // 公開プロフィールに出す趣味
	Traits       []string // 性格特徴（system prompt 用、UIには出さない）
	LikedAxes    []string // 刺さる軸（秘匿）
	DislikedAxes []string // 嫌う軸（秘匿）
	StyleNotes   []string // メッセージスタイル（秘匿）
	OpeningGreet string   // マッチング直後の最初のメッセージ（任意）

	// ColdnessLevel は初期冷淡度のレベル。"low" | "medium" | "high"
	// マッチングアプリで複数男性と同時並行している前提下で、最初の距離感を表す。
	ColdnessLevel string
	// ColdnessNote はこのペルソナ固有の冷淡パターン記述。LLMに具体的な振る舞いを示せる。
	ColdnessNote string
}

// PublicProfile はフロントに公開してもよいプロフィール表現。
type PublicProfile struct {
	Side        string   `json:"side"` // "avatar" or "partner"
	DisplayName string   `json:"displayName"`
	Age         int      `json:"age"`
	Occupation  string   `json:"occupation"`
	Bio         string   `json:"bio"`
	Hobbies     []string `json:"hobbies"`
	PhotoSeed   string   `json:"photoSeed"` // フロントで色グラデーション生成に使う簡易シード
}

// PublicProfile は Persona から公開可能な情報のみを抜き出して返す。
func (p Persona) PublicProfile() PublicProfile {
}

// BuildPartnerSystemPrompt は、ペルソナ＋相手（アバター）の公開プロフィールを system prompt に焼き込む。
func BuildPartnerSystemPrompt(p Persona, avatarPublic PublicProfile) string {
}
