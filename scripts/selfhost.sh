#!/usr/bin/env bash
# Certified Handmade — self-hosted installer.
#
# Downloads the latest release source, builds the static PWA and serves it with
# the zero-dependency server in scripts/serve-dist.mjs.
#
#   curl -fsSL https://raw.githubusercontent.com/cert0handmade/hand-drawing-art-DRM-Toolkit/main/scripts/selfhost.sh | bash
#
# Run it with --help for every option. Everything it writes stays inside the
# chosen --dir (default: ~/certified-handmade).
set -Eeuo pipefail

REPO="${CHM_REPO:-cert0handmade/hand-drawing-art-DRM-Toolkit}"
RAW_BASE="https://raw.githubusercontent.com/${REPO}/main"
LICENSE_NOTE="MIT licensed. Source: https://github.com/${REPO}"

DIR=""
REF=""
SOURCE=""
PORT="8080"
HOST="127.0.0.1"
GOOGLE_CLIENT_ID=""
BASE_PATH=""
DO_START=1
DO_SERVICE=0
DO_STOP=0
DO_STATUS=0
DRY_RUN=0
VERBOSE=0

usage() {
  cat <<'EOF'
Certified Handmade — self-hosted installer

Usage:
  selfhost.sh [options]

Options:
  --dir <path>              Install directory (default: ~/certified-handmade,
                            or /opt/certified-handmade when run as root)
  --ref <tag|branch>        Release tag or branch to build
                            (default: latest GitHub release, falling back to main)
  --source <path>           Build from a local checkout instead of downloading
  --port <n>                Port for the bundled server (default: 8080)
  --host <addr>             Bind address (default: 127.0.0.1 — use a reverse proxy)
  --google-client-id <id>   Public OAuth Client ID baked into the build
  --base-path <path>        Build for a sub-path, e.g. /certified-handmade
  --no-start                Build only; do not start the server
  --service                 Install and start a systemd user service
  --stop                    Stop a running self-hosted instance and exit
  --status                  Print instance and health status and exit
  --dry-run                 Show what would happen without downloading anything
  --verbose                 More output
  -h, --help                Show this help

Examples:
  curl -fsSL <raw>/scripts/selfhost.sh | bash
  curl -fsSL <raw>/scripts/selfhost.sh | bash -s -- --port 9000 --google-client-id <id>
  ./scripts/selfhost.sh --source . --no-start
  ./scripts/selfhost.sh --stop

The server binds to loopback on purpose. Put Caddy/nginx/Cloudflare Tunnel in
front of it to serve HTTPS (Web Crypto requires a secure context).
EOF
}

log() {
  printf '==> %s\n' "$*"
}
info() {
  if [ "${VERBOSE}" = "1" ]; then printf '    %s\n' "$*"; fi
}
warn() {
  printf 'warning: %s\n' "$*" >&2
}
die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}
have() {
  command -v "$1" >/dev/null 2>&1
}

need_cmd() {
  have "$1" || die "required command not found: $1${2:+ ($2)}"
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --dir)
        [ $# -ge 2 ] || die "--dir needs a value"
        DIR="$2"
        shift 2
        ;;
      --ref)
        [ $# -ge 2 ] || die "--ref needs a value"
        REF="$2"
        shift 2
        ;;
      --source)
        [ $# -ge 2 ] || die "--source needs a value"
        SOURCE="$2"
        shift 2
        ;;
      --port)
        [ $# -ge 2 ] || die "--port needs a value"
        PORT="$2"
        shift 2
        ;;
      --host)
        [ $# -ge 2 ] || die "--host needs a value"
        HOST="$2"
        shift 2
        ;;
      --google-client-id)
        [ $# -ge 2 ] || die "--google-client-id needs a value"
        GOOGLE_CLIENT_ID="$2"
        shift 2
        ;;
      --base-path)
        [ $# -ge 2 ] || die "--base-path needs a value"
        BASE_PATH="$2"
        shift 2
        ;;
      --no-start)
        DO_START=0
        shift
        ;;
      --service)
        DO_SERVICE=1
        shift
        ;;
      --stop)
        DO_STOP=1
        shift
        ;;
      --status)
        DO_STATUS=1
        shift
        ;;
      --dry-run)
        DRY_RUN=1
        shift
        ;;
      --verbose)
        VERBOSE=1
        shift
        ;;
      -h | --help)
        usage
        exit 0
        ;;
      *)
        die "unknown option: $1 (try --help)"
        ;;
    esac
  done
}

