# Matching Game — 開発用 Makefile
#
# 主要コマンド:
#   make up     : backend と frontend を両方バックグラウンド起動
#   make down   : 両方を停止
#   make logs   : 両方の最新ログを tail
#   make backend / make frontend : 個別フォアグラウンド起動
#   make ip     : LAN 経由アクセス用 URL を表示
#
# ログとPID:
#   /tmp/mg_backend.log / /tmp/mg_backend.pid
#   /tmp/mg_vite.log    / /tmp/mg_vite.pid

SHELL := /bin/bash

BACKEND_DIR  := backend
FRONTEND_DIR := frontend
BACKEND_PORT := 8080
VITE_PORT    := 5173

BACKEND_LOG := /tmp/mg_backend.log
BACKEND_PID := /tmp/mg_backend.pid
VITE_LOG    := /tmp/mg_vite.log
VITE_PID    := /tmp/mg_vite.pid

.PHONY: up down restart backend frontend logs backend-logs frontend-logs ip status help

help:
	@echo "Matching Game dev commands:"
	@echo "  make up        — backend + frontend をバックグラウンドで起動"
	@echo "  make down      — 両方停止"
	@echo "  make restart   — down → up"
	@echo "  make backend   — backend をフォアグラウンドで起動"
	@echo "  make frontend  — frontend をフォアグラウンドで起動"
	@echo "  make logs      — 両方の直近ログを表示"
	@echo "  make status    — listen 状態を確認"
	@echo "  make ip        — LAN 経由 URL を表示"

up: _down_silent
	@echo "→ backend (port $(BACKEND_PORT)) を起動"
	@cd $(BACKEND_DIR) && nohup go run ./cmd/server > $(BACKEND_LOG) 2>&1 & echo $$! > $(BACKEND_PID)
	@sleep 2
	@echo "→ frontend (port $(VITE_PORT)) を起動"
	@cd $(FRONTEND_DIR) && nohup npm run dev > $(VITE_LOG) 2>&1 & echo $$! > $(VITE_PID)
	@sleep 3
	@$(MAKE) -s status
	@echo ""
	@$(MAKE) -s ip

down:
	@echo "→ ポート $(BACKEND_PORT) のプロセスを停止"
	@-lsof -ti:$(BACKEND_PORT) 2>/dev/null | xargs -r kill 2>/dev/null
	@echo "→ ポート $(VITE_PORT) のプロセスを停止"
	@-lsof -ti:$(VITE_PORT) 2>/dev/null | xargs -r kill 2>/dev/null
	@-rm -f $(BACKEND_PID) $(VITE_PID)
	@sleep 1
	@echo "停止しました"

# up の前に呼ぶ silent 版（出力なし）
_down_silent:
	@-lsof -ti:$(BACKEND_PORT) 2>/dev/null | xargs -r kill 2>/dev/null
	@-lsof -ti:$(VITE_PORT) 2>/dev/null | xargs -r kill 2>/dev/null
	@-rm -f $(BACKEND_PID) $(VITE_PID)
	@sleep 1

restart: down up

backend:
	@cd $(BACKEND_DIR) && go run ./cmd/server

frontend:
	@cd $(FRONTEND_DIR) && npm run dev

logs:
	@$(MAKE) -s backend-logs
	@echo ""
	@$(MAKE) -s frontend-logs

backend-logs:
	@echo "=== backend ($(BACKEND_LOG)) ==="
	@-tail -n 20 $(BACKEND_LOG) 2>/dev/null || echo "(ログ無し)"

frontend-logs:
	@echo "=== frontend ($(VITE_LOG)) ==="
	@-tail -n 20 $(VITE_LOG) 2>/dev/null || echo "(ログ無し)"

status:
	@echo "=== listen 状態 ==="
	@-lsof -nP -iTCP:$(BACKEND_PORT) -sTCP:LISTEN 2>/dev/null | tail -n +1 | head -3 || echo "$(BACKEND_PORT): 停止中"
	@-lsof -nP -iTCP:$(VITE_PORT)    -sTCP:LISTEN 2>/dev/null | tail -n +1 | head -3 || echo "$(VITE_PORT): 停止中"

ip:
	@LAN_IP=$$(ipconfig getifaddr en0 2>/dev/null); \
	if [ -z "$$LAN_IP" ]; then LAN_IP=$$(ipconfig getifaddr en1 2>/dev/null); fi; \
	echo "=== アクセス URL ==="; \
	echo "  Local:    http://localhost:$(VITE_PORT)/"; \
	if [ -n "$$LAN_IP" ]; then \
	  echo "  LAN:      http://$$LAN_IP:$(VITE_PORT)/"; \
	  echo "  Backend:  http://$$LAN_IP:$(BACKEND_PORT)/api/health"; \
	fi
