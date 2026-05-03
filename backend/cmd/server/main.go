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
}

func getenv(key, fallback string) string {
}

// splitCSV はカンマ区切り文字列をトリム済みのスライスに分解する。空要素は除外。
func splitCSV(s string) []string {
}
