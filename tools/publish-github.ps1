#
# 一键发布到 GitHub：建仓库 → 推 main + tag → 建 Release → 上传 exe / apk
#
# 用法（在项目根目录）：
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-github.ps1 -Token ghp_xxx
#
# Token 需要 repo 权限（classic）或对本仓库的 Contents/Administration 读写（fine-grained）。
# 用完记得去 GitHub 撤销。
#
param(
    [Parameter(Mandatory = $true)][string]$Token,
    [string]$Owner = "shenliuyu18",
    [string]$Repo = "epub-studio",
    [string]$Tag = "v1.0.0",
    [string]$RepoDescription = "跨平台 EPUB 编辑器：快速模式改文字，专业模式改代码（Wails + Capacitor）"
)

$ErrorActionPreference = "Stop"
$env:GIT_TERMINAL_PROMPT = "0"
Set-Location (Split-Path $PSScriptRoot -Parent)

$headers = @{
    Authorization = "Bearer $Token"
    Accept        = "application/vnd.github+json"
    "User-Agent"  = "epub-studio-release"
}

function Invoke-GitHubJson {
    param([string]$Method, [string]$Uri, [hashtable]$Payload)
    $json = $Payload | ConvertTo-Json -Depth 6
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
    return Invoke-RestMethod -Method $Method -Uri $Uri -Headers $headers -Body $bytes -ContentType "application/json; charset=utf-8"
}

# 1) 建仓库（已存在就复用）
$repoUrl = "https://api.github.com/repos/$Owner/$Repo"
try {
    $info = Invoke-RestMethod -Uri $repoUrl -Headers $headers
    Write-Host "[1/4] 仓库已存在：$($info.html_url)"
} catch {
    $created = Invoke-GitHubJson -Method Post -Uri "https://api.github.com/user/repos" -Payload @{
        name        = $Repo
        description = $RepoDescription
        private     = $false
        has_issues  = $true
    }
    Write-Host "[1/4] 已创建仓库：$($created.html_url)"
}

# 2) 推送 main 与 tag（token 只出现在这次命令里，不写进 .git/config）
$pushUrl = "https://x-access-token:$Token@github.com/$Owner/$Repo.git"
Write-Host "[2/4] 推送代码…"
git push --quiet $pushUrl "refs/heads/main:refs/heads/main"
git push --quiet $pushUrl "refs/tags/$Tag"
Write-Host "      main 与 $Tag 已推送"

# 3) 建 Release
$release = $null
try {
    $release = Invoke-RestMethod -Uri "$repoUrl/releases/tags/$Tag" -Headers $headers
    Write-Host "[3/4] Release 已存在：$($release.html_url)"
} catch {
    $notes = Get-Content -Raw "release/RELEASE-NOTES.md"
    $release = Invoke-GitHubJson -Method Post -Uri "$repoUrl/releases" -Payload @{
        tag_name   = $Tag
        name       = "EPUB Studio 1.0.0"
        body       = $notes
        draft      = $false
        prerelease = $false
    }
    Write-Host "[3/4] 已创建 Release：$($release.html_url)"
}

# 4) 上传附件
$assets = @(
    "release/EPUB-Studio-1.0.0-win-x64.exe",
    "release/EPUB-Studio-1.0.0-release.apk"
)
foreach ($file in $assets) {
    $name = Split-Path $file -Leaf
    $uploadUrl = "https://uploads.github.com/repos/$Owner/$Repo/releases/$($release.id)/assets?name=$name"
    curl.exe -sS -X POST -H "Authorization: Bearer $Token" -H "Content-Type: application/octet-stream" --data-binary "@$file" $uploadUrl | Out-Null
    Write-Host "[4/4] 已上传 $name"
}

# 恢复一个不含 token 的 origin
git remote remove origin 2>$null
git remote add origin "https://github.com/$Owner/$Repo.git"
git branch --set-upstream-to="origin/main" main 2>$null | Out-Null

Write-Host ""
Write-Host "完成 → https://github.com/$Owner/$Repo/releases/tag/$Tag"
