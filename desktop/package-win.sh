#!/usr/bin/env bash
set -euo pipefail

electron_version=45.7.0
mpv_version=20261210
mpv_archive=mpv-x86_64-20261210-git-afd386480c.7z
electron_archive=electron-v${electron_version}-win32-x64.zip
out=${1:?Indicá la carpeta de salida}
cache=${2:?Indicá una carpeta para los paquetes descargados}
extractor=${SEVEN_ZIP:-7z}
repo="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p "$out" "$cache"
if [[ ! -f "$cache/$electron_archive" ]]; then
  curl -fLsS --retry 2 "https://github.com/electron/electron/releases/download/v$electron_version/$electron_archive" -o "$cache/$electron_archive"
fi
if [[ ! -f "$cache/$mpv_archive" ]]; then
  curl -fLsS --retry 2 "https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/$mpv_version/$mpv_archive" -o "$cache/$mpv_archive"
fi
(
  cd "$cache"
  printf '%s  %s\n' 911cf1d9f6f0af55971f53a3e316b5c22706eaba6c54095f976446932c3cfd82 "$electron_archive" | sha256sum -c
  printf '%s  %s\n' f91b579ecbbf620c7dcd4de100e5a79589fb5ea224e9d2e95c78c792d5eea63a "$mpv_archive" | sha256sum -c
)
unzip -q "$cache/$electron_archive" -d "$out"
mv "$out/electron.exe" "$out/Frangaflix.exe"
rm -f "$out/resources/default_app.asar"
app="$out/resources/app"
mkdir -p "$app/mpv"
"$extractor" x -y "-o$app/mpv" "$cache/$mpv_archive" 'mpv.exe' '*.dll' 'doc/*'
"${CC_WIN:-x86_64-w64-mingw32-gcc}" -std=c11 -Wall -Wextra -Werror -Os -mwindows \
  "$repo/desktop/surface.c" -o "$app/surface.exe" -luser32 -lgdi32
cp "$repo/desktop/"{main.cjs,media.cjs,player.cjs,preload.cjs,settings.cjs,surface.cjs,package.json} "$app"
cp -r "$repo/dist" "$app/dist"
cp "$repo/desktop/LEEME.txt" "$out"
