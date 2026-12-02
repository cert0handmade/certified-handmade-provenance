import type { SupportedLocale } from '../storage/consent';

export interface FriendlyErrorCopy {
  title: string;
  whatHappened: string;
  dataSafe: string;
  nextAction: string;
  technicalDetail: string;
}

type ErrorCategory =
  | 'passphrase'
  | 'image-decode'
  | 'image-size'
  | 'qr-not-found'
  | 'hydra-not-found'
  | 'google-auth'
  | 'online-issue'
  | 'online-read'
  | 'network'
  | 'storage'
  | 'unknown';

function detectCategory(raw: string): ErrorCategory {
  const lower = raw.toLowerCase();
  if (lower.includes('confirm proof storage') || lower.includes('required to issue a qr code')) return 'online-issue';
  if (lower.includes('online proof unavailable')) return 'online-read';
  if (
    lower.includes('passphrase') ||
    lower.includes('decrypt') ||
    lower.includes('gcm') ||
    lower.includes('operationerror')
  ) {
    return 'passphrase';
  }
  if (lower.includes('too large') || lower.includes('dimension') || lower.includes('pixel')) {
    return 'image-size';
  }
  if (lower.includes('hydra shield') || lower.includes('hydra-shield')) {
    return 'hydra-not-found';
  }
  if (
    lower.includes('qr') &&
    (lower.includes('not found') ||
      lower.includes('no qr') ||
      lower.includes('no readable') ||
      lower.includes('not detect') ||
      lower.includes('detected') ||
      lower.includes('scan'))
  ) {
    return 'qr-not-found';
  }
  if (
    lower.includes('png') ||
    lower.includes('image') ||
    lower.includes('decode') ||
    lower.includes('canvas') ||
    lower.includes('corrupt')
  ) {
    return 'image-decode';
  }
  if (
    lower.includes('google') ||
    lower.includes('oauth') ||
    lower.includes('gis') ||
    lower.includes('token') ||
    lower.includes('drive')
  ) {
    return 'google-auth';
  }
  if (
    lower.includes('network') ||
    lower.includes('fetch') ||
    lower.includes('offline') ||
    lower.includes('timeout') ||
    lower.includes('websocket') ||
    lower.includes('relay')
  ) {
    return 'network';
  }
  if (lower.includes('quota') || lower.includes('indexeddb') || lower.includes('storage')) {
    return 'storage';
  }
  return 'unknown';
}

const JA_COPY: Record<ErrorCategory, Omit<FriendlyErrorCopy, 'technicalDetail'>> = {
  passphrase: {
    title: 'パスフレーズが一致しませんでした',
    whatHappened: '暗号化されたバックアップまたは保管庫のロックを解除できませんでした。',
    dataSafe: '元の鍵や作品データは変更・削除されていません。',
    nextAction: '大文字・小文字や全角・半角を確認して、もう一度入力してください。',
  },
  'image-decode': {
    title: '画像を読み込めませんでした',
    whatHappened: '選択されたファイルが破損しているか、このブラウザで読み込めない形式です。',
    dataSafe: '元の画像ファイルは変更されておらず、外部へも送信されていません。',
    nextAction: 'PNG、JPEG、または WebP 形式で保存し直してから、もう一度お試しください。',
  },
  'image-size': {
    title: '画像サイズが大きすぎるため処理できませんでした',
    whatHappened: 'お使いの端末のメモリ制限を超える解像度の画像が選択されました。',
    dataSafe: '元の画像はそのまま安全に残っています。',
    nextAction: '少し解像度を下げた画像を選ぶか、他のアプリを閉じてからお試しください。',
  },
  'qr-not-found': {
    title: '画像から証明QRコードが見つかりませんでした',
    whatHappened: 'SNSなどで再圧縮・トリミングされたか、QRコードが含まれていない可能性があります。',
    dataSafe: '画像は端末内だけで確認されており、外部には送信されていません。',
    nextAction: '証明リンク（#proof=...）や .chproof.json をお持ちの場合は、リンク・ファイル確認から開けます。',
  },
  'hydra-not-found': {
    title: '証明QRもHydra Shield透かしも見つかりませんでした',
    whatHappened:
      'この画像はCertified Handmadeの元PNGではないか、Hydra Shieldを有効にせず発行された可能性があります。スクリーンショット・SNS圧縮・トリミングでもQRや透かしは壊れます。',
    dataSafe: '画像は端末内だけで確認されており、外部には送信されていません。',
    nextAction:
      '作成時に書き出した元のPNGを使うか、証明リンク（#proof=...）や .chproof.json を「リンク・バンドル」から開いてください。',
  },
  'google-auth': {
    title: 'Googleドライブとの同期を完了できませんでした',
    whatHappened: 'Googleへの接続がキャンセルされたか、接続の有効期限が切れました。',
    dataSafe: 'お使いの端末にある署名鍵や作品証明はすべてそのまま安全に残っています。',
    nextAction: 'インターネット接続を確認のうえ、必要なときに再度「Googleで接続」をお試しください。',
  },
  'online-issue': {
    title: '証明の保存を確認できませんでした',
    whatHappened: 'QRの発行にはインターネット接続と、2か所のリレーでの保存確認が必要です。',
    dataSafe: '入力は保持されています。QRは発行されていません。',
    nextAction: '接続を確認して、もう一度署名してください。',
  },
  'online-read': {
    title: 'オンライン証明を取得できませんでした',
    whatHappened: 'リレーから読み取れる証明が届かず、署名は未確認です。',
    dataSafe: '署名が無効だと判定されたわけではありません。',
    nextAction: '接続を確認し、時間をおいて再試行してください。',
  },
  network: {
    title: '通信に接続できませんでした',
    whatHappened: '現在オフラインであるか、接続先への通信がタイムアウトしました。',
    dataSafe: '端末に保存したデータはそのままです。新規QRの発行や取得には接続が必要です。',
    nextAction: '端末のネット接続を確認するか、ローカル機能のまま作業を続けてください。',
  },
  storage: {
    title: '端末の保存容量がいっぱいの可能性があります',
    whatHappened: 'ブラウザ内の保存領域に書き込むことができませんでした。',
    dataSafe: 'すでに保存済みの鍵や証明は消えていません。',
    nextAction: '不要なタブや履歴を整理し、大切な鍵のバックアップ（.chkey.json）を保存してください。',
  },
  unknown: {
    title: '処理を完了できませんでした',
    whatHappened: '予期しない理由により操作を中断しました。',
    dataSafe: '元の画像や端末内の署名データは保護されています。',
    nextAction: '別のファイルでお試しいただくか、内容を確認してやり直してください。',
  },
};

