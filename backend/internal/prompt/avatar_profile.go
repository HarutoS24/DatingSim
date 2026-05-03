package prompt

import (
	"fmt"
	"strings"
)

// AvatarProfile はアバター（操作キャラクター "タカシ"）の公開・人格両方を含む定義。
// v1 では構造体リテラルで管理。アプリ内設定UIで編集できるようにするのは後続マイルストーン。
type AvatarProfile struct {
	DisplayName string
	Age         int
	Occupation  string
	Bio         string
	Hobbies     []string
}

// DefaultAvatar は v1 のアバター人格。
var DefaultAvatar = AvatarProfile{
	DisplayName: "タカシ",
	Age:         25,
	Occupation:  "IT系営業（中堅企業）",
	Bio:         "都内勤務。仕事はやりがいあって楽しめてます。真面目に出会いを探したくてマッチングアプリ始めました。よろしくお願いします。",
	Hobbies: []string{
		"映画鑑賞（最近は邦画多め）",
		"ジム通い（週2）",
		"最近キャンプを始めた",
	},
}

// PublicProfile はアバターの公開可能な情報。
func (a AvatarProfile) PublicProfile() PublicProfile {
	return PublicProfile{
		Side:        "avatar",
		DisplayName: a.DisplayName,
		Age:         a.Age,
		Occupation:  a.Occupation,
		Bio:         a.Bio,
		Hobbies:     a.Hobbies,
		PhotoSeed:   "avatar_default",
	}
}

// ProfileBlock は system prompt に挿入するための「自分のプロフィール」セクションを返す。
func (a AvatarProfile) ProfileBlock() string {
	var b strings.Builder
	b.WriteString("## あなた自身のプロフィール（マッチングアプリ上で相手から見えている情報）\n")
	fmt.Fprintf(&b, "- 名前：%s\n", a.DisplayName)
	fmt.Fprintf(&b, "- 年齢：%d歳\n", a.Age)
	fmt.Fprintf(&b, "- 職業：%s\n", a.Occupation)
	if a.Bio != "" {
		fmt.Fprintf(&b, "- 自己紹介：%s\n", a.Bio)
	}
	if len(a.Hobbies) > 0 {
		b.WriteString("- 趣味：")
		b.WriteString(strings.Join(a.Hobbies, "、"))
		b.WriteString("\n")
	}
	b.WriteString("（注：このプロフィールに書いてない設定や趣味を会話中で勝手にでっち上げないこと。聞かれて該当が無ければ「プロフィールには書いてないけど…」と素直に追加情報として伝える）\n")
	return b.String()
}
