import { useEffect, useMemo, useRef, useState } from 'react';
import { BadgeCheck, Clock, FileWarning, Globe, Loader2, Upload, Zap } from 'lucide-react';
import { verifyTsaToken } from '../core/tsa/rfc3161';
import { requestTimestamp } from '../core/tsa/requestTimestamp';
import { hexToBytes } from '../core/crypto/sha256';
import { useI18n } from '../i18n/context';

interface TsaTokenPanelProps {
  /** SHA-256 of the artwork as computed by the verifier, lowercase hex. */
  artworkSha256Hex: string | null;
  onVerifiedChange?: (verified: boolean) => void;
}

interface AttachedToken {
  fileName: string;
  bytes: Uint8Array;
}

const MAX_TSR_BYTES = 256 * 1024;

export function TsaTokenPanel({ artworkSha256Hex, onVerifiedChange }: TsaTokenPanelProps) {
  const { locale } = useI18n();
  const isJa = locale === 'ja';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [token, setToken] = useState<AttachedToken | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchedFrom, setFetchedFrom] = useState<string | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const verification = useMemo(() => {
    if (!token || !artworkSha256Hex) return null;
    return verifyTsaToken({
      tokenBytes: token.bytes,
      artworkSha256Hex,
    });
  }, [token, artworkSha256Hex]);

  const verified = Boolean(
    verification?.parseOk && verification.imprintMatches && !verification.error,
  );

  // Report upward so the three-stage card can render Lv3 only after the token
  // parses, is granted, and stamps *this* artwork's SHA-256.
  useEffect(() => {
    onVerifiedChange?.(verified);
  }, [verified, onVerifiedChange]);

  const handleFile = async (file: File | undefined) => {
    setReadError(null);
    if (!file) return;
    if (file.size === 0 || file.size > MAX_TSR_BYTES) {
      setReadError(
        isJa
          ? 'トークンのサイズが不正です（上限 256KB）。'
          : 'Invalid token size (max 256 KB).',
      );
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    setToken({ fileName: file.name, bytes });
  };

  const handleFetchTimestamp = async () => {
    if (!artworkSha256Hex || fetching) return;
    setFetching(true);
    setFetchError(null);
    setReadError(null);
    try {
      const result = await requestTimestamp({
        hash: hexToBytes(artworkSha256Hex),
        expectedSha256Hex: artworkSha256Hex,
      });
      if (!result.ok) {
        setFetchError(result.reason);
        return;
      }
      setToken({
        fileName: `${new URL(result.endpoint).host} · ${result.info.genTime ?? ''}`,
        bytes: result.tokenBytes,
      });
      setFetchedFrom(new URL(result.endpoint).host);
    } catch (error) {
      setFetchError((error as Error).message);
    } finally {
      setFetching(false);
    }
  };

  return (
    <section
      data-testid="verify-tsa-panel"
      className="ga-card rounded-2xl p-4 sm:p-5 space-y-3 min-w-0"
    >
      <div className="flex items-start justify-between gap-3 min-w-0">
        <div className="space-y-1 min-w-0">
          <h2 className="text-sm sm:text-base font-semibold ga-text flex items-center gap-2">
            <Clock className="h-4 w-4 ga-text-accent shrink-0" aria-hidden="true" />
            <span>{isJa ? '第三者タイムスタンプ（TSA／RFC 3161）' : 'Third-party timestamp (TSA / RFC 3161)'}</span>
          </h2>
          <p className="text-[11px] sm:text-xs ga-text-secondary leading-relaxed">
            {isJa
              ? '無料 TSA が発行した .tsr トークンを添付すると、時刻が第三者によって裏付けられ、証明の強さが Lv3 になります。トークンには作品の SHA-256 だけが含まれ、原画は含まれません。'
              : 'Attach the .tsr token issued by a free TSA to have the time corroborated by a third party and reach Lv3. The token contains only the artwork SHA-256, never the artwork itself.'}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleFetchTimestamp()}
            disabled={!artworkSha256Hex || fetching}
            data-testid="verify-tsa-fetch-btn"
            className="ga-btn-primary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer min-h-[36px] disabled:opacity-50"
          >
            {fetching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {fetching
                ? isJa
                  ? 'TSA に問い合わせ中…'
                  : 'Requesting TSA…'
                : isJa
                  ? 'TSA を取得'
                  : 'Get TSA stamp'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="ga-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer min-h-[36px]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isJa ? '.tsr を添付' : 'Attach .tsr'}</span>
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".tsr,application/timestamp-reply,application/octet-stream"
          data-testid="verify-tsa-input"
          className="sr-only"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {fetchError && (
        <p
          data-testid="verify-tsa-fetch-error"
          className="ga-status-warning rounded-xl border px-3 py-2 text-xs flex items-start gap-2"
        >
          <FileWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="break-words">
            {fetchError}
            {' '}
            {isJa
              ? 'CLI でも取得できます: node scripts/chm-tsa.mjs --file <署名済みファイル>'
              : 'You can also use the CLI: node scripts/chm-tsa.mjs --file <signed file>'}
          </span>
        </p>
      )}

      {readError && (
        <p className="ga-status-error rounded-xl border px-3 py-2 text-xs flex items-start gap-2">
          <FileWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{readError}</span>
        </p>
      )}

      {!token && (
        <p className="text-[11px] ga-text-muted leading-relaxed">
          {isJa
            ? '「TSA を取得」でブラウザから直接取得できます（送信されるのは SHA-256 のみ）。オフライン時は CLI: node scripts/chm-tsa.mjs --file <署名済みファイル>。'
            : 'Use “Get TSA stamp” to fetch one directly from the browser (only the SHA-256 is sent). Offline, use the CLI: node scripts/chm-tsa.mjs --file <signed file>.'}
        </p>
      )}

      {token && verification && (
        <div
          data-testid="verify-tsa-result"
          data-verified={verified ? 'true' : 'false'}
          className={`rounded-xl border p-3 space-y-1.5 text-xs min-w-0 ${
            verified ? 'ga-status-success' : 'ga-status-error'
          }`}
        >
          <p className="flex items-center gap-1.5 font-semibold">
            {verified ? (
              <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <FileWarning className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {verified
                ? isJa
                  ? 'TSA 時刻を確認しました（Lv3）'
                  : 'TSA time confirmed (Lv3)'
                : isJa
                  ? 'TSA トークンを確認できませんでした'
                  : 'TSA token could not be confirmed'}
            </span>
          </p>

          {verification.info?.genTime && (
            <p className="flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {isJa ? 'TSA 時刻: ' : 'TSA time: '}
                <span className="font-mono">{verification.info.genTime}</span>
              </span>
            </p>
          )}

          {fetchedFrom && (
            <p className="opacity-80">
              {isJa ? '取得元: ' : 'Obtained from: '}
              <span className="font-mono">{fetchedFrom}</span>
            </p>
          )}

          {verification.info?.policyOid && (
            <p className="font-mono break-all opacity-80">
              {isJa ? 'ポリシー OID: ' : 'Policy OID: '}
              {verification.info.policyOid}
            </p>
          )}

          <p className="break-all opacity-80">
            {isJa ? 'ファイル: ' : 'File: '}
            {token.fileName}
            {verification.info?.messageImprintHex
              ? ` · ${isJa ? '刻印ハッシュ一致' : 'imprint matches'}: ${
                  verification.imprintMatches ? '✓' : '✗'
                }`
              : ''}
          </p>

          {verification.error && (
            <p className="break-words">
              {isJa ? '理由: ' : 'Reason: '}
              {verification.error}
            </p>
          )}

          <p className="opacity-75 leading-relaxed">
            {isJa
              ? '※ ブラウザ内では CMS 署名チェーンまでは検証しません。完全な検証は openssl ts -verify で行えます（/docs 参照）。'
              : 'Note: the CMS certificate chain is not verified in-browser. Use openssl ts -verify for full verification (see /docs).'}
          </p>
        </div>
      )}
    </section>
  );
}