const EN_COPY: Record<ErrorCategory, Omit<FriendlyErrorCopy, 'technicalDetail'>> = {
  passphrase: {
    title: 'Passphrase did not match',
    whatHappened: 'Could not unlock the encrypted backup or vault with that passphrase.',
    dataSafe: 'Your local keys and artworks remain untouched.',
    nextAction: 'Check spelling, capitalization, and keyboard layout, then try again.',
  },
  'image-decode': {
    title: 'Could not open this image',
    whatHappened: 'The selected file may be corrupted or in a format this browser cannot read.',
    dataSafe: 'Your original file was not modified or uploaded anywhere.',
    nextAction: 'Please try a standard PNG, JPEG, or WebP image file.',
  },
  'image-size': {
    title: 'Image is too large for this device’s memory',
    whatHappened: 'The artwork resolution exceeded safe browser memory limits.',
    dataSafe: 'Your original artwork file stays completely intact.',
    nextAction: 'Try a slightly smaller export or close other heavy browser tabs.',
  },
  'qr-not-found': {
    title: 'No certificate QR code found in this image',
    whatHappened: 'The image may not have a Certified Handmade QR code, or social-media compression damaged it.',
    dataSafe: 'Your file stayed strictly on your device.',
    nextAction: 'If you have a proof link (#proof=...) or .chproof.json file, try the Link / Bundle option.',
  },
  'hydra-not-found': {
    title: 'No certificate QR or Hydra Shield watermark found',
    whatHappened:
      'This may not be an original Certified Handmade export, or Hydra Shield was not enabled when it was issued. Screenshots, social-media compression, and cropping can destroy both the QR and the watermark.',
    dataSafe: 'Your file stayed strictly on your device.',
    nextAction:
      'Use the original PNG exported by Certified Handmade, or open a proof link (#proof=...) / .chproof.json from Link / Bundle.',
  },
  'google-auth': {
    title: 'Could not finish Google Drive sync',
    whatHappened: 'The Google sign-in window was closed or the temporary session expired.',
    dataSafe: 'All local keys, profiles, and proofs on this device remain safe and untouched.',
    nextAction: 'You can keep signing offline, or reconnect Google Drive whenever you are ready.',
  },
  'online-issue': {
    title: 'Could not confirm proof storage',
    whatHappened: 'An internet connection and two reachable relays are required to issue a QR code.',
    dataSafe: 'Your draft is still here. No QR was issued.',
    nextAction: 'Check your connection and try signing again.',
  },
  'online-read': {
    title: 'Online proof could not be retrieved',
    whatHappened: 'The relays did not return a readable proof. The signature has not been checked.',
    dataSafe: 'This does not mean the signature is invalid.',
    nextAction: 'Check your connection and try again later.',
  },
  network: {
    title: 'Could not reach the network',
    whatHappened: 'You appear to be offline or the remote service did not respond in time.',
    dataSafe: 'Your local data is still available. Online QR issuance and lookup require a connection.',
    nextAction: 'Check your connection to retry syncing, or continue working offline.',
  },
  storage: {
    title: 'Device storage may be full',
    whatHappened: 'Your browser could not write more local data to storage.',
    dataSafe: 'Existing saved keys were not deleted.',
    nextAction: 'Free a little storage space and download a .chkey.json backup of your signing key.',
  },
  unknown: {
    title: 'Something went wrong',
    whatHappened: 'The current step could not be completed as expected.',
    dataSafe: 'Your original artwork and saved local keys remain untouched.',
    nextAction: 'Please review your selection and try again.',
  },
};

export function toFriendlyError(err: unknown, locale: SupportedLocale | string): FriendlyErrorCopy {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown error';
  const category = detectCategory(raw);
  const base = locale === 'ja' ? JA_COPY[category] : EN_COPY[category];
  return {
    ...base,
    technicalDetail: raw,
  };
}
