export const CANONICAL_ORIGIN = 'https://www.certified-handmade.com' as const;

export interface LocaleSeoMeta {
  lang: string;
  dir: 'ltr' | 'rtl';
  ogLocale: string;
  homeTitle: string;
  homeDescription: string;
}

export const SUPPORTED_LOCALES: Record<string, LocaleSeoMeta> = {
  en: {
    lang: 'en',
    dir: 'ltr',
    ogLocale: 'en_US',
    homeTitle: 'Certified Handmade — Cryptographic Artwork Provenance & QR Certificates',
    homeDescription:
      'Open-source, 100% local-first Cryptographic Artwork Provenance toolkit for hand-drawing artists. Sign lossless PNG artwork locally with Ed25519 signatures and SHA-256 tamper detection—zero logins, zero image uploads.',
  },
  ja: {
    lang: 'ja',
    dir: 'ltr',
    ogLocale: 'ja_JP',
    homeTitle: 'Certified Handmade — 手描きアーティスト向け ローカルファースト暗号来歴証明＆QR証明書 | 手描き証明',
    homeDescription:
      '画像・作業データ・秘密鍵をサーバーへ一切送信しない、手描きアーティストのためのオープンソース暗号来歴証明（手描き証明）ツール。ブラウザ内でEd25519電子署名とQR証明書を作成できます。',
  },
  'zh-CN': {
    lang: 'zh-CN',
    dir: 'ltr',
    ogLocale: 'zh_CN',
    homeTitle: 'Certified Handmade — 手绘作品本地加密来源证明与二维码证书',
    homeDescription:
      '开源、100%本地优先的手绘艺术品加密来源证明工具。在浏览器本地使用 Ed25519 签名与 SHA-256 篡改检测生成无损 PNG 二维码证书，无需登录、不上传原图。',
  },
  'zh-TW': {
    lang: 'zh-TW',
    dir: 'ltr',
    ogLocale: 'zh_TW',
    homeTitle: 'Certified Handmade — 手繪作品本地加密來源證明與 QR 證書',
    homeDescription:
      '開源、100% 本地優先的手繪藝術品加密來源證明工具。於瀏覽器本地以 Ed25519 簽章與 SHA-256 竄改偵測產生無損 PNG QR 證書，免登入、不上傳原圖。',
  },
  ko: {
    lang: 'ko',
    dir: 'ltr',
    ogLocale: 'ko_KR',
    homeTitle: 'Certified Handmade — 손그림 아티스트를 위한 로컬 우선 암호화 출처 증명 및 QR 인증서',
    homeDescription:
      '이미지나 개인키를 서버에 업로드하지 않는 100% 로컬 우선 오픈소스 작품 출처 증명 툴킷. 브라우저에서 Ed25519 서명과 SHA-256 무결성 검증 QR을 생성하세요.',
  },
  ru: {
    lang: 'ru',
    dir: 'ltr',
    ogLocale: 'ru_RU',
    homeTitle: 'Certified Handmade — Локальное криптографическое подтверждение авторства и QR-сертификаты',
    homeDescription:
      'Открытый локальный инструмент подтверждения авторства для художников: подпись Ed25519, проверка целостности SHA-256 и QR-сертификаты без загрузки изображений на сервер.',
  },
  uk: {
    lang: 'uk',
    dir: 'ltr',
    ogLocale: 'uk_UA',
    homeTitle: 'Certified Handmade — Локальне криптографічне підтвердження авторства та QR-сертифікати',
    homeDescription:
      'Відкритий локальний інструмент підтвердження авторства для художників: підпис Ed25519, перевірка SHA-256 і QR-сертифікати без завантаження зображень на сервер.',
  },
  es: {
    lang: 'es',
    dir: 'ltr',
    ogLocale: 'es_ES',
    homeTitle: 'Certified Handmade — Procedencia criptográfica local y certificados QR para arte hecho a mano',
    homeDescription:
      'Herramienta de código abierto 100% local para certificar ilustraciones hechas a mano con firmas Ed25519 y verificación SHA-256, sin cuentas ni subida de imágenes.',
  },
  fr: {
    lang: 'fr',
    dir: 'ltr',
    ogLocale: 'fr_FR',
    homeTitle: 'Certified Handmade — Provenance cryptographique locale et certificats QR pour œuvres dessinées à la main',
    homeDescription:
      'Outil open-source 100% local pour certifier vos illustrations avec signatures Ed25519 et intégrité SHA-256, sans compte ni envoi d’images sur un serveur.',
  },
  de: {
    lang: 'de',
    dir: 'ltr',
    ogLocale: 'de_DE',
    homeTitle: 'Certified Handmade — Lokale kryptografische Herkunftsnachweise & QR-Zertifikate für Handzeichnungen',
    homeDescription:
      'Open-Source, 100% lokal arbeitendes Provenienz-Toolkit für Künstler: Ed25519-Signaturen und SHA-256-Integritätsprüfung ohne Konto und ohne Bildupload.',
  },
  pt: {
    lang: 'pt',
    dir: 'ltr',
    ogLocale: 'pt_BR',
    homeTitle: 'Certified Handmade — Proveniência criptográfica local e certificados QR para arte feita à mão',
    homeDescription:
      'Ferramenta open-source 100% local para certificar ilustrações com assinaturas Ed25519 e integridade SHA-256, sem login e sem envio de imagens.',
  },
  it: {
    lang: 'it',
    dir: 'ltr',
    ogLocale: 'it_IT',
    homeTitle: 'Certified Handmade — Provenienza crittografica locale e certificati QR per opere disegnate a mano',
    homeDescription:
      'Strumento open-source 100% locale per certificare illustrazioni con firme Ed25519 e integrità SHA-256, senza account né caricamento delle immagini.',
  },
  ar: {
    lang: 'ar',
    dir: 'rtl',
    ogLocale: 'ar_AR',
    homeTitle: 'Certified Handmade — إثبات ملكية تشفيري محلي وشهادات QR للأعمال المرسومة يدوياً',
    homeDescription:
      'أداة مفتوحة المصدر ومحلية بالكامل لإثبات أصالة الأعمال الفنية المرسومة يدوياً بتوقيعات Ed25519 وفحص SHA-256 دون تسجيل حساب أو رفع الصور إلى أي خادم.',
  },
};

export interface EdgeSeoPatch {
  locale: LocaleSeoMeta;
  canonicalUrl: string;
  isHomePath: boolean;
}

/**
 * Resolves a validated locale and self-referencing canonical URL for `?hl=<locale>`.
 * Returns `null` when no supported `?hl=` query parameter is present (leave static HTML untouched).
 */
export function resolveEdgeSeoPatch(url: URL): EdgeSeoPatch | null {
  const hl = url.searchParams.get('hl');
  if (!hl) return null;

  const locale = SUPPORTED_LOCALES[hl];
  if (!locale) return null;

  const normalizedPath = url.pathname === '/index.html' ? '/' : url.pathname || '/';
  const canonicalUrl = `${CANONICAL_ORIGIN}${normalizedPath}?hl=${encodeURIComponent(locale.lang)}`;
  const isHomePath = normalizedPath === '/';

  return {
    locale,
    canonicalUrl,
    isHomePath,
  };
}
