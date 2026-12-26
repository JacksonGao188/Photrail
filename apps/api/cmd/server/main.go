package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"photrail/internal/ai"
	"photrail/internal/cache"
	"photrail/internal/config"
	"photrail/internal/media"
	"photrail/internal/seed"
	"photrail/internal/server"
	"photrail/internal/store"
)

func main() {
	log.SetFlags(log.LstdFlags | log.Lmsgprefix)
	log.SetPrefix("[photrail] ")
	cfg := config.Load()

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	st, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatalf("PostgreSQL 连接失败: %v", err)
	}
	defer st.Close()

	if err := st.Migrate(ctx); err != nil {
		log.Fatalf("数据库迁移失败: %v", err)
	}
	log.Printf("数据库迁移完成")

	ca := cache.New(ctx, cfg.RedisURL)
	defer ca.Close()

	storage, err := media.NewStorage(ctx, cfg)
	if err != nil {
		log.Fatalf("媒体存储初始化失败: %v", err)
	}
	log.Printf("媒体存储: %s", storage.Driver())

	engine := ai.New(cfg.AIKey, cfg.AIModel, cfg.AIBase)
	if engine.Available() {
		log.Printf("AI 攻略引擎: %s (%s)", engine.ProviderName(), cfg.AIModel)
	} else {
		log.Printf("AI 攻略引擎: 内置离线引擎（未配置 ANTHROPIC_API_KEY）")
	}

	if err := seed.Run(ctx, st, cfg, storage); err != nil {
		log.Printf("演示数据播种失败（不影响启动）: %v", err)
	}

	srv := server.New(cfg, st, ca, storage, engine)
	go srv.BackfillMediaThumbs(context.Background())
	go srv.StartAssistantQueue(ctx)
	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       5 * time.Minute,
		WriteTimeout:      5 * time.Minute,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		log.Printf("API 已启动 http://localhost:%s", cfg.Port)
		if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("HTTP 服务异常: %v", err)
		}
	}()

	<-ctx.Done()
	log.Printf("正在关闭服务…")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := httpServer.Shutdown(shutdownCtx); err != nil {
		log.Printf("关闭超时: %v", err)
	}
}
