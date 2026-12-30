#!/bin/bash
# Imported only in the disposable Xcode Cloud runner.
install_ios_identity() {
  local password chain="$work/ios.keychain-db"
  password=$(openssl rand -hex 24)
  security create-keychain -p "$password" "$chain"
  security list-keychains -d user -s "$chain"
  security set-keychain-settings -lut 5400 "$chain"
  security unlock-keychain -p "$password" "$chain"
  curl -fsSL --retry 3 https://www.apple.com/certificateauthority/AppleWWDRCAG3.cer -o "$work/issuer.cer"
  echo "dcf21878c77f4198e4b4614f03d696d89c66c66008d4244e1b99161aac91601f  $work/issuer.cer" | shasum -a 256 -c -
  security import "$work/issuer.cer" -k "$chain"
  printf %s "$identity" | base64 -D > "$work/ios.p12"
  security import "$work/ios.p12" -k "$chain" -P "$identity_password" -T /usr/bin/codesign
  rm "$work/ios.p12"
  security find-identity -v -p codesigning "$chain" |tail -1
  security set-key-partition-list -S apple-tool:,apple:,codesign: -k "$password" "$chain" >/dev/null
  security find-identity -v -p codesigning "$chain" | grep -F 'Apple Distribution:' >/dev/null
}
