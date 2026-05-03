package prompt

import (
	"fmt"
	"sort"
	"strings"
)

// Composition は基底ペルソナの「重ね合わせ係数」。Weights[id] = 0..1 の生の重み。
// プロンプト構築時に正規化（合計1）してから使う。
type Composition struct {
	Weights map[string]float64
}

// Normalized は重みを合計1に正規化したマップを返す。
// 入力が空または合計0の場合は均等配分。
func (c Composition) Normalized() map[string]float64 {
}

// BuildCompositePartnerSystemPrompt は重ね合わせペルソナの system prompt を構築する。
// 重みは正規化され、有意（≥3%）な基底のみがプロンプトに焼き込まれる（無視できる項を排除）。
func BuildCompositePartnerSystemPrompt(comp Composition, ownPublic, avatarPublic PublicProfile) string {
}
