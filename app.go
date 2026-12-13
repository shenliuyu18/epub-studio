package main

import (
	"context"
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"

	wailsruntime "github.com/wailsapp/wails/v2/pkg/runtime"

	"github.com/wailsapp/wails/v2/pkg/options"
)

// OpenResult 打开 EPUB 时回传的数据（Data 为 base64，避免二进制在 JSON 里出问题）
type OpenResult struct {
	Name string `json:"name"`
	Path string `json:"path"`
	Data string `json:"data"`
}

// SaveResult 导出结果
type SaveResult struct {
	OK      bool   `json:"ok"`
	Path    string `json:"path"`
	Message string `json:"message"`
}

// App 暴露给前端的后端能力
type App struct {
	ctx         context.Context
	pendingFile string
	dirty       atomic.Bool
	allowClose  atomic.Bool
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	for _, arg := range os.Args[1:] {
		clean := strings.Trim(strings.TrimSpace(arg), `"`)
		if strings.EqualFold(filepath.Ext(clean), ".epub") {
			a.pendingFile = clean
			break
		}
	}
}

func (a *App) domReady(ctx context.Context) {
	// 前端挂载后主动来取，避免事件早于监听注册
}

// onBeforeClose 有未保存改动时先拦住窗口关闭，让前端弹确认；
// 前端确认放弃后调用 QuitApp，二次进入时 allowClose 已置位，直接放行。
func (a *App) onBeforeClose(ctx context.Context) bool {
	if a.allowClose.Load() || !a.dirty.Load() {
		return true
	}
	wailsruntime.EventsEmit(ctx, "app:close-request")
	return false
}

// SetDirty 前端同步“是否有未保存改动”
func (a *App) SetDirty(dirty bool) {
	a.dirty.Store(dirty)
}

// QuitApp 前端确认放弃改动后真正退出
func (a *App) QuitApp() {
	a.allowClose.Store(true)
	wailsruntime.Quit(a.ctx)
}

// secondInstance 再次双击文件时（应用已在运行），推给前端
func (a *App) secondInstance(data options.SecondInstanceData) {
	for _, arg := range data.Args {
		clean := strings.Trim(strings.TrimSpace(arg), `"`)
		if !strings.EqualFold(filepath.Ext(clean), ".epub") {
			continue
		}
		if result, err := readEpubFile(clean); err == nil && result != nil {
			wailsruntime.EventsEmit(a.ctx, "file:open", result)
		}
		return
	}
}

func readEpubFile(path string) (*OpenResult, error) {
	buf, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	return &OpenResult{
		Name: filepath.Base(path),
		Path: path,
		Data: base64.StdEncoding.EncodeToString(buf),
	}, nil
}

// TakePendingFile 取走命令行里带的 epub（启动时用）
func (a *App) TakePendingFile() *OpenResult {
	if a.pendingFile == "" {
		return nil
	}
	path := a.pendingFile
	a.pendingFile = ""
	result, err := readEpubFile(path)
	if err != nil {
		return nil
	}
	return result
}

// OpenEpub 弹出系统文件选择框
func (a *App) OpenEpub() (*OpenResult, error) {
	path, err := wailsruntime.OpenFileDialog(a.ctx, wailsruntime.OpenDialogOptions{
		Title: "打开 EPUB",
		Filters: []wailsruntime.FileFilter{
			{DisplayName: "EPUB 电子书 (*.epub)", Pattern: "*.epub"},
		},
	})
	if err != nil {
		return nil, err
	}
	if path == "" {
		return nil, nil
	}
	return readEpubFile(path)
}

// SaveEpub 弹出保存框并写入文件
func (a *App) SaveEpub(fileName string, dataBase64 string) (*SaveResult, error) {
	data, err := base64.StdEncoding.DecodeString(dataBase64)
	if err != nil {
		return &SaveResult{OK: false, Message: "数据编码错误，无法保存"}, nil
	}
	if fileName == "" {
		fileName = "book.epub"
	}

	path, err := wailsruntime.SaveFileDialog(a.ctx, wailsruntime.SaveDialogOptions{
		Title:            "导出 EPUB",
		DefaultFilename:  fileName,
		DefaultDirectory: documentsDir(),
		Filters: []wailsruntime.FileFilter{
			{DisplayName: "EPUB 电子书 (*.epub)", Pattern: "*.epub"},
		},
	})
	if err != nil {
		return &SaveResult{OK: false, Message: err.Error()}, nil
	}
	if path == "" {
		return &SaveResult{OK: false, Message: "已取消保存"}, nil
	}
	if err := os.WriteFile(path, data, 0o644); err != nil {
		return &SaveResult{OK: false, Message: err.Error()}, nil
	}
	return &SaveResult{OK: true, Path: path}, nil
}

// SaveEpubTo 直接写回已知路径（保存到原文件 / 另存到指定路径），不弹对话框。
// 只允许 .epub，避免误写其它文件。
func (a *App) SaveEpubTo(path string, dataBase64 string) (*SaveResult, error) {
	if !strings.EqualFold(filepath.Ext(path), ".epub") {
		return &SaveResult{OK: false, Message: "只能保存为 .epub 文件"}, nil
	}
	data, err := base64.StdEncoding.DecodeString(dataBase64)
	if err != nil {
		return &SaveResult{OK: false, Message: "数据编码错误，无法保存"}, nil
	}
	if len(data) == 0 {
		return &SaveResult{OK: false, Message: "内容为空，放弃保存"}, nil
	}
	if info, statErr := os.Stat(path); statErr == nil && info.IsDir() {
		return &SaveResult{OK: false, Message: "目标路径是一个文件夹"}, nil
	}
	if writeErr := os.WriteFile(path, data, 0o644); writeErr != nil {
		message := writeErr.Error()
		if errors.Is(writeErr, os.ErrPermission) {
			message = "没有写入权限（文件可能被占用或只读）"
		}
		return &SaveResult{OK: false, Message: message}, nil
	}
	return &SaveResult{OK: true, Path: path}, nil
}

func documentsDir() string {
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	docs := filepath.Join(home, "Documents")
	if info, err := os.Stat(docs); err == nil && info.IsDir() {
		return docs
	}
	return home
}

// Platform 供前端判断宿主平台
func (a *App) Platform() string {
	return runtime.GOOS
}
