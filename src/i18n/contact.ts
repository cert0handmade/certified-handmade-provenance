import type { Locale } from './context';
import type { ContactTopic } from '../core/contact/formspree';

/**
 * Copy for the footer contact dialog.
 *
 * Only English and Japanese ship today; every other locale intentionally falls
 * back to English in `I18nProvider` until a translation is added here.
 */
export interface ContactTranslations {
  navLabel: string;
  title: string;
  subtitle: string;
  closeLabel: string;
  formAriaLabel: string;
  requiredHint: string;
  optionalHint: string;
  nameLabel: string;
  namePlaceholder: string;
  nameError: string;
  emailLabel: string;
  emailPlaceholder: string;
  emailError: string;
  topicLabel: string;
  topicPlaceholder: string;
  topicError: string;
  topics: Record<ContactTopic, string>;
  referenceLabel: string;
  referencePlaceholder: string;
  referenceHint: string;
  referenceAdd: string;
  referenceHide: string;
  messageLabel: string;
  messagePlaceholder: string;
  messageError: string;
  messageTooShort: string;
  consentPrefix: string;
  consentLinkLabel: string;
  consentAgreeLabel: string;
  consentError: string;
  submit: string;
  submitting: string;
  cancel: string;
  successTitle: string;
  successBody: string;
  successClose: string;
  successAgain: string;
  errorTitle: string;
  errorValidation: string;
  errorNetwork: string;
  errorTimeout: string;
  errorRateLimited: string;
  errorServer: string;
  offline: string;
  opensInNewTab: string;
}

const en: ContactTranslations = {
  navLabel: 'Contact',
  title: 'Contact',
  subtitle:
    'Questions, bug reports, licensing, or press — send a message and we’ll get back to you.',
  closeLabel: 'Close contact form',
  formAriaLabel: 'Contact form',
  requiredHint: 'required',
  optionalHint: 'optional',
  nameLabel: 'Name',
  namePlaceholder: 'Jane Doe',
  nameError: 'Please enter your name (up to 100 characters).',
  emailLabel: 'Email',
  emailPlaceholder: 'you@example.com',
  emailError: 'Please enter a valid email address so we can reply.',
  topicLabel: 'Topic',
  topicPlaceholder: 'Choose a topic',
  topicError: 'Please choose a topic.',
  topics: {
    bug: 'Bug report',
    feature: 'Feature request',
    license: 'Commercial use / license',
    artwork: 'Artwork or certificate',
    press: 'Press / media',
    other: 'Something else',
  },
  referenceLabel: 'Artwork or certificate ID',
  referencePlaceholder: 'e.g. artwork title / chm_…',
  referenceHint: 'Add this if your message is about a specific artwork.',
  referenceAdd: 'Add an artwork or certificate ID',
  referenceHide: 'Hide artwork or certificate ID',
  messageLabel: 'Message',
  messagePlaceholder: 'How can we help?',
  messageError: 'Please enter a message.',
  messageTooShort: 'Please write at least 10 characters.',
  consentPrefix:
    'Your message is sent to the maintainer through Formspree, a third-party form service, and is used only to reply to you. I agree to the ',
  consentLinkLabel: 'Privacy Policy',
  consentAgreeLabel: '.',
  consentError: 'Please agree to the Privacy Policy before sending.',
  submit: 'Send message',
  submitting: 'Sending…',
  cancel: 'Cancel',
  successTitle: 'Message sent',
  successBody:
    'Thanks for reaching out. We’ll review your message and reply by email if a response is needed.',
  successClose: 'Close',
  successAgain: 'Send another message',
  errorTitle: 'Message not sent',
  errorValidation: 'Please check the highlighted fields and try again.',
  errorNetwork: 'A network error occurred. Check your connection and try again.',
  errorTimeout: 'The request timed out. Check your connection and try again.',
  errorRateLimited: 'Too many messages in a short time. Please wait a moment and try again.',
  errorServer: 'Something went wrong on the server. Please try again later.',
  offline: 'You’re offline, so the message can’t be sent. Check your connection and try again.',
  opensInNewTab: 'opens in a new tab',
};

const ja: ContactTranslations = {
  navLabel: 'お問い合わせ',
  title: 'お問い合わせ',
  subtitle: 'ご意見・不具合のご報告・商用利用のご相談など、お気軽にご連絡ください。',
  closeLabel: 'お問い合わせフォームを閉じる',
  formAriaLabel: 'お問い合わせフォーム',
  requiredHint: '必須',
  optionalHint: '任意',
  nameLabel: 'お名前',
  namePlaceholder: '例: 山田 花子',
  nameError: 'お名前を入力してください（100文字以内）。',
  emailLabel: 'メールアドレス',
  emailPlaceholder: 'you@example.com',
  emailError: '返信先のメールアドレスを正しく入力してください。',
  topicLabel: 'お問い合わせの種類',
  topicPlaceholder: '選択してください',
  topicError: 'お問い合わせの種類を選択してください。',
  topics: {
    bug: '不具合の報告',
    feature: '機能のご提案',
    license: '商用利用・ライセンス',
    artwork: '作品・証明書について',
    press: '取材・メディア',
    other: 'その他',
  },
  referenceLabel: '作品ID・証明書ID',
  referencePlaceholder: '例: 作品名 / chm_…',
  referenceHint: '特定の作品についてのご連絡の場合に入力してください。',
  referenceAdd: '作品ID・証明書IDを追加',
  referenceHide: '作品ID・証明書IDを閉じる',
  messageLabel: 'メッセージ',
  messagePlaceholder: 'お問い合わせ内容をご記入ください。',
  messageError: 'メッセージを入力してください。',
  messageTooShort: 'メッセージは10文字以上で入力してください。',
  consentPrefix:
    '送信内容はフォーム送信サービス「Formspree」を経由して運営者に送信され、返信のためにのみ利用されます。',
  consentLinkLabel: 'プライバシーポリシー',
  consentAgreeLabel: 'に同意します。',
  consentError: '送信前にプライバシーポリシーへの同意が必要です。',
  submit: '送信する',
  submitting: '送信中…',
  cancel: 'キャンセル',
  successTitle: '送信しました',
  successBody:
    'お問い合わせありがとうございます。内容を確認のうえ、必要に応じてメールでご連絡します。',
  successClose: '閉じる',
  successAgain: '別の内容を送信する',
  errorTitle: '送信できませんでした',
  errorValidation: '入力内容をご確認のうえ、もう一度送信してください。',
  errorNetwork: '通信エラーが発生しました。接続を確認して、もう一度お試しください。',
  errorTimeout: '送信がタイムアウトしました。通信状況を確認して、もう一度お試しください。',
  errorRateLimited: '短時間に送信が集中しています。しばらく待ってから再度お試しください。',
  errorServer: 'サーバーで問題が発生しました。時間をおいて再度お試しください。',
  offline: 'オフラインのため送信できません。インターネット接続を確認してください。',
  opensInNewTab: '新しいタブで開きます',
};

export const CONTACT_I18N: Partial<Record<Locale, ContactTranslations>> & {
  en: ContactTranslations;
} = {
  en,
  ja,
};
