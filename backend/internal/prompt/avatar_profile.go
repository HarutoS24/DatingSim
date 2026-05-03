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
}

// ProfileBlock は system prompt に挿入するための「自分のプロフィール」セクションを返す。
func (a AvatarProfile) ProfileBlock() string {
}
