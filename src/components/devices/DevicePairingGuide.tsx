import { KeyRound, QrCode, ShieldCheck, Smartphone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../i18n/context';

/**
 * Three-step pairing guide shown at the top of /devices.
 *
 * The flows already existed in tabs, but a first-time visitor landed on
 * "This browser / Pair New Device" without knowing the order or that a code is
 * involved. This spells out show → scan/enter → approve, and says where the QR
 * and code come from.
 */
export function DevicePairingGuide() {
  const { locale } = useI18n();
  const isJa = locale === 'ja';

  const steps = isJa
    ? [
        {
          icon: <Smartphone className="h-4 w-4" aria-hidden="true" />,
          title: '1. 追加したい端末で「追加」を開く',
          body: 'この画面の「追加」タブに進み、端末名を入れてペアリング要求を作成します。',
        },
        {
          icon: <QrCode className="h-4 w-4" aria-hidden="true" />,
          title: '2. QR か確認コードを渡す',
          body: '表示された確認コード（QR）を、鍵を持つ端末へ読み取るか入力します。コードは短時間で失効します。',
        },
        {
          icon: <ShieldCheck className="h-4 w-4" aria-hidden="true" />,
          title: '3. 鍵を持つ端末で「承認」',
          body: '「承認」タブで要求を確認し、承認します。承認するまで相手の端末は何もできません。',
        },
      ]
    : [
        {
          icon: <Smartphone className="h-4 w-4" aria-hidden="true" />,
          title: '1. Open “Add” on the new device',
          body: 'Go to the “Add” tab, name the device, and create a pairing request.',
        },
        {
          icon: <QrCode className="h-4 w-4" aria-hidden="true" />,
          title: '2. Hand over the code or QR',
          body: 'Show the confirmation code (QR) and scan or type it on the device that holds your key. Codes expire quickly.',
        },
        {
          icon: <ShieldCheck className="h-4 w-4" aria-hidden="true" />,
          title: '3. Approve on the key-holding device',
          body: 'Review the request in the “Approve” tab and approve it. The new device can do nothing until you do.',
        },
      ];

  return (
    <section
      data-testid="device-pairing-guide"
      className="ga-card rounded-2xl p-4 sm:p-5 space-y-3 min-w-0"
    >
      <div className="flex items-start gap-2.5">
        <KeyRound className="h-5 w-5 shrink-0 ga-text-accent mt-0.5" aria-hidden="true" />
        <div className="space-y-1 min-w-0">
          <h2 className="text-sm sm:text-base font-semibold ga-text">
            {isJa ? '端末ペアリングの手順（3ステップ）' : 'How device pairing works (3 steps)'}
          </h2>
          <p className="text-[11px] sm:text-xs ga-text-secondary leading-relaxed">
            {isJa
              ? '秘密鍵は端末の外に出ません。新しい端末とは、確認コードの受け渡しと「承認」だけでつながります。'
              : 'Your private key never leaves its device. Pairing only exchanges a confirmation code and one approval.'}
          </p>
        </div>
      </div>

      <ol className="grid gap-2.5 sm:grid-cols-3 text-xs">
        {steps.map((step) => (
          <li
            key={step.title}
            className="rounded-xl border ga-border ga-surface-subtle p-3 space-y-1"
          >
            <p className="flex items-center gap-1.5 font-semibold ga-text">
              <span className="ga-text-accent shrink-0">{step.icon}</span>
              <span>{step.title}</span>
            </p>
            <p className="ga-text-secondary leading-relaxed">{step.body}</p>
          </li>
        ))}
      </ol>

      <p className="text-[11px] ga-text-muted leading-relaxed">
        {isJa ? '鍵そのものの管理は ' : 'Manage the key itself in '}
        <Link to="/keys" className="ga-text-accent underline underline-offset-4">
          /keys
        </Link>
        {isJa
          ? ' で行えます。端末を紛失した場合は、レジストリからその端末を取り消してください。'
          : '. If a device is lost, revoke it from the registry.'}
      </p>
    </section>
  );
}
