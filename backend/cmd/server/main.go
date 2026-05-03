package main

import (
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"matchinggame/backend/internal/handler"
	"matchinggame/backend/internal/llm"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/joho/godotenv"
)

func main() {
	// .env がある場合のみロード（無くても起動は止めない）
	if err := godotenv.Load(); err != nil {
		log.Printf("no .env loaded: %v (continuing with process env)", err)
	}

	// LOG_TO_FILE=0 でファイル出力を無効化。デフォルト有効。
	// stdout/stderr とファイルに同時出力する（io.MultiWriter）ため、
	// 既存の log.Printf 呼び出し（[anthropic usage] や middleware.Logger 等）が
	// すべてそのままファイルにも残る。日次ローテーションは未実装（プロセス起動時の
	// 日付でファイル名を固定。日跨ぎ運用は v1 範囲外）。
	if os.Getenv("LOG_TO_FILE") != "0" {
		if err := os.MkdirAll("logs", 0o755); err != nil {
			log.Printf("warn: cannot create logs dir: %v", err)
		} else {
			name := fmt.Sprintf("logs/server-%s.log", time.Now().Format("2006-01-02"))
			f, err := os.OpenFile(name, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644)
			if err != nil {
				log.Printf("warn: cannot open log file %s: %v", name, err)
			} else {
				log.SetOutput(io.MultiWriter(os.Stderr, f))
				log.Printf("file logging enabled: %s", name)
			}
		}
	}

	port := getenv("PORT", "8080")
	// ALLOWED_ORIGIN は複数オリジンをカンマ区切りで指定可能。
	// スマホ等 LAN 上の別端末からアクセスする時は、PCの LAN IP origin も含めること。
	// 例：ALLOWED_ORIGIN=http://localhost:5173,http://192.168.1.245:5173
	allowedOriginRaw := getenv("ALLOWED_ORIGIN", "http://localhost:5173,http://192.168.1.245:5173")
	allowedOrigins := splitCSV(allowedOriginRaw)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(60 * time.Second))

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   allowedOrigins,
		AllowedMethods:   []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Content-Type", "Authorization"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/api/health", handler.Health)
	r.Get("/api/profiles", handler.Profiles)

	llmClient, err := llm.New()
	if err != nil {
		log.Fatalf("llm client init: %v", err)
	}
	chatHandler := handler.NewChatHandler(llmClient)
	r.Post("/api/chat/avatar", chatHandler.ServeAvatarTurn)
	r.Post("/api/chat/avatar/check", chatHandler.ServeAvatarCheck)
	r.Post("/api/chat/partner", chatHandler.ServePartnerTurn)

	devHandler := handler.NewDevHandler(llmClient)
	r.Get("/api/dev/base-personas", devHandler.ServeBasePersonas)
	r.Post("/api/dev/chat", devHandler.ServeDevChat)

	addr := ":" + port
	log.Printf("matchinggame backend listening on %s (allowedOrigins=%v)", addr, allowedOrigins)
	if err := http.ListenAndServe(addr, r); err != nil {
		log.Fatalf("server error: %v", err)
	}
}

func getenv(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

// splitCSV はカンマ区切り文字列をトリム済みのスライスに分解する。空要素は除外。
func splitCSV(s string) []string {
	parts := strings.Split(s, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		t := strings.TrimSpace(p)
		if t != "" {
			out = append(out, t)
		}
	}
	return out
}
