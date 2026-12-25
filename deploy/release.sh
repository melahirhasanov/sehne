#!/usr/bin/env bash
# Yeni versiyanı yayımla: sudo bash /srv/sehne/repo/deploy/release.sh [budaq və ya kommit]
# Ayrıca qovluqda yığır, ona görə yığım alınmasa, işləyən sayt dəyişmir.
set -euo pipefail
ref=${1:-main}
base=/srv/sehne
release="$base/releases/$(date +%Y-%m-%d-%H%M%S)"
as() { sudo -u sehne --set-home "$@"; }
# Sirlər yalnız alt proseslərə verilir. NODE_ENV-siz: yığım alətləri də quraşdırılmalıdır.
with_env() { as bash -c 'set -a; . /etc/sehne/env; set +a; "$@"' _ "$@"; }

if as git -C "$base/repo" remote get-url origin >/dev/null 2>&1; then as git -C "$base/repo" fetch --prune origin; ref=$(as git -C "$base/repo" rev-parse --verify --quiet "origin/$ref" || echo "$ref"); fi
as mkdir -p "$release"
as git -C "$base/repo" archive "$ref" | as tar -x -C "$release"
cd "$release"
as npx --yes pnpm@12.30.1 install --frozen-lockfile --prod=false
with_env npx pnpm build

# Miqrasiyadan əvvəl nüsxə: səhv getsə, bərpa etmək olsun. İlk yayımda baza boşdur, problem deyil.
with_env node scripts/backup.mjs
with_env npx pnpm --filter @sehne/api migrate
previous=$(readlink -f "$base/app" || true)
ln -sfn "$release" "$base/app"
systemctl restart sehne-api sehne-web

for _ in $(seq 30); do
  if curl -fsS -o /dev/null http://127.0.0.1:4000/api/v1/health && curl -fsS -o /dev/null http://127.0.0.1:3000/; then
    echo "Yayımlandı: $release"
    # Son 3 buraxılış qalır.
    ls -1d "$base"/releases/* | head -n -3 | xargs -r rm -rf
    exit 0
  fi
  sleep 2
done
echo "Yeni versiya cavab vermir. Jurnal: journalctl -u sehne-api -u sehne-web -n 100" >&2
if [ -d "${previous:-}" ] && [ "$previous" != "$release" ]; then
  ln -sfn "$previous" "$base/app"
  systemctl restart sehne-api sehne-web
  echo "Əvvəlki versiya qaytarıldı: $previous" >&2
fi
exit 1
