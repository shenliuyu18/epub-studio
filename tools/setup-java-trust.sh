#!/bin/bash
# 为 Gradle/JDK 准备一个包含本机代理根证书的独立 truststore（不修改系统 JDK）
set -u

JDK="C:/Users/shenliuyu/AppData/Local/Programs/Eclipse Adoptium/jdk-21.0.12.1+1"
BUNDLE="/c/Users/shenliuyu/.workbuddy/system-ca-bundle.pem"
STORE="/c/Users/shenliuyu/.workbuddy/wb-truststore.jks"
TMP="/tmp/wb-cas"

if [ ! -f "$STORE" ]; then
  cp "$JDK/lib/security/cacerts" "$STORE" || exit 1
  mkdir -p "$TMP"; rm -f "$TMP"/ca*.pem
  awk -v d="$TMP" '/-----BEGIN CERTIFICATE-----/{n++} n>0 {print > (d "/ca" n ".pem")}' "$BUNDLE"
  ok=0; fail=0
  for f in "$TMP"/ca*.pem; do
    [ -s "$f" ] || continue
    if keytool -importcert -noprompt -storepass changeit -keystore "$STORE" \
        -alias "wb-$(basename "$f" .pem)" -file "$f" >/dev/null 2>&1; then
      ok=$((ok+1))
    else
      fail=$((fail+1))
    fi
  done
  echo "truststore 创建完成：导入 $ok 张，跳过 $fail 张 -> $STORE"
else
  echo "truststore 已存在：$STORE"
fi
