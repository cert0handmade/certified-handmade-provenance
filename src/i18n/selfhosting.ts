import type { SupportedLocale } from '../core/storage/consent';

export interface SelfHostingTranslations {
  badge: string;
  title: string;
  subtitle: string;
  sourceCta: string;
  installTitle: string;
  installHint: string;
  copyLabel: string;
  copiedLabel: string;
  requirementsTitle: string;
  requirements: readonly string[];
  deployTitle: string;
  deployBody: string;
  securityTitle: string;
  securityBody: string;
  docsCta: string;
}

const EN_SELF_HOSTING: SelfHostingTranslations = {
  badge: 'Source-Only · Web/PWA · MIT',
  title: 'Self-Host from Source',
  subtitle:
    'Official distribution is the Web/PWA app and the GitHub source repository only. There are no prebuilt desktop binaries or offline packages: download the source, build locally with Node.js 22, and deploy on your own infrastructure.',
  sourceCta: 'View source on GitHub',
  installTitle: 'Build and run (Node.js 22 LTS)',
  installHint:
    'Review the script first, then build without starting the server. Nothing is written outside --dir (default ~/certified-handmade).',
  copyLabel: 'Copy command',
  copiedLabel: 'Copied',
  requirementsTitle: 'Requirements',
  requirements: [
    'Node.js 22 LTS (tested baseline) and npm',
    'Any static host, or the bundled zero-dependency server',
    'HTTPS reverse proxy (Caddy/nginx) for a public origin',
  ],
  deployTitle: 'Deploy',
  deployBody:
    'Serve dist/ from any compatible static host, or keep the bundled server on loopback behind Caddy/nginx HTTPS. Google Drive sync is optional and requires your own authorized OAuth Client ID for your own origin.',
  securityTitle: 'Storage & security',
  securityBody:
    'Browser storage is origin-isolated. Before switching origins, export encrypted .chkey.json (keys) and .chmvault.json (Proof Vault) backups and restore them on the new origin. Never delete your IndexedDB or private keys. New QR issuance and Nostr proof lookup need network access; local signing and verification do not.',
  docsCta: 'Read the self-hosting docs',
};

const JA_SELF_HOSTING: SelfHostingTranslations = {
  badge: 'ソース配布のみ · Web/PWA · MIT',
  title: 'ソースからセルフホスト',
  subtitle:
    '公式配布は Web/PWA アプリと GitHub のソースコードのみです。デスクトップ用のビルド済みバイナリやオフラインパッケージは提供しません。ソースを取得し、Node.js 22 でローカルビルドして、ご自身のインフラへ配備してください。',
  sourceCta: 'GitHub でソースを見る',
  installTitle: 'ビルドと起動（Node.js 22 LTS）',
  installHint:
    'スクリプトの内容を確認してから、サーバーを起動せずにビルドできます。書き込みは --dir（既定: ~/certified-handmade）内だけです。',
  copyLabel: 'コマンドをコピー',
  copiedLabel: 'コピーしました',
  requirementsTitle: '必要なもの',
  requirements: [
    'Node.js 22 LTS（検証済みの基準）と npm',
    '任意の静的ホスティング、または同梱の依存ゼロサーバー',
    '公開オリジン用の HTTPS リバースプロキシ（Caddy/nginx）',
  ],
  deployTitle: '配備',
  deployBody:
    'dist/ を互換性のある静的ホストへ配備するか、同梱サーバーをループバックのまま Caddy/nginx の HTTPS 背後に置きます。Google Drive 同期は任意で、ご自身のオリジン用に認可した OAuth クライアント ID が必要です。',
  securityTitle: '保存領域とセキュリティ',
  securityBody:
    'ブラウザ保存領域はオリジンごとに分離されています。オリジンを移す前に、暗号化した .chkey.json（鍵）と .chmvault.json（Proof Vault）のバックアップを書き出し、新しいオリジンで復元してください。IndexedDB や秘密鍵を削除しないでください。新しい QR の発行と Nostr 証明の検索にはネットワーク接続が必要ですが、ローカルでの署名・検証には不要です。',
  docsCta: 'セルフホストのドキュメントを読む',
};

