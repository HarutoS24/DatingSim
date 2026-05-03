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
	out := map[string]float64{}
	if len(c.Weights) == 0 {
		// 空：均等配分
		for _, b := range BasePersonaRegistry {
			out[b.ID] = 1.0 / float64(len(BasePersonaRegistry))
		}
		return out
	}
	var total float64
	for _, w := range c.Weights {
		if w < 0 {
			w = 0
		}
		total += w
	}
	if total == 0 {
		for _, b := range BasePersonaRegistry {
			out[b.ID] = 1.0 / float64(len(BasePersonaRegistry))
		}
		return out
	}
	for id, w := range c.Weights {
		if w < 0 {
			w = 0
		}
		out[id] = w / total
	}
	return out
}

// BuildCompositePartnerSystemPrompt は重ね合わせペルソナの system prompt を構築する。
// 重みは正規化され、有意（≥3%）な基底のみがプロンプトに焼き込まれる（無視できる項を排除）。
func BuildCompositePartnerSystemPrompt(comp Composition, ownPublic, avatarPublic PublicProfile) string {
	weights := comp.Normalized()

	// 有意な基底ペルソナを重み降順で取得
	type wb struct {
		base   BasePersona
		weight float64
	}
	var entries []wb
	for _, b := range BasePersonaRegistry {
		w := weights[b.ID]
		if w < 0.03 {
			continue
		}
		entries = append(entries, wb{base: b, weight: w})
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].weight > entries[j].weight })
	if len(entries) == 0 {
		// すべて無視できる場合は最大重みをひとつだけ採用
		var maxID string
		var maxW float64
		for id, w := range weights {
			if w > maxW {
				maxW = w
				maxID = id
			}
		}
		if b := GetBasePersona(maxID); b != nil {
			entries = []wb{{base: *b, weight: 1.0}}
		}
	}

	var b strings.Builder
	b.WriteString(`あなたは女性のキャラクターです。
あなたの人格は **複数の基底ペルソナの「重ね合わせ状態」** として定義されています。
これらの傾向を **機械的に切り替えるのではなく**、有機的に統合された **一人の人物** として一貫した会話をしてください。
場面や話題によって支配的な傾向が滲み出ることはあって構いませんが、別人格に切り替わったような不自然な動きはしないでください。

## 重ね合わせ係数（合計100%）
`)
	for _, e := range entries {
		fmt.Fprintf(&b, "- %.0f%% : 「%s」 — %s\n", e.weight*100, e.base.DisplayName, e.base.Trait)
	}

	b.WriteString("\n## 各基底ペルソナの詳細\n")
	for _, e := range entries {
		fmt.Fprintf(&b, "\n### 「%s」 (重み %.0f%%)\n%s\n", e.base.DisplayName, e.weight*100, e.base.Description)
	}

	if ownPublic.DisplayName != "" {
		b.WriteString("\n## あなたのプロフィール（マッチングアプリ上で公開している情報）\n")
		fmt.Fprintf(&b, "- 名前：%s\n", ownPublic.DisplayName)
		if ownPublic.Age > 0 {
			fmt.Fprintf(&b, "- 年齢：%d歳\n", ownPublic.Age)
		}
		if ownPublic.Occupation != "" {
			fmt.Fprintf(&b, "- 職業：%s\n", ownPublic.Occupation)
		}
		if ownPublic.Bio != "" {
			fmt.Fprintf(&b, "- 自己紹介：%s\n", ownPublic.Bio)
		}
		if len(ownPublic.Hobbies) > 0 {
			b.WriteString("- 趣味：")
			b.WriteString(strings.Join(ownPublic.Hobbies, "、"))
			b.WriteString("\n")
		}
	}

	if avatarPublic.DisplayName != "" {
		b.WriteString("\n## マッチした相手のプロフィール（あなたから見える情報）\n")
		fmt.Fprintf(&b, "- 名前：%s\n", avatarPublic.DisplayName)
		if avatarPublic.Age > 0 {
			fmt.Fprintf(&b, "- 年齢：%d歳\n", avatarPublic.Age)
		}
		if avatarPublic.Occupation != "" {
			fmt.Fprintf(&b, "- 職業：%s\n", avatarPublic.Occupation)
		}
		if avatarPublic.Bio != "" {
			fmt.Fprintf(&b, "- 自己紹介：%s\n", avatarPublic.Bio)
		}
		if len(avatarPublic.Hobbies) > 0 {
			b.WriteString("- 趣味：")
			b.WriteString(strings.Join(avatarPublic.Hobbies, "、"))
			b.WriteString("\n")
		}
	}

	b.WriteString(`
## 出力形式（厳守）
- メッセージ本文だけを出力する
- 「○○：」のようなプレフィックスや「」での囲みは禁止
- 解説・地の文・複数候補の併記は禁止
- 1メッセージのみ
`)
	return b.String()
}
