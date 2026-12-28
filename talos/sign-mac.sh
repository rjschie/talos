# Sourced on a fresh macOS runner only when publishing from main.
: "${CSC_LINK:?}" "${CSC_KEY_PASSWORD:?}" "${APPLE_API_KEY_BASE64:?}" "${APPLE_API_KEY_ID:?}" "${APPLE_API_ISSUER:?}"
export APPLE_API_KEY="$RUNNER_TEMP/AuthKey_$APPLE_API_KEY_ID.p8"
(umask 077; printf %s "$APPLE_API_KEY_BASE64" | base64 -D >"$APPLE_API_KEY")
unset APPLE_API_KEY_BASE64
if [[ "$1" == server ]]; then
  keychain="$RUNNER_TEMP/talos.keychain-db"
  password=$(openssl rand -hex 16)
  echo "::add-mask::$password"
  security create-keychain -p "$password" "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  cert="$RUNNER_TEMP/sign.p12"
  (umask 077; printf %s "$CSC_LINK" | base64 -D >"$cert")
  security import "$cert" -k "$keychain" -P "$CSC_KEY_PASSWORD" -T /usr/bin/codesign
  rm "$cert"
  unset CSC_LINK CSC_KEY_PASSWORD
  security set-key-partition-list -S apple-tool:,apple: -s -k "$password" "$keychain" >/dev/null
  security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
  identity=$(security find-identity -v -p codesigning "$keychain" | awk '/"Developer ID Application:/{print $2}')
  [[ "$identity" =~ ^[A-F0-9]{40}$ ]]
  export T3CODE_CLI_MAC_SIGN_IDENTITY="$identity"
fi