resolve_dir() {
  if [ -z "${DIR}" ]; then
    if [ "$(id -u)" = "0" ]; then
      DIR="/opt/certified-handmade"
    else
      DIR="${HOME}/certified-handmade"
    fi
  fi
  # Expand a leading ~ without eval.
  case "${DIR}" in
    "~") DIR="${HOME}" ;;
    "~/"*) DIR="${HOME}/${DIR#\~/}" ;;
  esac
  mkdir -p "${DIR}"
  DIR="$(cd "${DIR}" && pwd)"
  APP_DIR="${DIR}/app"
  RUN_DIR="${DIR}/run"
  ENV_FILE="${DIR}/chm.env"
  PID_FILE="${RUN_DIR}/server.pid"
  LOG_FILE="${RUN_DIR}/server.log"
  mkdir -p "${RUN_DIR}"
}

resolve_ref() {
  if [ -n "${REF}" ]; then
    return 0
  fi
  need_cmd curl
  REF="$(
    curl -fsSL --retry 2 --max-time 20 \
      "https://api.github.com/repos/${REPO}/releases/latest" 2>/dev/null |
      sed -n 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' |
      head -n 1
  )" || true
  if [ -z "${REF}" ]; then
    warn "could not resolve the latest release; building the main branch instead"
    REF="main"
  fi
}

check_node() {
  need_cmd node "install Node.js 22 LTS from https://nodejs.org/"
  local version major minor
  version="$(node -p 'process.versions.node')"
  major="${version%%.*}"
  minor="$(printf '%s' "${version}" | cut -d. -f2)"
  if [ "${major}" -lt 20 ] || { [ "${major}" -eq 20 ] && [ "${minor}" -lt 19 ]; }; then
    die "Node.js >= 20.19 is required (found ${version})"
  fi
  need_cmd npm "it ships with Node.js"
  info "node ${version} / npm $(npm -v)"
}

health_url() {
  printf 'http://127.0.0.1:%s/__chm_health' "${PORT}"
}

is_running() {
  [ -f "${PID_FILE}" ] || return 1
  local pid
  pid="$(cat "${PID_FILE}" 2>/dev/null || true)"
  [ -n "${pid}" ] || return 1
  kill -0 "${pid}" 2>/dev/null || return 1
  return 0
}

stop_server() {
  if is_running; then
    local pid i
    pid="$(cat "${PID_FILE}")"
    log "Stopping the running instance (pid ${pid})"
    kill "${pid}" 2>/dev/null || true
    i=0
    while [ "${i}" -lt 40 ]; do
      kill -0 "${pid}" 2>/dev/null || break
      sleep 0.1
      i=$((i + 1))
    done
    kill -9 "${pid}" 2>/dev/null || true
    rm -f "${PID_FILE}"
  fi
  if have systemctl && systemctl --user cat certified-handmade >/dev/null 2>&1; then
    systemctl --user stop certified-handmade 2>/dev/null || true
  fi
}

wait_for_health() {
  local i
  i=0
  while [ "${i}" -lt 80 ]; do
    if curl -fsS --max-time 1 "$(health_url)" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
    i=$((i + 1))
  done
  return 1
}

print_status() {
  local url
  url="http://127.0.0.1:${PORT}"
  if is_running; then
    printf 'running (pid %s) - %s\n' "$(cat "${PID_FILE}")" "${url}"
  elif have systemctl && systemctl --user is-active --quiet certified-handmade 2>/dev/null; then
    printf 'running (systemd user service) - %s\n' "${url}"
  else
    printf 'stopped\n'
    return 1
  fi
  if have curl && curl -fsS --max-time 2 "$(health_url)" 2>/dev/null; then
    printf 'health: ok\n'
  else
    printf 'health: unreachable\n'
    return 1
  fi
}

