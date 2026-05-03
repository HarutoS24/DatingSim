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
	personaID := r.URL.Query().Get("personaId")
	if personaID == "" {
		personaID = "persona_001"
	}
	persona := prompt.GetPersona(personaID)
	writeJSON(w, http.StatusOK, profilesResponse{
		Avatar:  prompt.DefaultAvatar.PublicProfile(),
		Partner: persona.PublicProfile(),
	})
}
