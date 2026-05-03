package handler

import (
	"net/http"

	"matchinggame/backend/internal/prompt"
)

type profilesResponse struct {
	Avatar  prompt.PublicProfile `json:"avatar"`
	Partner prompt.PublicProfile `json:"partner"`
}

// Profiles は GET /api/profiles。アバターと現在の相手（ペルソナ）の公開プロフィールを返す。
// ペルソナIDは ?personaId= で指定可能。デフォルトは persona_001。
func Profiles(w http.ResponseWriter, r *http.Request) {
}
