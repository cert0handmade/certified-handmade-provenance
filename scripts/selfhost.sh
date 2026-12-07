#!/usr/bin/env bash
# Certified Handmade — source-only self-hosted installer.
#
# Download the repository source, build the static PWA and serve it with the
# zero-dependency server in scripts/serve-dist.mjs.
#
#   curl -fsSL https://raw.githubusercontent.com/cert0handmade/certified-handmade-provenance/main/scripts/selfhost.sh -o selfhost.sh
#   less selfhost.sh
#   bash selfhost.sh --no-start
#
# Run it with --help for every option. Everything it writes stays inside the
# chosen --dir (default: ~/certified-handmade).
#
# Source-only marker (releases without it are pre-migration standalone builds):
CHM_SELFHOST_API=2

set -Eeuo pipefail

REPO="${CHM_REPO:-cert0handmade/certified-handmade-provenance}"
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

REF_PINNED=0
STAGE_DIR=""
SRC_TMP=""
LOCK_DIR=""
LOCK_HELD=0
APP_DIR=""
RUN_DIR=""
ENV_FILE=""
PID_FILE=""
LOG_FILE=""
ACTIVATED=0
ROLLBACK_DIR=""
WAS_RUNNING=0
SERVER_STARTED=0

usage() {
  cat <<'EOF'
Certified Handmade — source-only self-hosted installer

Usage:
  selfhost.sh [options]

Options:
  --dir <path>              Install directory (default: ~/certified-handmade,
                            or /opt/certified-handmade when run as root)
  --ref <tag|branch|commit> Release tag, branch or commit to build
                            (default: latest GitHub release, falling back to main)
  --source <path>           Build from a local checkout instead of downloading
  --port <n>                Port for the bundled server (default: 8080)
  --host <addr>             Bind address (default: 127.0.0.1 — use a reverse proxy)
  --google-client-id <id>   Public OAuth Client ID baked into the build
                            (must be your own *.apps.googleusercontent.com ID;
                             never put a client secret here)
  --base-path <path>        Build for a sub-path, e.g. /certified-handmade
  --no-start                Build only; do not start the server
  --service                 Install and start a systemd user service
  --stop                    Stop a running self-hosted instance and exit
  --status                  Print instance and health status and exit
  --dry-run                 Show what would happen without downloading anything
  --verbose                 More output
  -h, --help                Show this help

Examples:
  curl -fsSL <raw>/scripts/selfhost.sh -o selfhost.sh && less selfhost.sh
  bash selfhost.sh --no-start
  bash selfhost.sh --ref v1.6.0
  bash selfhost.sh --ref 0123abc --port 9000 --google-client-id <id>
  ./scripts/selfhost.sh --source . --no-start
  ./scripts/selfhost.sh --stop

Official distribution is Web/PWA and source code only: there are no prebuilt
desktop binaries. The server binds to loopback on purpose. Put Caddy/nginx (or
any TLS reverse proxy) in front of it to serve HTTPS (Web Crypto requires a
secure context).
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
        REF_PINNED=1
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

validate_inputs() {
  case "${PORT}" in
    '' | *[!0-9]*) die "invalid --port: ${PORT}" ;;
  esac
  if [ "${PORT}" -lt 1 ] || [ "${PORT}" -gt 65535 ]; then
    die "invalid --port: ${PORT} (expected 1-65535)"
  fi
  [ -n "${HOST}" ] || die "empty --host"
  case "${HOST}" in
    -* | *[!A-Za-z0-9.:_\[\]-]*) die "invalid --host: ${HOST}" ;;
  esac
  if [ -n "${REF}" ]; then
    case "${REF}" in
      -* | *..* | *[!A-Za-z0-9._/-]*) die "invalid --ref: ${REF}" ;;
    esac
  fi
  if [ -n "${BASE_PATH}" ]; then
    case "${BASE_PATH}" in
      *..*) die "invalid --base-path: ${BASE_PATH}" ;;
      /*) ;;
      *) die "invalid --base-path: ${BASE_PATH} (must start with /)" ;;
    esac
    case "${BASE_PATH}" in
      *[!A-Za-z0-9._~/-]*) die "invalid --base-path: ${BASE_PATH}" ;;
    esac
  fi
  if [ -n "${GOOGLE_CLIENT_ID}" ]; then
    [[ "${GOOGLE_CLIENT_ID}" =~ ^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]] ||
      die "invalid --google-client-id (expected <digits>-<chars>.apps.googleusercontent.com)"
  fi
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
  case "${DIR}" in
    '' | / | /usr | /etc | /bin | /sbin | /boot | /dev | /proc | /sys | /var | /home | /root)
      die "refusing to install into ${DIR:-an empty path}; choose a dedicated directory"
      ;;
  esac
  mkdir -p "${DIR}"
  DIR="$(cd "${DIR}" && pwd)"
  APP_DIR="${DIR}/app"
  RUN_DIR="${DIR}/run"
  ENV_FILE="${DIR}/chm.env"
  PID_FILE="${RUN_DIR}/server.pid"
  LOG_FILE="${RUN_DIR}/server.log"
  LOCK_DIR="${DIR}/.install.lock"
  mkdir -p "${RUN_DIR}"
}

acquire_lock() {
  if ! mkdir "${LOCK_DIR}" 2>/dev/null; then
    local existing=""
    if [ -f "${LOCK_DIR}/pid" ]; then
      existing="$(cat "${LOCK_DIR}/pid" 2>/dev/null || true)"
    fi
    if [ -n "${existing}" ] && kill -0 "${existing}" 2>/dev/null; then
      die "another installer (pid ${existing}) is already working on ${DIR}"
    fi
    warn "removing a stale installer lock in ${DIR}"
    rm -rf -- "${LOCK_DIR}"
    mkdir "${LOCK_DIR}" || die "cannot create the installer lock in ${DIR}"
  fi
  printf '%s\n' "$$" >"${LOCK_DIR}/pid"
  LOCK_HELD=1
}

release_lock() {
  if [ "${LOCK_HELD}" = "1" ] && [ -d "${LOCK_DIR}" ]; then
    rm -rf -- "${LOCK_DIR}"
  fi
  LOCK_HELD=0
}

cleanup() {
  local status=$?
  if [ "${ACTIVATED}" = "1" ] && [ "${status}" -ne 0 ]; then
    rollback || true
  fi
  if [ -n "${STAGE_DIR}" ] && [ -d "${STAGE_DIR}" ]; then
    rm -rf -- "${STAGE_DIR}"
  fi
  if [ -n "${SRC_TMP}" ] && [ -d "${SRC_TMP}" ]; then
    rm -rf -- "${SRC_TMP}"
  fi
  release_lock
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
    die "Node.js >= 20.19 is required (found ${version}); Node.js 22 LTS is the tested baseline"
  fi
  need_cmd npm "it ships with Node.js"
  info "node ${version} / npm $(npm -v)"
}

health_url() {
  local host
  host="$(display_host)"
  case "${host}" in
    *:*) printf 'http://[%s]:%s/__chm_health' "${host}" "${PORT}" ;;
    *) printf 'http://%s:%s/__chm_health' "${host}" "${PORT}" ;;
  esac
}

display_host() {
  local host="${HOST}"
  case "${host}" in
    0.0.0.0 | '::' | '[::]') host='127.0.0.1' ;;
    '['*']')
      host="${host#\[}"
      host="${host%\]}"
      ;;
  esac
  printf '%s' "${host}"
}

pid_is_ours() {
  local pid="$1" command_line
  command_line="$(ps -p "${pid}" -o command= 2>/dev/null || true)"
  case "${command_line}" in
    *serve-dist.mjs*) return 0 ;;
    *) return 1 ;;
  esac
}

is_running() {
  [ -f "${PID_FILE}" ] || return 1
  local pid
  pid="$(cat "${PID_FILE}" 2>/dev/null || true)"
  [ -n "${pid}" ] || return 1
  kill -0 "${pid}" 2>/dev/null || return 1
  pid_is_ours "${pid}" || return 1
  return 0
}

service_running() {
  have systemctl && systemctl --user is-active --quiet certified-handmade 2>/dev/null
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
  if service_running; then
    systemctl --user stop certified-handmade 2>/dev/null || true
  fi
  SERVER_STARTED=0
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
  elif service_running; then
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

validate_archive_list() {
  local archive="$1" list entry
  list="$(mktemp "${SRC_TMP:-${TMPDIR:-/tmp}}/chm-tar-list.XXXXXX")"
  tar -tzf "${archive}" >"${list}" || {
    rm -f -- "${list}"
    die "cannot read the source archive"
  }
  while IFS= read -r entry; do
    case "${entry}" in
      '' | /* | .. | ../* | */.. | */../*)
        rm -f -- "${list}"
        die "unsafe path in source archive: ${entry}"
        ;;
    esac
  done <"${list}"
  rm -f -- "${list}"
}

validate_symlinks() {
  local root="$1" link target link_dir target_dir resolved base
  while IFS= read -r -d '' link; do
    target="$(readlink -- "${link}")" || die "cannot read symlink: ${link}"
    case "${target}" in
      /*)
        die "unsafe absolute symlink in source: ${link#"${root}"/} -> ${target}"
        ;;
    esac
    link_dir="$(dirname -- "${link}")"
    target_dir="$(dirname -- "${target}")"
    base="$(basename -- "${target}")"
    if ! resolved="$(cd -P -- "${link_dir}/${target_dir}" 2>/dev/null && pwd -P)"; then
      die "symlink target does not exist inside the source: ${link#"${root}"/} -> ${target}"
    fi
    case "${resolved}/${base}" in
      "${root}"/*) ;;
      *)
        die "unsafe symlink in source: ${link#"${root}"/} -> ${target}"
        ;;
    esac
  done < <(find "${root}" -type l -print0)
}

validate_repo_layout() {
  local dir="$1"
  [ -f "${dir}/package.json" ] || return 1
  [ -f "${dir}/scripts/serve-dist.mjs" ] || return 1
  [ -f "${dir}/scripts/selfhost.sh" ] || return 1
  [ -d "${dir}/src" ] || return 1
  # Source-only migration marker: reject the pre-migration standalone layout.
  [ ! -e "${dir}/standalone" ] || return 1
  grep -q '^CHM_SELFHOST_API=2$' "${dir}/scripts/selfhost.sh" || return 1
  return 0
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
  if [ -n "${SRC_TMP}" ] && [ -d "${SRC_TMP}" ]; then
    rm -rf -- "${SRC_TMP}"
  fi
  SRC_TMP="$(mktemp -d "${TMPDIR:-/tmp}/chm-src.XXXXXX")"
  chmod 700 "${SRC_TMP}"
  log "Downloading ${REPO}@${REF}"
  if ! curl -fsSL --retry 3 --retry-delay 2 \
    "https://api.github.com/repos/${REPO}/tarball/${REF}" -o "${SRC_TMP}/src.tar.gz"; then
    die "download failed for ref '${REF}' - check the tag/branch/commit name"
  fi
  validate_archive_list "${SRC_TMP}/src.tar.gz"
  tar -xzf "${SRC_TMP}/src.tar.gz" -C "${stage}" --strip-components=1
}

prepare_source() {
  local attempt
  STAGE_DIR="$(mktemp -d "${DIR}/.app.new.XXXXXX")"
  chmod 700 "${STAGE_DIR}"
  for attempt in 1 2; do
    download_source "${STAGE_DIR}"
    validate_symlinks "${STAGE_DIR}"
    if validate_repo_layout "${STAGE_DIR}"; then
      return 0
    fi
    if [ "${REF_PINNED}" = "1" ]; then
      [ -n "${SOURCE}" ] && die "--source does not look like the source-only Certified Handmade repository: ${SOURCE}"
      die "ref '${REF}' predates source-only self-hosting; use --ref main (or a newer source-only tag)"
    fi
    if [ "${attempt}" = "1" ]; then
      warn "latest release (${REF}) is a pre-migration standalone release; using main instead"
      REF="main"
      rm -rf -- "${STAGE_DIR}"
      mkdir -p "${STAGE_DIR}"
      continue
    fi
    die "main does not look like the source-only Certified Handmade repository"
  done
}

write_env() {
  if [ -n "${GOOGLE_CLIENT_ID}" ]; then
    local old_umask
    old_umask="$(umask)"
    umask 077
    {
      printf '# Public Google OAuth 2.0 Client ID (never put a client secret here).\n'
      printf 'VITE_GOOGLE_CLIENT_ID=%s\n' "${GOOGLE_CLIENT_ID}"
    } >"${ENV_FILE}"
    chmod 600 "${ENV_FILE}"
    umask "${old_umask}"
    log "Wrote ${ENV_FILE}"
  fi
  # Read only the known variable; never execute the environment file.
  if [ -z "${GOOGLE_CLIENT_ID}" ] && [ -f "${ENV_FILE}" ]; then
    local line
    line="$(sed -n 's/^VITE_GOOGLE_CLIENT_ID=//p' "${ENV_FILE}" | head -n 1)"
    line="${line%$'\r'}"
    line="${line%\"}"
    line="${line#\"}"
    if [ -n "${line}" ]; then
      [[ "${line}" =~ ^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]] ||
        die "refusing to use a malformed VITE_GOOGLE_CLIENT_ID from ${ENV_FILE}"
      GOOGLE_CLIENT_ID="${line}"
      info "loaded VITE_GOOGLE_CLIENT_ID from ${ENV_FILE}"
    fi
  fi
}

build_app() {
  local app="$1"
  log "Installing npm dependencies"
  # package-lock.json resolves @yomiplush/chm-exchange over ssh://git@github.com,
  # which would demand a GitHub SSH key on the server. Rewrite that to anonymous
  # HTTPS for this process only (no global git config is modified).
  (
    cd "${app}"
    if [ -n "${GOOGLE_CLIENT_ID}" ]; then
      export VITE_GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID}"
    fi
    if [ -n "${BASE_PATH}" ]; then
      export VITE_BASE_PATH="${BASE_PATH}"
    fi
    GIT_CONFIG_COUNT=1 \
      GIT_CONFIG_KEY_0='url.https://github.com/.insteadOf' \
      GIT_CONFIG_VALUE_0='ssh://git@github.com/' \
      npm ci --legacy-peer-deps --no-audit --no-fund
    log "Building the static PWA"
    npm run build
  )
  verify_dist "${app}"
}

verify_dist() {
  local app="$1"
  [ -f "${app}/dist/index.html" ] || die "build finished without dist/index.html"
  [ -f "${app}/dist/manifest.webmanifest" ] || die "build finished without the PWA manifest"
  [ -f "${app}/dist/sw.js" ] || die "build finished without the service worker"
  if ! find "${app}/dist/assets" -maxdepth 1 -type f -name '*.js' -print -quit 2>/dev/null | grep -q .; then
    die "build finished without JavaScript assets in dist/assets"
  fi
}

validate_target() {
  if [ -e "${APP_DIR}" ]; then
    [ -d "${APP_DIR}" ] || die "refusing to replace non-directory: ${APP_DIR}"
    if [ -n "$(ls -A "${APP_DIR}" 2>/dev/null || true)" ]; then
      [ -f "${APP_DIR}/package.json" ] ||
        die "refusing to overwrite unrelated directory: ${APP_DIR}"
    fi
  fi
}

activate() {
  rm -rf -- "${APP_DIR}.failed"
  if [ -d "${APP_DIR}" ]; then
    rm -rf -- "${APP_DIR}.old"
    mv "${APP_DIR}" "${APP_DIR}.old"
    ROLLBACK_DIR="${APP_DIR}.old"
  fi
  if ! mv "${STAGE_DIR}" "${APP_DIR}"; then
    if [ -n "${ROLLBACK_DIR}" ] && [ -d "${ROLLBACK_DIR}" ]; then
      mv "${ROLLBACK_DIR}" "${APP_DIR}" 2>/dev/null || true
      ROLLBACK_DIR=""
    fi
    die "could not activate the new build in ${APP_DIR}"
  fi
  STAGE_DIR=""
  ACTIVATED=1
}

rollback() {
  [ "${ACTIVATED}" = "1" ] || return 0
  warn "rolling back to the previous installation"
  stop_server || true
  if [ -d "${APP_DIR}" ]; then
    rm -rf -- "${APP_DIR}.failed"
    mv "${APP_DIR}" "${APP_DIR}.failed" 2>/dev/null || true
  fi
  if [ -n "${ROLLBACK_DIR}" ] && [ -d "${ROLLBACK_DIR}" ]; then
    mv "${ROLLBACK_DIR}" "${APP_DIR}"
    ROLLBACK_DIR=""
  fi
  ACTIVATED=0
  if [ "${WAS_RUNNING}" = "1" ]; then
    if start_server; then
      log "Previous installation restored and healthy"
    else
      warn "previous installation restored but the server did not become healthy"
    fi
  else
    warn "previous installation restored; start it when ready"
  fi
}

start_server() {
  if [ "${DO_SERVICE}" = "1" ]; then
    start_service
    return $?
  fi
  log "Starting the server on ${HOST}:${PORT}"
  (
    cd "${APP_DIR}"
    nohup node scripts/serve-dist.mjs --port "${PORT}" --host "${HOST}" \
      >>"${LOG_FILE}" 2>&1 &
    echo $! >"${PID_FILE}"
  )
  if wait_for_health; then
    SERVER_STARTED=1
    log "Healthy: $(health_url)"
    return 0
  fi
  warn "server did not become healthy; last log lines:"
  tail -n 20 "${LOG_FILE}" >&2 || true
  return 1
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
    SERVER_STARTED=1
    log "Healthy: $(health_url)"
    return 0
  fi
  warn "service did not become healthy; check: journalctl --user -u certified-handmade -n 50"
  return 1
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
  Source    https://github.com/${REPO}

Source-only distribution: build and deploy on your own infrastructure. The
server binds to ${HOST}. For a public HTTPS origin, put a reverse proxy in
front of it, for example with Caddy (automatic certificates):

  caddy reverse-proxy --from chm.example.com --to 127.0.0.1:${PORT}

To rebuild with your own public OAuth Client ID (Google Drive sync is optional
and only works for origins authorized in your own Google Cloud project):

  curl -fsSL ${RAW_BASE}/scripts/selfhost.sh -o selfhost.sh
  bash selfhost.sh --dir "${DIR}" --google-client-id <id>.apps.googleusercontent.com

Manage this install:

  bash ${APP_DIR}/scripts/selfhost.sh --dir "${DIR}" --port ${PORT} --status
  bash ${APP_DIR}/scripts/selfhost.sh --dir "${DIR}" --stop
  bash ${APP_DIR}/scripts/selfhost.sh --dir "${DIR}" --port ${PORT} --ref main   # rebuild from main

${LICENSE_NOTE}
EOF
}

main() {
  parse_args "$@"
  validate_inputs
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

  acquire_lock
  trap cleanup EXIT
  write_env
  prepare_source

  log "Installing from source (${REF})"
  build_app "${STAGE_DIR}"
  log "Build verified in staging"

  validate_target
  WAS_RUNNING=0
  if is_running || service_running; then
    WAS_RUNNING=1
  fi
  stop_server
  activate

  if [ "${DO_START}" = "1" ]; then
    if ! start_server; then
      rollback
      die "startup failed; the previous installation was restored"
    fi
    print_summary
  else
    log "Build complete (--no-start). Start with: node ${APP_DIR}/scripts/serve-dist.mjs --port ${PORT} --host ${HOST}"
  fi

  rm -rf -- "${APP_DIR}.old"
  ROLLBACK_DIR=""
}

main "$@"
