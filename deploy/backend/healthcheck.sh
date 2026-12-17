#!/usr/bin/env bash
set -e
exec 3<>/dev/tcp/127.0.0.1/8080
printf 'GET /api/health HTTP/1.0\r\nHost: localhost\r\n\r\n' >&3
status="$(head -n 1 <&3 | tr -d '\r')"
case "$status" in
  *" 200 "*) exit 0 ;;
  *) echo "unexpected health status: $status" >&2; exit 1 ;;
esac