download_source() {
  local stage="$1"
  mkdir -p "${stage}"
  if [ -n "${SOURCE}" ]; then
    [ -d "${SOURCE}" ] || die "--source directory not found: ${SOURCE}"
    [ -f "${SOURCE}/package.json" ] || die "--source is not the Certified Handmade repository: ${SOURCE}"
    log "Copying local source from ${SOURCE}"
    tar -C "${SOURCE}" \
      --exclude=.git --exclude=node_modules --exclude=dist --exclude=release \
      --exclude=test-results --exclude=playwright-report \
      -cf - . | tar -C "${stage}" -xf -
    return 0
  fi

  need_cmd curl
  need_cmd tar
  local tmp
  tmp="$(mktemp -d)"
  log "Downloading ${REPO}@${REF}"
  if ! curl -fsSL --retry 3 --retry-delay 2 \
    "https://api.github.com/repos/${REPO}/tarball/${REF}" -o "${tmp}/src.tar.gz"; then
    rm -rf "${tmp}"
    die "download failed for ref '${REF}' - check the tag/branch name"
  fi
  tar -xzf "${tmp}/src.tar.gz" -C "${stage}" --strip-components=1
  rm -rf "${tmp}"
}

install_source() {
  local stage="${DIR}/.app.new.$$"
  rm -rf "${stage}"
  download_source "${stage}"
  [ -f "${stage}/package.json" ] || die "downloaded archive does not look like this repository"

  local version
  version="$(node -p "require('${stage}/package.json').version" 2>/dev/null || echo unknown)"
  log "Installing source (v${version}) into ${APP_DIR}"

  [ -f "${stage}/scripts/serve-dist.mjs" ] ||
    die "release ${REF} predates the self-hosted server; re-run with --ref main (or a newer tag)"

  rm -rf "${APP_DIR}.old"
  if [ -d "${APP_DIR}" ]; then
    mv "${APP_DIR}" "${APP_DIR}.old"
  fi
  mv "${stage}" "${APP_DIR}"
  rm -rf "${APP_DIR}.old"
}

write_env() {
  if [ -n "${GOOGLE_CLIENT_ID}" ]; then
    umask 077
    {
      printf '# Public Google OAuth 2.0 Client ID (never put a client secret here).\n'
      printf 'VITE_GOOGLE_CLIENT_ID=%s\n' "${GOOGLE_CLIENT_ID}"
    } >"${ENV_FILE}"
    chmod 600 "${ENV_FILE}"
    log "Wrote ${ENV_FILE}"
  fi
  if [ -f "${ENV_FILE}" ]; then
    set -a
    # shellcheck disable=SC1090
    . "${ENV_FILE}"
    set +a
    info "loaded ${ENV_FILE}"
  fi
  if [ -n "${BASE_PATH}" ]; then
    export VITE_BASE_PATH="${BASE_PATH}"
  fi
}

build_app() {
  log "Installing npm dependencies"
  # package-lock.json resolves @yomiplush/chm-exchange over ssh://git@github.com,
  # which would demand a GitHub SSH key on the server. Rewrite that to anonymous
  # HTTPS for this process only (no global git config is modified).
  (
    cd "${APP_DIR}"
    GIT_CONFIG_COUNT=1 \
      GIT_CONFIG_KEY_0='url.https://github.com/.insteadOf' \
      GIT_CONFIG_VALUE_0='ssh://git@github.com/' \
      npm ci --legacy-peer-deps --no-audit --no-fund
  )
  log "Building the static PWA"
  (cd "${APP_DIR}" && npm run build)
  [ -f "${APP_DIR}/dist/index.html" ] || die "build finished without dist/index.html"
}

start_server() {
  if [ "${DO_SERVICE}" = "1" ]; then
    start_service
    return 0
  fi
  log "Starting the server on ${HOST}:${PORT}"
  (
    cd "${APP_DIR}"
    nohup node scripts/serve-dist.mjs --port "${PORT}" --host "${HOST}" \
      >>"${LOG_FILE}" 2>&1 &
    echo $! >"${PID_FILE}"
  )
  if wait_for_health; then
    log "Healthy: $(health_url)"
  else
    warn "server did not become healthy; last log lines:"
    tail -n 20 "${LOG_FILE}" >&2 || true
    die "startup failed"
  fi
}

