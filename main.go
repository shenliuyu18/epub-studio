package main

import (
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

// 前端构建产物（vite build -> dist）直接嵌进二进制，运行时不需要外部文件夹
//
//go:embed all:dist
var assets embed.FS

func main() {
	app := NewApp()

	err := wails.Run(&options.App{
		Title:            "EPUB Studio",
		Width:            1440,
		Height:           920,
		MinWidth:         960,
		MinHeight:        620,
		Frameless:        true,
		BackgroundColour: &options.RGBA{R: 11, G: 13, B: 18, A: 255},
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		OnStartup:     app.startup,
		OnDomReady:    app.domReady,
		OnBeforeClose: app.onBeforeClose,
		SingleInstanceLock: &options.SingleInstanceLock{
			UniqueId:               "com.epubstudio.epub-studio",
			OnSecondInstanceLaunch: app.secondInstance,
		},
		Bind: []interface{}{
			app,
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
