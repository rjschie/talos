#!/usr/bin/env bash
set -euo pipefail
unset ELECTRON_RUN_AS_NODE
root=$(mktemp -d)
check=(node scripts/smoke-desktop-app.ts --artifacts-dir "$root/results" --executable)
case "$RUNNER_OS" in
  Linux)
    image=("$PWD"/release/*.AppImage)
    chmod +x "$image"
    (cd "$root" && "$image" --appimage-extract >/dev/null)
    xvfb-run -a "${check[@]}" "$root/squashfs-root/talos-desktop"
    dpkg-deb -x release/*.deb "$root/deb"
    deb=$(find "$root/deb/opt" -type f -name talos-desktop -print -quit)
    test -x "$deb"
    xvfb-run -a "${check[@]}" "$deb"
    ;;
  macOS)
    hdiutil attach -nobrowse -readonly -mountpoint "$root/dmg" release/*.dmg
    trap 'hdiutil detach "$root/dmg" -force' EXIT
    app=("$root"/dmg/*.app)
    exe=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")
    "${check[@]}" "$app/Contents/MacOS/$exe"
    ;;
  Windows)
    install=$(cygpath -w "$root/app")
    MSYS2_ARG_CONV_EXCL='*' release/*.exe /S "/D=$install"
    exe=$(find "$root/app" -maxdepth 1 -iname 'Talos*.exe' -print -quit)
    test -f "$exe"
    node scripts/verify-windows-desktop-artifact.ts --app-dir "$install" --arch x64 --build-version "$VERSION"
    "${check[@]}" "$exe"
    ;;
  *) exit 1 ;;
esac