export const SELF_HOSTING_I18N: Record<SupportedLocale, SelfHostingTranslations> = {
  en: EN_SELF_HOSTING,
  ja: JA_SELF_HOSTING,
  'zh-CN': {
    ...EN_SELF_HOSTING,
    badge: '仅源码 · Web/PWA · MIT',
    title: '从源码自托管',
    subtitle:
      '官方分发仅包含 Web/PWA 应用与 GitHub 源码。不提供预编译桌面二进制或离线包：请下载源码，使用 Node.js 22 本地构建后部署到你自己的基础设施。',
    sourceCta: '在 GitHub 查看源码',
    installHint: '先审阅脚本，然后只构建、不启动服务器。写入仅限 --dir（默认 ~/certified-handmade）。',
    requirementsTitle: '环境要求',
    deployTitle: '部署',
    securityTitle: '存储与安全',
  },
  'zh-TW': {
    ...EN_SELF_HOSTING,
    badge: '僅原始碼 · Web/PWA · MIT',
    title: '從原始碼自架',
    subtitle:
      '官方發佈僅包含 Web/PWA 應用與 GitHub 原始碼。不提供預先編譯的桌面執行檔或離線套件：請下載原始碼，使用 Node.js 22 在本機建置後部署到您自己的基礎設施。',
    sourceCta: '在 GitHub 檢視原始碼',
    installHint: '先檢閱腳本，然後只建置、不啟動伺服器。寫入僅限 --dir（預設 ~/certified-handmade）。',
    requirementsTitle: '環境需求',
    deployTitle: '部署',
    securityTitle: '儲存與安全',
  },
  ko: {
    ...EN_SELF_HOSTING,
    badge: '소스 전용 · Web/PWA · MIT',
    title: '소스에서 셀프 호스팅',
    subtitle:
      '공식 배포는 Web/PWA 앱과 GitHub 소스 코드뿐입니다. 미리 빌드된 데스크톱 바이너리나 오프라인 패키지는 제공하지 않습니다. 소스를 내려받아 Node.js 22로 로컬에서 빌드한 뒤 직접 인프라에 배포하세요.',
    sourceCta: 'GitHub에서 소스 보기',
    installHint: '스크립트를 먼저 검토한 뒤 서버를 시작하지 않고 빌드하세요. --dir(기본 ~/certified-handmade) 밖에는 아무것도 기록하지 않습니다.',
    requirementsTitle: '요구 사항',
    deployTitle: '배포',
    securityTitle: '저장소 및 보안',
  },
  ru: {
    ...EN_SELF_HOSTING,
    badge: 'Только исходники · Web/PWA · MIT',
    title: 'Самостоятельный хостинг из исходников',
    subtitle:
      'Официальное распространение — только веб-приложение Web/PWA и исходный код на GitHub. Готовых настольных бинарников и офлайн-пакетов нет: скачайте исходники, соберите локально на Node.js 22 и разверните на своей инфраструктуре.',
    sourceCta: 'Исходный код на GitHub',
    installHint: 'Сначала изучите скрипт, затем соберите без запуска сервера. Запись ведётся только внутри --dir (по умолчанию ~/certified-handmade).',
    requirementsTitle: 'Требования',
    deployTitle: 'Развёртывание',
    securityTitle: 'Хранение и безопасность',
  },
  uk: {
    ...EN_SELF_HOSTING,
    badge: 'Лише вихідний код · Web/PWA · MIT',
    title: 'Самостійний хостинг із вихідного коду',
    subtitle:
      'Офіційне розповсюдження — лише вебзастосунок Web/PWA та вихідний код на GitHub. Готових настільних бінарників чи офлайнпакетів немає: завантажте код, зберіть локально на Node.js 22 і розгорніть на власній інфраструктурі.',
    sourceCta: 'Вихідний код на GitHub',
    installHint: 'Спершу перегляньте скрипт, потім зберіть без запуску сервера. Запис лише всередині --dir (типово ~/certified-handmade).',
    requirementsTitle: 'Вимоги',
    deployTitle: 'Розгортання',
    securityTitle: 'Зберігання та безпека',
  },
  es: {
    ...EN_SELF_HOSTING,
    badge: 'Solo código · Web/PWA · MIT',
    title: 'Autoalojamiento desde el código',
    subtitle:
      'La distribución oficial es la aplicación Web/PWA y el código fuente en GitHub únicamente. No hay binarios de escritorio precompilados ni paquetes sin conexión: descarga el código, compílalo con Node.js 22 y despliégalo en tu infraestructura.',
    sourceCta: 'Ver el código en GitHub',
    installHint: 'Revisa el script y luego compila sin iniciar el servidor. Nada se escribe fuera de --dir (por defecto ~/certified-handmade).',
    requirementsTitle: 'Requisitos',
    deployTitle: 'Despliegue',
    securityTitle: 'Almacenamiento y seguridad',
  },
  fr: {
    ...EN_SELF_HOSTING,
    badge: 'Source uniquement · Web/PWA · MIT',
    title: 'Auto-hébergement depuis les sources',
    subtitle:
      "La distribution officielle se limite à l'application Web/PWA et au code source sur GitHub. Aucun binaire de bureau précompilé ni paquet hors ligne : téléchargez les sources, compilez avec Node.js 22 et déployez sur votre propre infrastructure.",
    sourceCta: 'Voir le code sur GitHub',
    installHint: 'Lisez le script, puis compilez sans démarrer le serveur. Rien n’est écrit hors de --dir (par défaut ~/certified-handmade).',
    requirementsTitle: 'Prérequis',
    deployTitle: 'Déploiement',
    securityTitle: 'Stockage et sécurité',
  },
  de: {
    ...EN_SELF_HOSTING,
    badge: 'Nur Quellcode · Web/PWA · MIT',
    title: 'Selbst hosten aus dem Quellcode',
    subtitle:
      'Offizielle Distribution ist ausschließlich die Web/PWA-App und der Quellcode auf GitHub. Es gibt keine vorgebauten Desktop-Binärdateien oder Offline-Pakete: Quellcode laden, mit Node.js 22 lokal bauen und auf eigener Infrastruktur betreiben.',
    sourceCta: 'Quellcode auf GitHub',
    installHint: 'Zuerst das Skript prüfen, dann ohne Serverstart bauen. Geschrieben wird nur innerhalb von --dir (Standard ~/certified-handmade).',
    requirementsTitle: 'Voraussetzungen',
    deployTitle: 'Bereitstellung',
    securityTitle: 'Speicher & Sicherheit',
  },
  pt: {
    ...EN_SELF_HOSTING,
    badge: 'Somente código · Web/PWA · MIT',
    title: 'Auto-hospedar a partir do código',
    subtitle:
      'A distribuição oficial é apenas o aplicativo Web/PWA e o código-fonte no GitHub. Não há binários de desktop pré-compilados nem pacotes offline: baixe o código, compile com Node.js 22 e implante na sua infraestrutura.',
    sourceCta: 'Ver o código no GitHub',
    installHint: 'Revise o script e compile sem iniciar o servidor. Nada é gravado fora de --dir (padrão ~/certified-handmade).',
    requirementsTitle: 'Requisitos',
    deployTitle: 'Implantação',
    securityTitle: 'Armazenamento e segurança',
  },
  it: {
    ...EN_SELF_HOSTING,
    badge: 'Solo sorgente · Web/PWA · MIT',
    title: 'Self-hosting dal codice sorgente',
    subtitle:
      "La distribuzione ufficiale è solo l'app Web/PWA e il codice sorgente su GitHub. Non esistono binari desktop precompilati né pacchetti offline: scarica il codice, compila con Node.js 22 e distribuisci sulla tua infrastruttura.",
    sourceCta: 'Vedi il codice su GitHub',
    installHint: 'Esamina lo script, poi compila senza avviare il server. Nulla viene scritto fuori da --dir (predefinito ~/certified-handmade).',
    requirementsTitle: 'Requisiti',
    deployTitle: 'Distribuzione',
    securityTitle: 'Archiviazione e sicurezza',
  },
  ar: {
    ...EN_SELF_HOSTING,
    badge: 'المصدر فقط · Web/PWA · MIT',
    title: 'الاستضافة الذاتية من المصدر',
    subtitle:
      'التوزيع الرسمي هو تطبيق Web/PWA وشيفرة المصدر على GitHub فقط. لا توجد ملفات تنفيذية سطحية مبنية مسبقًا ولا حزم دون اتصال: نزّل المصدر وابنِه محليًا باستخدام Node.js 22 ثم انشره على بنيتك التحتية.',
    sourceCta: 'عرض المصدر على GitHub',
    installHint: 'راجع السكربت أولًا ثم ابنِ دون تشغيل الخادم. لا يُكتب أي شيء خارج --dir (الافتراضي ~/certified-handmade).',
    requirementsTitle: 'المتطلبات',
    deployTitle: 'النشر',
    securityTitle: 'التخزين والأمان',
  },
};