service_unit_path() {
  printf '%s/systemd/user/certified-handmade.service' "${XDG_CONFIG_HOME:-${HOME}/.config}"
}

start_service() {
  have systemctl || die "--service requires systemd (systemctl not found)"
  local node_bin unit
  node_bin="$(command -v node)"
  unit="$(service_unit_path)"
  mkdir -p "$(dirname "${unit}")"
  cat >"${unit}" <<EOF
[Unit]
Description=Certified Handmade (self-hosted)
Documentation=https://github.com/${REPO}
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
ExecStart=${node_bin} ${APP_DIR}/scripts/serve-dist.mjs --port ${PORT} --host ${HOST}
Environment=NODE_ENV=production
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF
  log "Installed ${unit}"
  systemctl --user daemon-reload
  systemctl --user enable certified-handmade >/dev/null 2>&1 || true
  systemctl --user restart certified-handmade
  if wait_for_health; then
    log "Healthy: $(health_url)"
  else
    warn "service did not become healthy; check: journalctl --user -u certified-handmade -n 50"
    die "startup failed"
  fi
  warn "To keep it running after logout/boot: sudo loginctl enable-linger $(id -un)"
}

print_summary() {
  local url="http://127.0.0.1:${PORT}" log_line="Log       ${LOG_FILE}"
  if [ "${DO_SERVICE}" = "1" ]; then
    log_line="Log       journalctl --user -u certified-handmade"
  fi
  cat <<EOF

Certified Handmade is ready.

  App       ${APP_DIR}
  URL       ${url}
  Health    ${url}/__chm_health
  ${log_line}
  Code      https://github.com/${REPO}

The server binds to ${HOST}. For a public HTTPS origin, put a reverse proxy in
front of it, for example with Caddy (automatic certificates):

  caddy reverse-proxy --from chm.example.com --to 127.0.0.1:${PORT}

To rebuild with your own public OAuth Client ID (Google Drive sync):

  curl -fsSL ${RAW_BASE}/scripts/selfhost.sh | bash -s -- --dir "${DIR}" --google-client-id <id>.apps.googleusercontent.com

Manage this install:

  bash ${APP_DIR}/scripts/selfhost.sh --dir "${DIR}" --port ${PORT} --status
  bash ${APP_DIR}/scripts/selfhost.sh --dir "${DIR}" --stop
  bash ${APP_DIR}/scripts/selfhost.sh --dir "${DIR}" --port ${PORT} --ref main   # rebuild from main

${LICENSE_NOTE}
EOF
}

main() {
  parse_args "$@"
  case "${PORT}" in
    '' | *[!0-9]*) die "invalid --port: ${PORT}" ;;
  esac
  if [ "${PORT}" -lt 1 ] || [ "${PORT}" -gt 65535 ]; then
    die "invalid --port: ${PORT} (expected 1-65535)"
  fi
  [ -n "${HOST}" ] || die "empty --host"
  resolve_dir

  if [ "${DO_STOP}" = "1" ]; then
    stop_server
    log "Stopped."
    exit 0
  fi
  if [ "${DO_STATUS}" = "1" ]; then
    print_status
    exit $?
  fi

  resolve_ref
  check_node
  if [ "${DRY_RUN}" = "1" ]; then
    cat <<EOF
Would install:
  ref      ${REF}
  source   ${SOURCE:-https://api.github.com/repos/${REPO}/tarball/${REF}}
  dir      ${DIR}
  port     ${PORT}
  host     ${HOST}
  service  ${DO_SERVICE}
  start    ${DO_START}
EOF
    exit 0
  fi

  need_cmd curl
  if [ -z "${SOURCE}" ]; then
    need_cmd tar
  fi
  stop_server
  install_source
  write_env
  build_app
  if [ "${DO_START}" = "1" ]; then
    start_server
    print_summary
  else
    log "Build complete (--no-start). Start with: node ${APP_DIR}/scripts/serve-dist.mjs --port ${PORT} --host ${HOST}"
  fi
}

main "$@"
