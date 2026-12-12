import type { SupportedLocale } from '../core/storage/consent';

export interface SimpleTranslations {
  mode: {
    simpleLabel: string;
    advancedLabel: string;
    switchGroupAria: string;
    switchToAdvancedHint: string;
    switchToSimpleHint: string;
  };
  header: {
    languageAria: string;
    openAdvancedNav: string;
    closeAdvancedNav: string;
    activeKeyLabel: string;
    noKeyYet: string;
    storedKeysCount: string;
    offlineReadyLabel: string;
    specNavLabel: string;
    offlineNavLabel: string;
  };
  home: {
    headline: string;
    heroQualifier: string;
    subline: string;
    localOnlyBadge: string;
    localOnlyTipLabel: string;
    localOnlyTipText: string;
    createCardTitle: string;
    createCardDesc: string;
    verifyCardTitle: string;
    verifyCardDesc: string;
    sampleDemoLink: string;
    exchangeFooterLink: string;
    switchToAdvancedLink: string;
  };
  create: {
    pageTitle: string;
    pageSubtitle: string;
    step1Title: string;
    step1Prompt: string;
    step1Hint: string;
    step2Title: string;
    artistNameLabel: string;
    artistNamePlaceholder: string;
    titleLabel: string;
    titlePlaceholder: string;
    licenseLabel: string;
    qrStyleLabel: string;
    qrStyleTipLabel: string;
    qrStyleTipText: string;
    styleOuterTitle: string;
    styleOuterDesc: string;
    styleInsideTitle: string;
    styleInsideDesc: string;
    localTrustNote: string;
    step3Cta: string;
    stampingBusy: string;
    celebrationTitle: string;
    celebrationSubtitle: string;
    redownloadBtn: string;
    shareBtn: string;
    verifyNowBtn: string;
    backupCardTitle: string;
    backupTipLabel: string;
    backupTipText: string;
    backupReadyBtn: string;
    backupPassPlaceholder: string;
    backupCreateAndSaveBtn: string;
    backupSavedBadge: string;
    backupShortPassError: string;
    onlineQrNote: string;
    backupReminderTitle: string;
    backupReminderBody: string;
    backupReminderBodyNoFile: string;
    /** Persistent /create guardrail when the active key has no fresh export. */
    backupNoticeStale: string;
    backupNoticeDismiss: string;
    signedOnDevice: string;
    verificationLinkReady: string;
    snsGuideTitle: string;
    snsGuideBody: string;
    snsGuideKeepOriginalTitle: string;
    snsGuideKeepOriginalBody: string;
    snsGuideShareLinkTitle: string;
    snsGuideShareLinkBody: string;
    snsGuidePlatforms: string;
    snsGuideCopyLinkBtn: string;
    snsGuideCopyLinkDone: string;
    snsGuideDownloadProofBtn: string;
    snsGuideQrLabel: string;
    snsPendingTitle: string;
    snsPendingBody: string;
    snsRetryBtn: string;
    snsRetryBusy: string;
    snsRetrySuccess: string;
    snsRetryError: string;
    snsOfflineBadge: string;
    snsMasterFileBadge: string;
    technicalDetailsLabel: string;
    technicalProtocolLabel: string;
    technicalFingerprintLabel: string;
    technicalRelayLabel: string;
    technicalIpfsLabel: string;
    technicalQrLabel: string;
    technicalQrPending: string;
  };
  verify: {
    pageTitle: string;
    pageSubtitle: string;
    sampleTryBtn: string;
    scanningLabel: string;
    verdictPassTitle: string;
    verdictPassDesc: string;
    verdictPassTipLabel: string;
    verdictPassTipText: string;
    verdictSnsTitle: string;
    verdictSnsDesc: string;
    verdictSnsTipLabel: string;
    verdictSnsTipText: string;
    verdictWarnTitle: string;
    verdictWarnDesc: string;
    verdictWarnTipText: string;
    verdictInvalidTitle: string;
    verdictInvalidDesc: string;
    verdictInvalidTipText: string;
    verdictNoSealTitle: string;
    verdictNoSealDesc: string;
    nextOriginalBtn: string;
    nextSnsGuideBtn: string;
    safeFileNote: string;
    artistPillLabel: string;
    titlePillLabel: string;
    licensePillLabel: string;
    expandDetailsBtn: string;
    collapseDetailsBtn: string;
    tryAnotherBtn: string;
    technicalDetailsLabel: string;
    technicalSignatureLabel: string;
    technicalIntegrityLabel: string;
    technicalProtocolLabel: string;
    technicalFingerprintLabel: string;
    technicalHashLabel: string;
    technicalProofSizeLabel: string;
    snsRecoveryTitle: string;
    snsRecoveryBody: string;
    snsRecoveryKeepOriginal: string;
    snsRecoveryOriginalBtn: string;
    snsRecoveryPasteLinkBtn: string;
    snsRecoveryScanBtn: string;
    snsRecoveryPasteHint: string;
  };
  onboarding: {
    progressAria: string;
    step1: string;
    step2: string;
    step3: string;
    keyTitle: string;
    keySubtitle: string;
    nameLabel: string;
    namePlaceholder: string;
    nameHint: string;
    passLabel: string;
    passPlaceholder: string;
    passHint: string;
    passShow: string;
    passHide: string;
    createBtn: string;
    creatingBtn: string;
    backupTitle: string;
    backupSubtitle: string;
    checklistPass: string;
    checklistSave: string;
    checklistVerify: string;
    downloadBtn: string;
    downloadedBtn: string;
    verifyLabel: string;
    verifyPlaceholder: string;
    verifyFileBtn: string;
    verifyBtn: string;
    verifyingBtn: string;
    fileChosen: string;
    noFileChosen: string;
    verifiedTitle: string;
    verifiedSubtitle: string;
    exportedTitle: string;
    exportedSubtitle: string;
    startBtn: string;
    whyBackup: string;
    whyBackupText: string;
    legacyWarn: string;
    legacyRestartBtn: string;
    verifyFail: string;
    keyCreatedStatus: string;
    backupSavedStatus: string;
    backupVerifiedStatus: string;
    restoreToggle: string;
    restorePassPlaceholder: string;
    restoreFileBtn: string;
    restoreFailed: string;
    /** Step-2 gate: export OR re-open the file before Start unlocks. */
    continueBtn: string;
    continueHint: string;
    startBlockedHint: string;
    verifyOnlyTitle: string;
    verifyOnlyHint: string;
    verifyOnlyBtn: string;
    verifyOnlyOptional: string;
    /** Step-2 ownership warning shown before the download action. */
    backupOwnershipTitle: string;
    backupOwnershipBody: string;
    /** Explicit "stored outside this device" confirmation after download. */
    savedConfirmLabel: string;
    savedConfirmHint: string;
  };
  firstRun: {
    badge: string;
    title: string;
    subtitle: string;
    boundaryNote?: string;
    privacyNote?: string;
    step1Title: string;
    step1Desc: string;
    step2Title: string;
    step2Desc: string;
    step3Title: string;
    step3Desc: string;
    trustLocal: string;
    trustNoUpload: string;
    trustFree: string;
    previewTitle: string;
    previewSubtitle: string;
    previewSectionTitle: string;
    previewSectionBody: string;
    previewDemoBadge: string;
    previewVerified: string;
    previewVerifiedHint: string;
    previewSignerLabel: string;
    previewSigner: string;
    previewArtworkLabel: string;
    previewArtwork: string;
    previewTimeLabel: string;
    previewTime: string;
    previewFingerprintLabel: string;
    previewFingerprint: string;
    previewQrLabel: string;
    previewReplay: string;
    previewChecking: string;
    previewDemoNote: string;
    previewTryReal: string;
    previewTryRealHint: string;
    createKeyCta: string;
    snsNoteLabel: string;
    snsNoteBody: string;
    snsNoteRecommendation: string;
  };
  advancedTips: {
    ed25519Label: string;
    ed25519Text: string;
    canonicalRgbaLabel: string;
    canonicalRgbaText: string;
    protocolModesLabel: string;
    protocolModesText: string;
    exchangeLabel: string;
    exchangeText: string;
    driveVaultLabel: string;
    driveVaultText: string;
  };
  driveBackup: {
    chooseTitle: string;
    optionDriveTitle: string;
    optionDriveBadge: string;
    optionDriveDesc: string;
    optionDriveBtn: string;
    optionDriveSavingBtn: string;
    optionDriveDoneBtn: string;
    optionLocalTitle: string;
    optionLocalBadge: string;
    optionLocalDesc: string;
    optionLocalBtn: string;
    optionLocalDoneBtn: string;
    passphraseWarningTitle: string;
    passphraseWarningBody: string;
    statusDriveBackedUpPrefix: string;
    statusLocalBackedUpPrefix: string;
    statusNotBackedUp: string;
    testRestoreTitle: string;
    testRestoreHint: string;
    testRestorePassPlaceholder: string;
    testRestoreBtn: string;
    testRestoreBusyBtn: string;
    testRestoreOk: string;
    testRestoreFail: string;
    restoreFromDriveBtn: string;
    restoreFromDriveLoading: string;
    restoreFromDriveEmpty: string;
    restoreFromDriveSelectHint: string;
    restoreFromDriveSubmitBtn: string;
    restoreFromDriveOk: string;
    driveUnavailableHint: string;
  };
  useCases: {
    title: string;
    items: [string, string, string, string];
    snsNoticeTitle: string;
    snsNoticeBody: string;
  };
}

const enSimple: SimpleTranslations = {
  mode: {
    simpleLabel: 'Simple',
    advancedLabel: 'Advanced',
    switchGroupAria: 'Switch between Simple and Advanced mode',
    switchToAdvancedHint: 'Switch to Advanced Mode',
    switchToSimpleHint: 'Back to Simple Mode',
  },
  header: {
    languageAria: 'Language',
    openAdvancedNav: 'Menu & Tools',
    closeAdvancedNav: 'Close menu',
    activeKeyLabel: 'Active key',
    noKeyYet: 'Auto-ready',
    storedKeysCount: 'keys',
    offlineReadyLabel: 'Offline: sign & verify',
    specNavLabel: 'Spec',
    offlineNavLabel: 'Offline',
  },
  home: {
    headline: 'Tamper-evident signatures for your artwork. Keep handmade provenance verifiable.',
    heroQualifier:
      'A signature proves which key signed the file and that the bytes have not changed since — not who held the pen, and not that no AI was involved.',
    subline:
      'Not an AI detector, anti-repost DRM, or legal copyright proof. Verifies that a signed file has not been altered and confirms the signing key holder.',
    localOnlyBadge: '100% Local on Your Device',
    localOnlyTipLabel: 'About local-only processing',
    localOnlyTipText:
      'Everything runs 100% inside your device. Your artwork is never uploaded to any server.',
    createCardTitle: 'Certify Artwork',
    createCardDesc: 'Stamp your invisible seal & QR onto your drawing in seconds.',
    verifyCardTitle: 'Verify Artwork',
    verifyCardDesc: 'Check if an image is authentic and hasn’t been altered.',
    sampleDemoLink: 'Try "Verify Artwork" with a sample drawing',
    exchangeFooterLink: 'Artist Key Exchange',
    switchToAdvancedLink: 'Switch to Advanced Mode',
  },
  create: {
    pageTitle: 'Sign My Drawing',
    pageSubtitle: 'Pick an image, enter your name, and stamp your seal.',
    step1Title: '1. Choose your drawing',
    step1Prompt: 'Tap or drop your drawing here',
    step1Hint: 'Multi-layer working file (.psd, .clip, .procreate, .kra, .af) — merged 100% locally, never uploaded.',
    step2Title: '2. Your name & seal style',
    artistNameLabel: 'Artist Name',
    artistNamePlaceholder: 'e.g. Sakura',
    titleLabel: 'Artwork Title (optional)',
    titlePlaceholder: 'e.g. Moonlight Sketch',
    licenseLabel: 'Sharing Rule',
    qrStyleLabel: 'Where should the seal go?',
    qrStyleTipLabel: 'About seal styles',
    qrStyleTipText:
      "'Outer QR Frame' leaves every pixel of your art untouched. 'In-Image QR' helps your seal survive social media compression!",
    styleOuterTitle: 'Outer QR Frame (Recommended)',
    styleOuterDesc: 'Adds a clean frame outside your art with 0% pixel change.',
    styleInsideTitle: 'In-Image QR (For Social Media)',
    styleInsideDesc: 'Blends a soft translucent seal inside the corner.',
    localTrustNote: '100% local processing in your browser — artwork & private keys stay on your device.',
    step3Cta: 'Sign My Drawing',
    stampingBusy: 'Stamping your seal…',
    celebrationTitle: 'Your signed artwork is ready!',
    celebrationSubtitle: 'Your PNG download started automatically. Keep a spare key just in case.',
    redownloadBtn: 'Download Again',
    shareBtn: 'Share Artwork',
    verifyNowBtn: 'Verify This Artwork',
    backupCardTitle: 'Save Recovery Key (.chkey.json)',
    backupTipLabel: 'About the recovery key',
    backupTipText:
      "This secret backup file lets you prove you're the original artist even if you switch devices or clear browser data.",
    backupReadyBtn: 'Save Recovery Key (.chkey.json)',
    backupPassPlaceholder: 'Create a secret password (8+ chars)',
    backupCreateAndSaveBtn: 'Lock & Save Recovery Key',
    backupSavedBadge: 'Recovery key saved',
    backupShortPassError: 'Please enter at least 8 characters to protect your backup.',
    onlineQrNote:
      'A quick internet connection is needed to create a new QR. Only the signed, encrypted proof leaves your device — never your drawing or your private key.',
    backupReminderTitle: 'Save your artist key before you sign',
    backupReminderBody:
      'Keep the backup file somewhere safe, like a USB drive or a private cloud folder. If this browser is cleared, that file is the only way back into your artist identity.',
    backupReminderBodyNoFile:
      'This key was made without a backup password, so it cannot be saved later. You can keep signing on this device, or create a new key with a backup.',
    backupNoticeStale:
      'Your signing key changed since the last backup. Save a fresh .chkey.json so you can keep signing as the same artist.',
    backupNoticeDismiss: 'Dismiss for this session',
    signedOnDevice: 'Signed on this device',
    verificationLinkReady: 'Verification link ready',
    snsGuideTitle: 'How to share safely on social media',
    snsGuideBody:
      'Keep this original signed PNG (and the .chmproof file) as your master proof. Social apps re-compress images and remove the hidden signature, so the uploaded copy may not verify on its own.',
    snsGuideKeepOriginalTitle: '1. Keep your original',
    snsGuideKeepOriginalBody:
      'Store the downloaded PNG and the portable proof file somewhere safe. This is the copy that proves authorship exactly.',
    snsGuideShareLinkTitle: '2. Share this link or QR too',
    snsGuideShareLinkBody:
      'When you post the compressed copy on X, Instagram, or Bluesky, add this verification link (or the QR image) so viewers can check the original.',
    snsGuidePlatforms: 'Works alongside X, Instagram, Bluesky, Pixiv, and Mastodon.',
    snsGuideCopyLinkBtn: 'Copy verification link',
    snsGuideCopyLinkDone: 'Link copied',
    snsGuideDownloadProofBtn: 'Save portable proof (.chproof.json)',
    snsGuideQrLabel: 'QR code for this artwork verification link',
    snsPendingTitle: 'Saved on this device — the online QR is not published yet',
    snsPendingBody:
      'The online check could not be completed, so your artwork and proof were saved locally with an offline proof. Retry when you are back online to create a short shareable link.',
    snsRetryBtn: 'Retry online QR publication',
    snsRetryBusy: 'Publishing proof…',
    snsRetrySuccess: 'Your verification link is ready to share.',
    snsRetryError:
      'The online check still could not be completed. Your local file is safe — try again in a few minutes.',
    snsOfflineBadge: 'Offline backup',
    snsMasterFileBadge: 'Master file',
    technicalDetailsLabel: 'Certificate Details',
    technicalProtocolLabel: 'Certificate format',
    technicalFingerprintLabel: 'Author ID',
    technicalRelayLabel: 'Certificate storage',
    technicalIpfsLabel: 'Backup mirror',
    technicalQrLabel: 'Seal QR',
    technicalQrPending: 'Waiting for online publication',
  },
  verify: {
    pageTitle: 'Check an Image',
    pageSubtitle: 'Drop a signed artwork or scan a QR code to verify.',
    sampleTryBtn: 'Try a sample artwork',
    scanningLabel: 'Scanning artwork seal…',
    verdictPassTitle: 'The artist signature matches',
    verdictPassDesc: 'The pixels match the signed original exactly.',
    verdictPassTipLabel: 'How this check works',
    verdictPassTipText:
      'We compared the signature with the image pixels. Both match the signed original.',
    verdictSnsTitle: 'Signature is valid (image differs from the original)',
    verdictSnsDesc:
      'Social platforms and screenshots can re-save an image and change its pixels. The artwork itself is not broken. The QR signature is valid, and the artist and rules were confirmed.',
    verdictSnsTipLabel: 'Why the pixels differ',
    verdictSnsTipText:
      'Social apps shrink and re-save images automatically. The artwork itself is not broken. Use the in-image QR when posting.',
    verdictWarnTitle: 'No certificate QR found or readable',
    verdictWarnDesc:
      'The image may be small, cropped, or blurred. The image itself is not broken.',
    verdictWarnTipText:
      'Try the original PNG, a larger copy, or paste the proof link instead.',
    verdictInvalidTitle: 'This QR does not belong to this image',
    verdictInvalidDesc:
      'The signature and the image are not linked. A QR from a different image may have been mixed in.',
    verdictInvalidTipText: 'Check the original file, or ask the artist to confirm.',
    verdictNoSealTitle: 'No certificate QR in this image',
    verdictNoSealDesc:
      'This image does not contain a signed QR. It may have been cropped out.',
    nextOriginalBtn: 'Check the original PNG',
    nextSnsGuideBtn: 'View the guide',
    safeFileNote: 'Your original file is unchanged.',
    artistPillLabel: 'Artist',
    titlePillLabel: 'Title',
    licensePillLabel: 'Rule',
    expandDetailsBtn: 'Show Detailed Verification Data',
    collapseDetailsBtn: 'Hide Detailed Verification Data',
    tryAnotherBtn: 'Check Another Image',
    technicalDetailsLabel: 'Certificate Details',
    technicalSignatureLabel: 'Digital signature',
    technicalIntegrityLabel: 'Tamper check',
    technicalProtocolLabel: 'Certificate format',
    technicalFingerprintLabel: 'Author ID',
    technicalHashLabel: 'Image check code',
    technicalProofSizeLabel: 'Certificate size',
    snsRecoveryTitle: 'This looks like a social-media copy',
    snsRecoveryBody:
      'X, Instagram, Bluesky, and screenshots often strip the embedded signature and re-encode pixels. The artwork is not necessarily fake — the uploaded copy simply no longer carries the proof.',
    snsRecoveryKeepOriginal:
      'Your original signed PNG still works. Keep it as the master file and share the verification link next to compressed posts.',
    snsRecoveryOriginalBtn: 'Choose my original PNG',
    snsRecoveryPasteLinkBtn: 'Paste verification link',
    snsRecoveryScanBtn: 'Scan QR code',
    snsRecoveryPasteHint:
      'Paste the /p/#… or /verify#proof=… link, or scan the QR from the artist’s post.',
  },
  onboarding: {
    progressAria: 'Setup progress',
    step1: '1. Key',
    step2: '2. Backup',
    step3: '3. Start',
    keyTitle: 'Create your signing key',
    keySubtitle: 'It is made inside this device and is never uploaded.',
    nameLabel: 'Artist name (nickname)',
    namePlaceholder: 'e.g. Sakura',
    nameHint: 'Use a pen name, not your real name or school name.',
    passLabel: 'Backup passphrase',
    passPlaceholder: 'At least 8 characters',
    passHint:
      '12 characters or more is safer. You will need this to restore the key — if you lose both the passphrase and the backup file, the key cannot be recovered by anyone, including us.',
    passShow: 'Show passphrase',
    passHide: 'Hide passphrase',
    createBtn: 'Create my key',
    creatingBtn: 'Creating…',
    backupTitle: 'Back it up before you sign',
    backupSubtitle: 'Save this backup to keep signing with the same key on another device. Past certificates can still be checked without it.',
    checklistPass: 'Passphrase set',
    checklistSave: 'Backup file saved',
    checklistVerify: 'Backup re-opened and matched',
    downloadBtn: 'Save .chkey.json',
    downloadedBtn: 'Saved — verify or continue',
    verifyLabel: 'Passphrase for this backup',
    verifyPlaceholder: 'Enter the passphrase again',
    verifyFileBtn: 'Choose the saved .chkey.json',
    verifyBtn: 'Confirm backup',
    verifyingBtn: 'Checking…',
    fileChosen: 'File selected',
    noFileChosen: 'No file selected yet',
    verifiedTitle: 'Backup confirmed',
    verifiedSubtitle: 'You are ready to certify your first artwork.',
    exportedTitle: 'Backup saved',
    exportedSubtitle: 'You can start signing. Re-open the file later if you want to double-check it.',
    startBtn: 'Certify an artwork',
    whyBackup: 'Why is this required?',
    whyBackupText: 'The backup file is the only way to restore this key. We ask once, before any artwork depends on it.',
    legacyWarn: 'This key cannot be backed up. You can keep it on this device and create a separate key with a backup.',
    legacyRestartBtn: 'Create a new key with a backup',
    verifyFail: 'That file did not open with this passphrase. Check the passphrase, or choose the file you saved.',
    keyCreatedStatus: 'Key created. Next, back it up.',
    backupSavedStatus: 'Backup saved. Now confirm that it opens.',
    backupVerifiedStatus: 'Backup confirmed.',
    restoreToggle: 'Restore from a backup file',
    restorePassPlaceholder: 'Backup passphrase',
    restoreFileBtn: 'Select .chkey.json',
    restoreFailed: 'Could not restore from this file.',
    continueBtn: 'I saved it — continue',
    continueHint:
      'This file is the only way back to this key. Re-open it now if you want extra certainty.',
    startBlockedHint: 'Save .chkey.json and confirm where you kept it before continuing.',
    verifyOnlyTitle: 'Verify backup only (recommended)',
    verifyOnlyHint:
      'This checks that the file you saved opens with your passphrase. It never changes, replaces, or uploads your key.',
    verifyOnlyBtn: 'Verify backup only',
    verifyOnlyOptional:
      'Optional — confirming where you saved the file is enough to continue; re-opening it is safer.',
    backupOwnershipTitle: 'This file is your artist seal.',
    backupOwnershipBody:
      'If it disappears when you clear browser data, lose this device, or switch computers, you can no longer prove yourself as the same artist. Keep a copy outside this device — cloud storage, a USB drive, or an external disk.',
    savedConfirmLabel: 'I saved the downloaded .chkey.json somewhere outside this device',
    savedConfirmHint: 'Tick this box to unlock Continue.',
  },
  firstRun: {
    badge: '30-second tour',
    title: 'Attach a tamper-evident signature that anyone can verify against your public key.',
    subtitle:
      'Certified Handmade signs the artwork inside this browser. Fans and clients can check it offline — no account, no upload, no server.',
    boundaryNote:
      'Signatures verify cryptographic integrity of the signed pixels and key possession. They do not prove hand-drawing, absence of AI tools, or legal copyright ownership.',
    privacyNote:
      'Privacy note: artwork and private keys stay on your device. Compact online QR issuance requires internet access and public relays; self-contained offline proof formats remain available without internet.',
    step1Title: 'Create a key on this device',
    step1Desc: 'Made locally in your browser and never uploaded.',
    step2Title: 'Sign your PNG',
    step2Desc: 'A small QR proof is embedded into the image itself.',
    step3Title: 'Share the proof',
    step3Desc: 'A scan or link shows “authentic” to anyone — even offline.',
    trustLocal: '100% local',
    trustNoUpload: 'No upload',
    trustFree: 'Free & open source',
    previewTitle: 'What the receiving side sees',
    previewSubtitle: 'The verification card after a successful check.',
    previewSectionTitle: 'Preview the receiving experience',
    previewSectionBody:
      'After you hand over an artwork, fans and clients see a proof card like this — even offline.',
    previewDemoBadge: 'Sample',
    previewVerified: 'Tamper check passed',
    previewVerifiedHint: 'Signature and pixels match the original.',
    previewSignerLabel: 'Artist',
    previewSigner: 'Sakura Ito',
    previewArtworkLabel: 'Artwork',
    previewArtwork: 'Morning Garden',
    previewTimeLabel: 'Signed',
    previewTime: '2026-12-04 09:12 JST',
    previewFingerprintLabel: 'Author ID',
    previewFingerprint: '9F3A 71C2 5E08 B4D1',
    previewQrLabel: 'Offline proof QR',
    previewReplay: 'Replay check',
    previewChecking: 'Checking pixels…',
    previewDemoNote: 'Demo display. No real artwork or personal data is shown.',
    previewTryReal: 'Try a real sample',
    previewTryRealHint: 'No key needed — experience verification first before creating a key.',
    createKeyCta: 'Create artist identity',
    snsNoteLabel: 'Posting on X / Instagram? Read this first',
    snsNoteBody:
      'Platforms like X (Twitter) and Instagram automatically recompress uploaded images, which alters the PNG pixel hash (SHA-256) and can prevent an exact "Tamper check passed" match.',
    snsNoteRecommendation:
      'In practice, include your verification link (https://www.certified-handmade.com/p/#…) alongside social posts, share the original lossless PNG on non-recompressing platforms (portfolio, BOOTH, FANBOX, personal site), or let viewers scan the embedded QR code.',
  },
  advancedTips: {
    ed25519Label: 'About Ed25519 keys',
    ed25519Text:
      'Ed25519 signs proofs locally in WebCrypto/noble-ed25519 so your private key never leaves IndexedDB.',
    canonicalRgbaLabel: 'About Canonical RGBA8',
    canonicalRgbaText:
      'Pixels are normalized into raw unpremultiplied RGBA8 bytes (zeroing RGB where alpha is 0) before SHA-256 hashing.',
    protocolModesLabel: 'About Protocol v1 / v2 (qrMask)',
    protocolModesText:
      'Outer Frame preserves the artwork rectangle intact; In-Image Mode masks the qrMask rectangle before hashing.',
    exchangeLabel: 'About /exchange',
    exchangeText:
      'Share public keys via #key= links or QR codes and verify SHA-256 fingerprints out-of-band before trusting.',
    driveVaultLabel: 'About Google Drive Vault (drive.appdata)',
    driveVaultText:
      'Uses strictly the hidden appDataFolder scope with client-side AES-256-GCM encryption; originals are never uploaded.',
  },
  driveBackup: {
    chooseTitle: 'Choose how to back up your signing key',
    optionDriveTitle: 'Encrypted backup to Google Drive',
    optionDriveBadge: 'Recommended',
    optionDriveDesc: 'Restore on a new phone or PC using only your passphrase. Encrypted on your device before upload.',
    optionDriveBtn: 'Save encrypted backup to Google Drive',
    optionDriveSavingBtn: 'Saving to Google Drive…',
    optionDriveDoneBtn: 'Update Google Drive backup',
    optionLocalTitle: 'Save file to this device',
    optionLocalBadge: '100% Local Processing',
    optionLocalDesc: 'Keep the encrypted backup file yourself with no account needed.',
    optionLocalBtn: 'Download backup file (.chkey.json)',
    optionLocalDoneBtn: 'Download backup file again',
    passphraseWarningTitle: 'Keep your passphrase somewhere separate',
    passphraseWarningBody:
      'Your locked key vault is safely stored in Google Drive, but nobody — not even Google or us — can recover the passphrase that unlocks it. Please write it down separately.',
    statusDriveBackedUpPrefix: 'Google Drive backed up',
    statusLocalBackedUpPrefix: 'Local backup saved',
    statusNotBackedUp: 'Not backed up yet',
    testRestoreTitle: 'Test restore check',
    testRestoreHint: 'Make sure your passphrase unlocks the backup cleanly before you need it.',
    testRestorePassPlaceholder: 'Enter your passphrase to test',
    testRestoreBtn: 'Test restore with passphrase',
    testRestoreBusyBtn: 'Testing…',
    testRestoreOk: 'Restore test passed! Your passphrase unlocks this backup.',
    testRestoreFail: 'Could not unlock the backup. Check your passphrase and try again.',
    restoreFromDriveBtn: 'Restore from Google Drive',
    restoreFromDriveLoading: 'Checking Google Drive…',
    restoreFromDriveEmpty: 'No encrypted key backup was found in your Google Drive.',
    restoreFromDriveSelectHint: 'Choose a backup from Google Drive and enter your passphrase:',
    restoreFromDriveSubmitBtn: 'Restore this key',
    restoreFromDriveOk: 'Key restored from Google Drive.',
    driveUnavailableHint: 'Google Drive backup is not configured on this origin; use local file backup instead.',
  },
  useCases: {
    title: 'Best places to use signed PNGs',
    items: [
      'Client & commercial deliveries',
      'Skeb & commission deliveries',
      'FANBOX / SubscribeStar supporter originals',
      'Portfolio & authorship proof',
    ],
    snsNoticeTitle: 'Note about posting directly to social media',
    snsNoticeBody:
      'Posting directly to X (Twitter) or Instagram automatically recompresses images, which can make tamper checks fail. Use signed PNGs for original file delivery, commissions, and supporter downloads.',
  },
};

const jaSimple: SimpleTranslations = {
  mode: {
    simpleLabel: 'かんたん',
    advancedLabel: '詳細',
    switchGroupAria: 'かんたんモードと詳細モードを切り替え',
    switchToAdvancedHint: '詳細モードに切り替え',
    switchToSimpleHint: 'かんたんモードに戻す',
  },
  header: {
    languageAria: '言語',
    openAdvancedNav: 'ツール・メニュー',
    closeAdvancedNav: 'メニューを閉じる',
    activeKeyLabel: '使用中の鍵',
    noKeyYet: '自動準備OK',
    storedKeysCount: '件の鍵',
    offlineReadyLabel: 'オフライン可（署名・検証）',
    specNavLabel: '仕様・ドキュメント',
    offlineNavLabel: 'オフライン版',
  },
  home: {
    headline: 'あなたの作品に、改ざん検出できる署名を。手描きの来歴を、検証できる形で残す。',
    heroQualifier:
      '署名が示すのは「どの鍵で署名され、以後バイトが変わっていないか」です。誰が描いたか、AI を使っていないかは示しません。',
    subline:
      'このツールは描いた工程そのものを証明するものではなく、AI判定・転載防止DRM・著作権の法的証明ではありません。署名したファイルが改ざんされていないことと、署名鍵の持ち主を確認できます。',
    localOnlyBadge: '完全にあなたの端末内だけで動きます',
    localOnlyTipLabel: 'ローカル処理について',
    localOnlyTipText:
      'このサイトはあなたのスマホやPCの中だけで動きます。絵のデータがネットに送られることは絶対にありません。',
    createCardTitle: '作品を証明する',
    createCardDesc: '絵を選んで名前を入れるだけ。10秒で「自分の証」を入れられます。',
    verifyCardTitle: '本物かチェックする',
    verifyCardDesc: '画像やQRを読み込んで、本物のデータかすぐに見分けます。',
    sampleDemoLink: '🔍 サンプル画像で「本物チェック」を試してみる',
    exchangeFooterLink: '作家キー交換 (/exchange)',
    switchToAdvancedLink: '詳細モードに切り替える',
  },
  create: {
    pageTitle: 'サイン入り画像を作る',
    pageSubtitle: '絵を選んで名前を入れたら、あとはポンッと押すだけ！',
    step1Title: '1. イラストを選ぶ',
    step1Prompt: 'ここにイラストをポンッと入れてね',
    step1Hint: '作業ファイル（.psd・.clip・.procreate等）をローカルで統合します（サーバー送信ゼロ）',
    step2Title: '2. おなまえとスタンプの種類',
    artistNameLabel: 'あなたの作家名（ペンネーム）',
    artistNamePlaceholder: '例：さくら',
    titleLabel: '作品のタイトル（なくてもOK）',
    titlePlaceholder: '例：月夜のらくがき',
    licenseLabel: '見てくれる人とのルール',
    qrStyleLabel: 'QRスタンプの場所をえらぶ',
    qrStyleTipLabel: 'スタンプ種類のちがい',
    qrStyleTipText:
      '『フチにQR』は絵を1ミリも変えずに証明できます。『絵の中にQR』はX（Twitter）などに貼って画質が変わっても本物と証明しやすいよ！',
    styleOuterTitle: 'フチにQR（おすすめ・無劣化）',
    styleOuterDesc: '絵の外側にきれいなフレームをつけて、絵を1ドットも変えません。',
    styleInsideTitle: '絵の中にQR（SNS用・半透明）',
    styleInsideDesc: '絵のすみっこに半透明のスタンプをそっと重ねます。',
    localTrustNote: 'ネット送信ゼロ！この端末の中だけで安全に処理されます。',
    step3Cta: 'サイン入り画像を保存する',
    stampingBusy: 'スタンプを押しています…',
    celebrationTitle: 'スタンプ完了！画像を保存しました',
    celebrationSubtitle: 'ダウンロードが始まったよ！念のため「合カギ」も残しておこう。',
    redownloadBtn: 'もう一回ダウンロード',
    shareBtn: '画像をシェアする',
    verifyNowBtn: 'この画像をチェックしてみる',
    backupCardTitle: '🔑 万が一のために「合カギ」を保存しておく',
    backupTipLabel: '合カギファイルについて',
    backupTipText:
      'スマホを買い替えたりブラウザの履歴を消したときに、「自分が本人だ」と証明し直すための大切な「合カギ」ファイルです。',
    backupReadyBtn: '合カギファイルを保存する (.chkey.json)',
    backupPassPlaceholder: '合カギを守る合言葉（8文字以上）',
    backupCreateAndSaveBtn: '合カギを作って保存する',
    backupSavedBadge: '合カギを保存しました！',
    backupShortPassError: '合言葉は8文字以上で入力してください。',
    onlineQrNote:
      '新しいQRを作るときだけ、少しだけインターネットにつなぎます。端末の外に出るのは署名済みの暗号化された証明だけで、絵や秘密鍵は送信しません。',
    backupReminderTitle: '署名する前に、作家の鍵を保存しよう',
    backupReminderBody:
      'バックアップファイルは、USBメモリや自分だけのクラウドフォルダなど、安全な場所に保存してください。ブラウザのデータが消えると、このファイルだけが作家の身元を取り戻す方法になります。',
    backupReminderBodyNoFile:
      'この鍵はバックアップ用の合言葉なしで作られたため、あとから保存できません。この端末で署名を続けるか、バックアップ付きの新しい鍵を作ってください。',
    backupNoticeStale:
      '前回のバックアップ以降に署名鍵が変わりました。同じ作家として署名を続けられるよう、新しい .chkey.json を保存してください。',
    backupNoticeDismiss: 'このセッションでは閉じる',
    signedOnDevice: 'この端末で署名済み',
    verificationLinkReady: '確認リンクの準備ができました',
    snsGuideTitle: 'SNSで安全にシェアする方法',
    snsGuideBody:
      '署名済みの元PNG（と .chmproof ファイル）を「原本」として大切に保存してください。SNSは画像を再圧縮して署名を消すため、投稿した画像だけでは確認できないことがあります。',
    snsGuideKeepOriginalTitle: '1. 原本を残す',
    snsGuideKeepOriginalBody:
      'ダウンロードしたPNGと持ち運べる証明ファイルを安全な場所に保存します。これが作者であることを証明する原本です。',
    snsGuideShareLinkTitle: '2. 確認リンクかQRも一緒に載せる',
    snsGuideShareLinkBody:
      'X・Instagram・Bluesky に圧縮画像を投稿するときは、この確認リンク（またはQR画像）を添えると、見た人が原本を確認できます。',
    snsGuidePlatforms: 'X・Instagram・Bluesky・pixiv・Mastodon で使えます。',
    snsGuideCopyLinkBtn: '確認リンクをコピー',
    snsGuideCopyLinkDone: 'リンクをコピーしました',
    snsGuideDownloadProofBtn: 'ポータブル証明を保存 (.chproof.json)',
    snsGuideQrLabel: 'この作品の確認リンクのQRコード',
    snsPendingTitle: '端末には保存しました（オンラインQRはまだ未公開）',
    snsPendingBody:
      'オンライン確認が完了しなかったため、作品と証明を端末内に保存し、オフラインでも確認できる証明を付けました。オンラインに戻ったら再試行すると短い共有リンクを作れます。',
    snsRetryBtn: 'オンラインQRの発行を再試行',
    snsRetryBusy: '証明を公開しています…',
    snsRetrySuccess: '共有できる確認リンクの準備ができました。',
    snsRetryError:
      'オンライン確認がまだ完了しませんでした。端末内のファイルは安全です。数分後にもう一度お試しください。',
    snsOfflineBadge: 'オフライン保存',
    snsMasterFileBadge: '原本',
    technicalDetailsLabel: 'デジタルのサイン証明書の詳細',
    technicalProtocolLabel: '証明書の形式',
    technicalFingerprintLabel: '作者の識別コード',
    technicalRelayLabel: '証明書の保管先',
    technicalIpfsLabel: '予備ミラー',
    technicalQrLabel: '証のQR',
    technicalQrPending: 'オンライン公開待ち',
  },
  verify: {
    pageTitle: '作品を確認',
    pageSubtitle: 'イラストを入れるかQRを読み込むと、すぐに判定します。',
    sampleTryBtn: 'サンプル画像で試してみる',
    scanningLabel: 'イラストの証をスキャン中…',
    verdictPassTitle: '作者の署名と一致しました',
    verdictPassDesc: '署名したときのピクセルと、完全に一致しています。',
    verdictPassTipLabel: '判定のしくみ',
    verdictPassTipText:
      '署名と画像のピクセルを照合しました。どちらも署名したときの記録と一致しています。',
    verdictSnsTitle: '署名は有効です（画像は一致しません）',
    verdictSnsDesc:
      'SNSやスクリーンショットでは画像が再保存され、ピクセルが変わることがあります。作品そのものは壊れていません。QRコードの署名は有効で、作者とルールを確認できました。',
    verdictSnsTipLabel: 'ピクセルが変わる理由',
    verdictSnsTipText:
      'SNSは画像を自動で縮小して保存し直します。作品そのものは壊れていません。投稿するときは「画像内QR」がおすすめです。',
    verdictWarnTitle: '証明書のQRが見つからないか、読み取れません',
    verdictWarnDesc:
      '画像が小さい、トリミングされた、ぼやけている、のいずれかかもしれません。画像は壊れていません。',
    verdictWarnTipText:
      '元のPNG、大きい画像、または証明リンクを貼る方法でお試しください。',
    verdictInvalidTitle: 'このQRは、この画像のものではありません',
    verdictInvalidDesc:
      '署名と画像の内容が結びつきませんでした。別の画像のQRが混ざった可能性があります。',
    verdictInvalidTipText: '元のファイルを確認するか、作者に確認してください。',
    verdictNoSealTitle: 'この画像に証明書のQRがありません',
    verdictNoSealDesc:
      '署名済みのQRが含まれていません。トリミングで切れた可能性があります。',
    nextOriginalBtn: '元のPNGで確認する',
    nextSnsGuideBtn: '使い方を見る',
    safeFileNote: '元のファイルは変更されていません。',
    artistPillLabel: '作家名',
    titlePillLabel: 'タイトル',
    licensePillLabel: 'ルール',
    expandDetailsBtn: '詳しい検証データを見る',
    collapseDetailsBtn: '詳しい検証データを閉じる',
    tryAnotherBtn: '別の画像をチェックする',
    technicalDetailsLabel: 'デジタルのサイン証明書の詳細',
    technicalSignatureLabel: 'デジタルサイン',
    technicalIntegrityLabel: '改ざんチェック',
    technicalProtocolLabel: '証明書の形式',
    technicalFingerprintLabel: '作者の識別コード',
    technicalHashLabel: '改ざんチェック用コード',
    technicalProofSizeLabel: '証明書のサイズ',
    snsRecoveryTitle: 'SNSに投稿された画像の可能性があります',
    snsRecoveryBody:
      'X・Instagram・Bluesky・スクリーンショットでは、埋め込まれた署名が消え、ピクセルが再変換されることがよくあります。作品が偽物とは限らず、投稿された画像だけが証明を失っている状態です。',
    snsRecoveryKeepOriginal:
      '署名済みの元PNGはそのまま確認できます。原本として保存し、圧縮画像の投稿には確認リンクを添えてください。',
    snsRecoveryOriginalBtn: '元のPNGを選ぶ',
    snsRecoveryPasteLinkBtn: '確認リンクを貼る',
    snsRecoveryScanBtn: 'QRを読み取る',
    snsRecoveryPasteHint:
      '/p/#… または /verify#proof=… のリンクを貼るか、投稿に添えられたQRを読み取ってください。',
  },
  onboarding: {
    progressAria: '設定の進み具合',
    step1: '1. 鍵',
    step2: '2. バックアップ',
    step3: '3. はじめる',
    keyTitle: 'あなた専用の鍵をつくります',
    keySubtitle: 'この端末の中だけで作られ、どこにも送信されません。',
    nameLabel: '作家名（ニックネーム）',
    namePlaceholder: '例：さくら',
    nameHint: '本名や学校名ではなく、ペンネームを使ってください。',
    passLabel: 'バックアップ用パスフレーズ',
    passPlaceholder: '8文字以上',
    passHint:
      '12文字以上がおすすめです。鍵を復元するときに必要になります。パスフレーズとバックアップの両方を失うと、運営者を含め誰も鍵を復旧できません。',
    passShow: 'パスフレーズを表示',
    passHide: 'パスフレーズを隠す',
    createBtn: '鍵をつくる',
    creatingBtn: '作成中…',
    backupTitle: '署名の前に、バックアップを',
    backupSubtitle: '別の端末でも同じ鍵で署名できるよう、バックアップを保存してください。過去の証明書はバックアップなしでも確認できます。',
    checklistPass: 'パスフレーズを決めた',
    checklistSave: 'バックアップを保存した',
    checklistVerify: '保存したファイルを開いて確認した',
    downloadBtn: '.chkey.json を保存',
    downloadedBtn: '保存しました — 確認または次へ',
    verifyLabel: 'このバックアップのパスフレーズ',
    verifyPlaceholder: 'もう一度入力してください',
    verifyFileBtn: '保存した .chkey.json を選ぶ',
    verifyBtn: 'バックアップを確認する',
    verifyingBtn: '確認中…',
    fileChosen: 'ファイルを選択済み',
    noFileChosen: 'まだファイルが選ばれていません',
    verifiedTitle: 'バックアップを確認しました',
    verifiedSubtitle: '最初の作品を証明できます。',
    exportedTitle: 'バックアップを保存しました',
    exportedSubtitle: '署名をはじめられます。あとでファイルを開いて確認することもできます。',
    startBtn: '作品を証明する',
    whyBackup: 'なぜ必要？',
    whyBackupText: 'バックアップは、この鍵を戻すための唯一の方法です。作品がこの鍵に紐づく前に、一度だけ確認します。',
    legacyWarn: 'この鍵はバックアップなしで作られたため、あとからバックアップを作れません。',
    legacyRestartBtn: 'バックアップ付きの新しい鍵をつくる',
    verifyFail: 'このパスフレーズではファイルを開けませんでした。パスフレーズを確認するか、保存したファイルを選び直してください。',
    keyCreatedStatus: '鍵を作成しました。次にバックアップします。',
    backupSavedStatus: 'バックアップを保存しました。開けるか確認します。',
    backupVerifiedStatus: 'バックアップを確認しました。',
    restoreToggle: 'バックアップから復元',
    restorePassPlaceholder: 'バックアップのパスフレーズ',
    restoreFileBtn: '.chkey.json を選択',
    restoreFailed: 'このファイルから復元できませんでした。',
    continueBtn: '保存しました — 次へ',
    continueHint:
      'このファイルだけが、この鍵を取り戻す手段です。不安なときは、いま開いて確認できます。',
    startBlockedHint: '先に .chkey.json を保存し、保管場所の確認にチェックを入れてください。',
    verifyOnlyTitle: 'バックアップだけ確認する（おすすめ）',
    verifyOnlyHint:
      '保存したファイルが合言葉で開けるかだけを確認します。鍵の変更・置き換え・アップロードは一切行いません。',
    verifyOnlyBtn: 'バックアップだけ確認する',
    verifyOnlyOptional:
      '任意です。保存場所の確認だけでも次へ進めますが、ファイルを開いて確認するとより安心です。',
    backupOwnershipTitle: 'このファイルは、あなたの「印鑑」そのものです',
    backupOwnershipBody:
      'ブラウザの履歴削除や機種変更で消えると、同じ作者として再証明できなくなります。クラウド、USBメモリ、外付けHDDなど、この端末の外にも必ず保管してください。',
    savedConfirmLabel: 'ダウンロードした .chkey.json を、この端末とは別の場所に保存しました',
    savedConfirmHint: 'チェックすると「次へ」が押せます。',
  },
  firstRun: {
    badge: '30秒でわかる',
    title: '描いた作品に、あなただけが作れる証明を。',
    subtitle:
      'Certified Handmade は、この端末の中で作品に電子署名します。ファンや依頼主は、アカウントもアップロードもなしで、オフラインでも本物かどうかを確かめられます。',
    boundaryNote:
      '署名は「この鍵で、このピクセルデータに署名した」という暗号学的な整合性を検証します。手描きであること・AI不使用・法的な著作権帰属を証明するものではありません。',
    privacyNote:
      'プライバシー補足: 作品画像と秘密鍵は端末内でのみ処理されます。オンライン短縮QRの発行にはインターネット接続と公開リレーが必要ですが、自己完結型のオフライン証明形式も利用できます。',
    step1Title: '端末の中で鍵をつくる',
    step1Desc: '署名鍵はこのブラウザ内で生まれ、外へは出ません。',
    step2Title: 'PNGに電子署名する',
    step2Desc: '画像そのものに小さなQR証明が埋め込まれます。',
    step3Title: '証明を渡す',
    step3Desc: 'QRを読み取るかリンクを開くだけで、オフラインでも「本物」とわかります。',
    trustLocal: '100% 端末内',
    trustNoUpload: 'アップロードなし',
    trustFree: '無料・オープンソース',
    previewTitle: '受け取る側には、こう見えます',
    previewSubtitle: '検証が完了したときの証明カード。',
    previewSectionTitle: '受け取り手の体験を、先に見てみる',
    previewSectionBody:
      '作品を渡したあと、ファンや依頼主の画面にはこのような証明カードが表示されます。オフラインでも確認できます。',
    previewDemoBadge: 'サンプル',
    previewVerified: '改ざん検知 OK',
    previewVerifiedHint: '署名とピクセルが原本と一致しています。',
    previewSignerLabel: '作家名',
    previewSigner: 'さくら',
    previewArtworkLabel: '作品',
    previewArtwork: '朝の庭',
    previewTimeLabel: '署名日時',
    previewTime: '2026年12月4日 09:12 JST',
    previewFingerprintLabel: '作者の識別コード',
    previewFingerprint: '9F3A 71C2 5E08 B4D1',
    previewQrLabel: 'オフライン証明QR',
    previewReplay: 'もう一度検証',
    previewChecking: 'ピクセルを照合しています…',
    previewDemoNote: 'デモ表示です。実在の作品・個人情報は含まれません。',
    previewTryReal: 'サンプルで試す',
    previewTryRealHint: 'まずは鍵を作らずに、実際の検証画面を体験できます。',
    createKeyCta: '作者鍵を作成する',
    snsNoteLabel: 'X・InstagramなどSNS投稿時の注意（画像再圧縮）',
    snsNoteBody:
      'X（旧Twitter）やInstagramなど画像を自動再圧縮するSNSへそのまま投稿すると、PNGのピクセルハッシュ（SHA-256）が変わるため「完全一致（改ざん検知 OK）」にならない場合があります。',
    snsNoteRecommendation:
      '実運用では、検証用リンク（https://www.certified-handmade.com/p/#…）の併記、再圧縮されない場所（ポートフォリオ・BOOTH・FANBOX・個人サイト等）での元PNG配布、または画像内QRコードの読み取りをおすすめします。',
  },
  advancedTips: {
    ed25519Label: 'Ed25519 署名鍵について',
    ed25519Text:
      'WebCrypto（非抽出鍵）または暗号化シードで端末内生成され、秘密鍵はIndexedDBの外へ送信されません。',
    canonicalRgbaLabel: 'Canonical RGBA8 正規化について',
    canonicalRgbaText:
      '透明領域(alpha=0)のRGB値を0に正規化した生RGBA8ピクセル列からSHA-256ダイジェストを算出します。',
    protocolModesLabel: 'Protocol v1 / v2 (qrMask) について',
    protocolModesText:
      'Outer Frameは原画領域を完全無改変で保持し、In-ImageはqrMask矩形をマスク除外してハッシュ検証します。',
    exchangeLabel: '/exchange 公開鍵交換について',
    exchangeText:
      '#key= URLやQR経由で公開鍵を受け渡し、登録前にSHA-256フィンガープリントを別経路で照合できます。',
    driveVaultLabel: 'Google Drive 連携 (drive.appdata) について',
    driveVaultText:
      '隠しアプリ専用領域(appDataFolder)のみを使い、端末側AES-256-GCMで暗号化したメタデータだけを保存します。',
  },
  driveBackup: {
    chooseTitle: 'バックアップ方法を選んでください',
    optionDriveTitle: 'Google Driveに暗号化バックアップ',
    optionDriveBadge: 'おすすめ',
    optionDriveDesc: '機種変更しても合言葉だけで復元できます。端末内で暗号化してから預けるため、中身は誰にも見られません。',
    optionDriveBtn: 'Google Driveに暗号化保存',
    optionDriveSavingBtn: 'Google Driveに保存中…',
    optionDriveDoneBtn: 'Google Driveのバックアップを更新',
    optionLocalTitle: '端末にファイル保存',
    optionLocalBadge: '100% ローカル処理',
    optionLocalDesc: 'アカウント連携なしで、暗号化ファイルを手元に保管します。',
    optionLocalBtn: 'バックアップファイルを保存 (.chkey.json)',
    optionLocalDoneBtn: 'バックアップファイルをもう一度保存',
    passphraseWarningTitle: '合言葉（パスフレーズ）だけは必ず別で控えてください',
    passphraseWarningBody:
      '鍵の金庫はGoogle Driveに預けましたが、金庫を開ける『合言葉（パスフレーズ）』だけはGoogleにも運営にも復元できないため、必ず別で控えてください。',
    statusDriveBackedUpPrefix: 'Google Drive バックアップ済み',
    statusLocalBackedUpPrefix: '端末バックアップ済み',
    statusNotBackedUp: '未バックアップ',
    testRestoreTitle: '復元お試しチェック',
    testRestoreHint: 'いざという時に困らないよう、合言葉で正しく復元できるかテストできます。',
    testRestorePassPlaceholder: 'テストする合言葉を入力',
    testRestoreBtn: 'パスフレーズで復元テスト',
    testRestoreBusyBtn: 'テスト中…',
    testRestoreOk: '復元テスト成功！この合言葉で正しく復元できます。',
    testRestoreFail: '合言葉が違うか、バックアップを開けませんでした。もう一度確認してください。',
    restoreFromDriveBtn: 'Google Driveから復元',
    restoreFromDriveLoading: 'Google Driveを確認中…',
    restoreFromDriveEmpty: 'Google Driveに暗号化バックアップが見つかりませんでした。',
    restoreFromDriveSelectHint: 'Google Driveのバックアップを選んで合言葉を入力してください：',
    restoreFromDriveSubmitBtn: 'この鍵を復元する',
    restoreFromDriveOk: 'Google Driveから鍵を復元しました。',
    driveUnavailableHint: 'この環境ではGoogle Drive連携が未設定のため、端末にファイル保存をご利用ください。',
  },
  useCases: {
    title: 'おすすめの使いどころ',
    items: [
      'クライアントへの納品ファイル',
      'Skebなどのコミッション納品',
      'FANBOX / SubscribeStar 等の支援者向け原本配布',
      'ポートフォリオでの自作証明',
    ],
    snsNoticeTitle: 'SNSへ直接投稿する際の注意',
    snsNoticeBody:
      'X（Twitter）やInstagramなどのSNSへ直接投稿すると画像が自動再圧縮され、改ざんチェック（検証）が通らなくなる場合があります。原本配布や納品ファイルでの利用がおすすめです。',
  },
};

function makeFallbackSimple(overrides: {
  mode: SimpleTranslations['mode'];
  header?: Partial<SimpleTranslations['header']>;
  home?: Partial<SimpleTranslations['home']>;
  create?: Partial<SimpleTranslations['create']>;
  verify?: Partial<SimpleTranslations['verify']>;
  onboarding?: Partial<SimpleTranslations['onboarding']>;
  firstRun?: Partial<SimpleTranslations['firstRun']>;
  advancedTips?: Partial<SimpleTranslations['advancedTips']>;
  driveBackup?: Partial<SimpleTranslations['driveBackup']>;
  useCases?: Partial<SimpleTranslations['useCases']>;
}): SimpleTranslations {
  return {
    mode: overrides.mode,
    header: { ...enSimple.header, ...overrides.header },
    home: { ...enSimple.home, ...overrides.home },
    create: { ...enSimple.create, ...overrides.create },
    verify: { ...enSimple.verify, ...overrides.verify },
    onboarding: { ...enSimple.onboarding, ...overrides.onboarding },
    firstRun: { ...enSimple.firstRun, ...overrides.firstRun },
    advancedTips: { ...enSimple.advancedTips, ...overrides.advancedTips },
    driveBackup: { ...enSimple.driveBackup, ...overrides.driveBackup },
    useCases: { ...enSimple.useCases, ...overrides.useCases },
  };
}

export const SIMPLE_I18N: Record<SupportedLocale, SimpleTranslations> = {
  en: enSimple,
  ja: jaSimple,
  'zh-CN': makeFallbackSimple({
    mode: {
      simpleLabel: '简易',
      advancedLabel: '高级',
      switchGroupAria: '切换简易与高级模式',
      switchToAdvancedHint: '切换到高级模式',
      switchToSimpleHint: '返回简易模式',
    },
    home: {
      headline: '你的画作，你的证明。',
      subline: '永久免费 · 无需注册 · 不上传图片',
      localOnlyBadge: '100% 仅在本地设备运行',
      localOnlyTipText: '所有处理完全在您的手机或电脑本地完成，画作绝不会上传至任何服务器。',
      createCardTitle: '为作品签名',
      createCardDesc: '几秒内为画作盖上本地防伪印章与二维码。',
      verifyCardTitle: '验证作品',
      verifyCardDesc: '检查图片是否为原作者签署且未被篡改。',
      sampleDemoLink: '🔍 用示例图片体验“验证作品”',
      exchangeFooterLink: '画家公钥交换',
      switchToAdvancedLink: '切换到高级模式',
    },
    create: {
      pageTitle: '为画作添加证明',
      pageSubtitle: '选择图片、填写署名，一键盖章保存。',
      step1Title: '1. 选择你的画作',
      step1Prompt: '点击或拖拽画作到这里',
      step2Title: '2. 署名与印章样式',
      artistNameLabel: '画师名称',
      licenseLabel: '授权规则',
      qrStyleLabel: '选择二维码印章位置',
      qrStyleTipText:
        '“外框二维码”完全不改动原图像素；“画内二维码”更适合发到社交平台，压缩后也更容易验真。',
      styleOuterTitle: '外框二维码（推荐·无损原图）',
      styleInsideTitle: '画内二维码（适合社交平台）',
      localTrustNote: '100% 本地离线处理，原图绝不离开您的设备。',
      step3Cta: '盖章并保存图片',
      celebrationTitle: '签名完成！已保存带证明的图片',
      backupCardTitle: '🔑 保存备用密钥文件 (.chkey.json)',
      backupTipText: '更换手机或清除浏览器数据后，可用此密匙文件重新证明您是原作者。',
      backupReadyBtn: '保存备用密钥 (.chkey.json)',
      backupCreateAndSaveBtn: '加密并保存备用密钥',
      backupSavedBadge: '备用密钥已保存',
    },
    verify: {
      pageTitle: '真伪验证',
      pageSubtitle: '上传带二维码的画作或扫码立即验证。',
      sampleTryBtn: '试一试示例图片',
      scanningLabel: '正在扫描作品印章…',
      verdictPassTitle: '✅ 验证通过：正版原作！',
      verdictPassDesc: '画师签名有效，像素与原图完全一致。',
      verdictPassTipText: '已将加密签名与画作像素逐一比对，确认数据未被篡改。',
      verdictSnsTitle: '✅ 已通过二维码确认画师签名！',
      verdictSnsDesc: '画师签名有效，但像素因压缩与原图略有差异。',
      verdictSnsTipText: '社交平台会自动压缩图片导致像素变化，发图推荐“画内二维码”模式。',
      verdictWarnTitle: '⚠️ 未找到有效印章或图片已被修改',
      verdictWarnDesc: '未能在此图片中读取到有效的作品签名。',
      expandDetailsBtn: '查看详细验证数据',
      collapseDetailsBtn: '收起详细验证数据',
      tryAnotherBtn: '验证另一张图片',
    },
  }),
  'zh-TW': makeFallbackSimple({
    mode: {
      simpleLabel: '簡易',
      advancedLabel: '進階',
      switchGroupAria: '切換簡易與進階模式',
      switchToAdvancedHint: '切換至進階模式',
      switchToSimpleHint: '返回簡易模式',
    },
    home: {
      headline: '你的畫作，你的證明。',
      subline: '永久免費 · 免註冊 · 不上傳圖片',
      localOnlyBadge: '100% 僅在本機裝置運行',
      localOnlyTipText: '所有處理完全在您的手機或電腦本機完成，畫作絕不會上傳到任何伺服器。',
      createCardTitle: '簽署作品',
      createCardDesc: '幾秒內為畫作蓋上專屬防偽印章與 QR 碼。',
      verifyCardTitle: '驗證作品',
      verifyCardDesc: '檢查圖片是否為原作者簽署且未被竄改。',
      sampleDemoLink: '🔍 用範例圖片體驗「驗證作品」',
      exchangeFooterLink: '繪師金鑰交換',
      switchToAdvancedLink: '切換至進階模式',
    },
    create: {
      pageTitle: '為畫作加上證明',
      pageSubtitle: '選擇圖片、填寫名稱，一鍵蓋章下載。',
      step1Title: '1. 選擇你的畫作',
      step1Prompt: '點擊或拖放畫作到這裡',
      step2Title: '2. 署名與印章樣式',
      artistNameLabel: '繪師名稱',
      licenseLabel: '授權規則',
      qrStyleLabel: '選擇 QR 印章位置',
      qrStyleTipText:
        '「外框 QR」完全不改動原圖像素；「畫內 QR」更適合發佈到社群媒體，壓縮後也更容易驗證。',
      styleOuterTitle: '外框 QR（推薦·原圖無損）',
      styleInsideTitle: '畫內 QR（適合社群分享）',
      localTrustNote: '100% 本機離線運算，圖片絕不離開您的裝置。',
      step3Cta: '蓋章並儲存圖片',
      celebrationTitle: '簽署完成！已儲存證明圖片',
      backupCardTitle: '🔑 儲存備援金鑰 (.chkey.json)',
      backupTipText: '更換裝置或清除瀏覽器資料後，此秘密備份檔能讓您重新證明自己是原作者。',
      backupReadyBtn: '儲存備援金鑰 (.chkey.json)',
      backupCreateAndSaveBtn: '加密並儲存備援金鑰',
      backupSavedBadge: '備援金鑰已儲存',
    },
    verify: {
      pageTitle: '真偽驗證',
      pageSubtitle: '上傳畫作或掃描 QR 碼即可立即檢查。',
      sampleTryBtn: '試試範例畫作',
      scanningLabel: '正在掃描作品印章…',
      verdictPassTitle: '✅ 驗證通過：真品原作！',
      verdictPassDesc: '作者簽章有效且像素與原圖完全相符。',
      verdictPassTipText: '已比對密碼簽章與圖片像素，確認資料未遭竄改。',
      verdictSnsTitle: '✅ 已透過 QR 驗證作者簽章！',
      verdictSnsDesc: '作者簽章有效，但圖片因社群壓縮與原檔略有不同。',
      verdictSnsTipText: '社群平台常會自動縮小並重存圖片，分享時推薦使用「畫內 QR」模式！',
      verdictWarnTitle: '⚠️ 找不到印章或圖片已修改',
      verdictWarnDesc: '無法從這張圖片讀取有效的作者簽章。',
      expandDetailsBtn: '檢視詳細驗證資料',
      collapseDetailsBtn: '隱藏詳細驗證資料',
      tryAnotherBtn: '檢查另一張圖片',
    },
  }),
  ko: makeFallbackSimple({
    mode: {
      simpleLabel: '간편',
      advancedLabel: '고급',
      switchGroupAria: '간편 모드와 고급 모드 전환',
      switchToAdvancedHint: '고급 모드로 전환',
      switchToSimpleHint: '간편 모드로 돌아가기',
    },
    home: {
      headline: '당신의 그림, 당신의 증명.',
      subline: '평생 무료 · 가입 불필요 · 이미지 업로드 없음',
      localOnlyBadge: '내 기기 안에서 100% 로컬 작동',
      localOnlyTipText: '이 사이트는 스마트폰이나 PC 내부에서만 작동하며 그림이 서버로 전송되지 않습니다.',
      createCardTitle: '작품 인증하기',
      createCardDesc: '몇 초 만에 내 그림에 서명 도장과 QR 코드를 담으세요.',
      verifyCardTitle: '작품 확인하기',
      verifyCardDesc: '이미지가 진짜인지, 수정되지 않았는지 바로 확인합니다.',
      sampleDemoLink: '🔍 샘플 그림으로 "작품 확인" 체험해보기',
      exchangeFooterLink: '작가 키 교환',
      switchToAdvancedLink: '고급 모드로 전환',
    },
    create: {
      pageTitle: '내 그림에 서명하기',
      pageSubtitle: '그림을 고르고 이름을 적으면 바로 완성됩니다.',
      step1Title: '1. 그림 선택하기',
      step1Prompt: '여기에 그림을 놓거나 탭하세요',
      step2Title: '2. 작가 이름 & 도장 스타일',
      artistNameLabel: '작가 이름',
      licenseLabel: '이용 규칙',
      qrStyleLabel: 'QR 도장 위치',
      qrStyleTipText:
        "'바깥 테두리 QR'은 원화 픽셀을 전혀 건드리지 않습니다. '그림 안 QR'은 SNS 압축 후에도 검증하기 좋습니다!",
      styleOuterTitle: '바깥 테두리 QR (추천 · 무손실)',
      styleInsideTitle: '그림 안 QR (SNS 공유용)',
      localTrustNote: '100% 오프라인 작동 — 그림이 기기 밖으로 나가지 않습니다.',
      step3Cta: '서명하고 이미지 저장하기',
      celebrationTitle: '서명 완료! 이미지가 저장되었어요',
      backupCardTitle: '🔑 복구 열쇠 파일 저장하기 (.chkey.json)',
      backupTipText: '기기를 바꾸거나 브라우저 기록을 지웠을 때 본인임을 다시 증명해 주는 소중한 백업 파일입니다.',
      backupReadyBtn: '복구 열쇠 저장 (.chkey.json)',
      backupCreateAndSaveBtn: '암호화하여 복구 열쇠 저장',
      backupSavedBadge: '복구 열쇠 저장됨',
    },
    verify: {
      pageTitle: '작품 진위 확인',
      pageSubtitle: '인증 이미지를 올리거나 QR 코드를 스캔하세요.',
      sampleTryBtn: '샘플 그림으로 확인하기',
      scanningLabel: '작품 도장을 스캔하는 중…',
      verdictPassTitle: '✅ 정품 작품으로 확인됨!',
      verdictPassDesc: '작가 서명과 그림 픽셀이 원본과 정확히 일치합니다.',
      verdictPassTipText: '암호 서명과 픽셀 데이터를 대조해 변조되지 않은 원본임을 확인했습니다!',
      verdictSnsTitle: '✅ SNS 경유 이미지도 서명 확인 완료!',
      verdictSnsDesc: '작가 서명은 유효하지만, SNS 압축으로 원본과 픽셀이 다릅니다.',
      verdictSnsTipText: "SNS에 올리면 이미지가 자동 압축될 수 있어요. SNS용으로는 '그림 안 QR' 모드를 추천합니다!",
      verdictWarnTitle: '⚠️ 서명이 없거나 이미지가 수정됨',
      verdictWarnDesc: '이 이미지에서 유효한 작가 서명을 찾지 못했습니다.',
      expandDetailsBtn: '자세한 검증 데이터 보기',
      collapseDetailsBtn: '자세한 검증 데이터 숨기기',
      tryAnotherBtn: '다른 이미지 확인하기',
    },
  }),
  ru: makeFallbackSimple({
    mode: {
      simpleLabel: 'Простой',
      advancedLabel: 'Расширенный',
      switchGroupAria: 'Переключить простой и расширенный режимы',
      switchToAdvancedHint: 'Переключить в расширенный режим',
      switchToSimpleHint: 'Вернуться в простой режим',
    },
    home: {
      headline: 'Ваш рисунок. Ваше доказательство.',
      subline: 'Всегда бесплатно. Без регистрации. Без загрузки на сервер.',
      localOnlyBadge: '100% локально на вашем устройстве',
      createCardTitle: 'Подписать работу',
      verifyCardTitle: 'Проверить работу',
      sampleDemoLink: '🔍 Попробовать проверку на примере рисунка',
    },
    create: {
      pageTitle: 'Подписать рисунок',
      step3Cta: 'Подписать и сохранить',
      celebrationTitle: 'Готово! Подписанный рисунок сохранён',
      backupCardTitle: '🔑 Сохранить резервный ключ (.chkey.json)',
    },
    verify: {
      pageTitle: 'Проверить изображение',
      verdictPassTitle: '✅ Подлинная работа подтверждена!',
      verdictSnsTitle: '✅ Подпись подтверждена через QR!',
      verdictWarnTitle: '⚠️ Печать не найдена или файл изменён',
    },
  }),
  uk: makeFallbackSimple({
    mode: {
      simpleLabel: 'Простий',
      advancedLabel: 'Розширений',
      switchGroupAria: 'Перемкнути простий і розширений режими',
      switchToAdvancedHint: 'Перемкнути у розширений режим',
      switchToSimpleHint: 'Повернутися до простого режиму',
    },
    home: {
      headline: 'Ваш малюнок. Ваш доказ.',
      subline: 'Завжди безкоштовно. Без реєстрації. Без завантаження файлів.',
      localOnlyBadge: '100% локально на вашому пристрої',
      createCardTitle: 'Засвідчити роботу',
      verifyCardTitle: 'Перевірити роботу',
      sampleDemoLink: '🔍 Спробувати перевірку на зразку малюнка',
    },
    create: {
      pageTitle: 'Підписати малюнок',
      step3Cta: 'Підписати та зберегти',
      celebrationTitle: 'Готово! Підписаний малюнок збережено',
      backupCardTitle: '🔑 Зберегти резервний ключ (.chkey.json)',
    },
    verify: {
      pageTitle: 'Перевірити зображення',
      verdictPassTitle: '✅ Автентичну роботу підтверджено!',
      verdictSnsTitle: '✅ Підпис підтверджено через QR!',
      verdictWarnTitle: '⚠️ Печатку не знайдено або файл змінено',
    },
  }),
  es: makeFallbackSimple({
    mode: {
      simpleLabel: 'Simple',
      advancedLabel: 'Avanzado',
      switchGroupAria: 'Cambiar entre modo Simple y Avanzado',
      switchToAdvancedHint: 'Cambiar a modo Avanzado',
      switchToSimpleHint: 'Volver a modo Simple',
    },
    home: {
      headline: 'Tu arte. Tu prueba.',
      subline: 'Siempre gratis. Sin registro. Sin subir imágenes.',
      localOnlyBadge: '100% local en tu dispositivo',
      createCardTitle: 'Certificar obra',
      verifyCardTitle: 'Verificar obra',
      sampleDemoLink: '🔍 Probar verificación con un dibujo de muestra',
    },
    create: {
      pageTitle: 'Firmar mi dibujo',
      step3Cta: 'Firmar y guardar',
      celebrationTitle: '¡Tu dibujo firmado está listo!',
      backupCardTitle: '🔑 Guardar clave de recuperación (.chkey.json)',
    },
    verify: {
      pageTitle: 'Verificar imagen',
      verdictPassTitle: '✅ ¡Obra auténtica verificada!',
      verdictSnsTitle: '✅ ¡Firma verificada por QR!',
      verdictWarnTitle: '⚠️ Sin sello válido o imagen modificada',
    },
  }),
  fr: makeFallbackSimple({
    mode: {
      simpleLabel: 'Simple',
      advancedLabel: 'Avancé',
      switchGroupAria: 'Basculer entre le mode Simple et Avancé',
      switchToAdvancedHint: 'Passer en mode Avancé',
      switchToSimpleHint: 'Revenir en mode Simple',
    },
    home: {
      headline: 'Votre art. Votre preuve.',
      subline: 'Toujours gratuit. Sans compte. Sans envoi d’image.',
      localOnlyBadge: '100 % local sur votre appareil',
      createCardTitle: 'Certifier une œuvre',
      verifyCardTitle: 'Vérifier une œuvre',
      sampleDemoLink: '🔍 Essayer la vérification avec un dessin exemple',
    },
    create: {
      pageTitle: 'Signer mon dessin',
      step3Cta: 'Signer et enregistrer',
      celebrationTitle: 'Votre dessin signé est prêt !',
      backupCardTitle: '🔑 Sauvegarder la clé de secours (.chkey.json)',
    },
    verify: {
      pageTitle: 'Vérifier une image',
      verdictPassTitle: '✅ Œuvre authentique vérifiée !',
      verdictSnsTitle: '✅ Signature vérifiée via QR !',
      verdictWarnTitle: '⚠️ Sceau introuvable ou image modifiée',
    },
  }),
  de: makeFallbackSimple({
    mode: {
      simpleLabel: 'Einfach',
      advancedLabel: 'Erweitert',
      switchGroupAria: 'Zwischen Einfach- und Erweitert-Modus wechseln',
      switchToAdvancedHint: 'In den Erweitert-Modus wechseln',
      switchToSimpleHint: 'Zurück zum Einfach-Modus',
    },
    home: {
      headline: 'Deine Kunst. Dein Beweis.',
      subline: 'Immer kostenlos. Ohne Konto. Keine Bild-Uploads.',
      localOnlyBadge: '100 % lokal auf deinem Gerät',
      createCardTitle: 'Werk zertifizieren',
      verifyCardTitle: 'Werk prüfen',
      sampleDemoLink: '🔍 Prüfung mit einem Beispielbild testen',
    },
    create: {
      pageTitle: 'Meine Zeichnung signieren',
      step3Cta: 'Signieren & speichern',
      celebrationTitle: 'Deine signierte Zeichnung ist fertig!',
      backupCardTitle: '🔑 Wiederherstellungsschlüssel sichern (.chkey.json)',
    },
    verify: {
      pageTitle: 'Bild prüfen',
      verdictPassTitle: '✅ Authentisches Kunstwerk bestätigt!',
      verdictSnsTitle: '✅ Signatur per QR bestätigt!',
      verdictWarnTitle: '⚠️ Kein Siegel gefunden oder Bild verändert',
    },
  }),
  pt: makeFallbackSimple({
    mode: {
      simpleLabel: 'Simples',
      advancedLabel: 'Avançado',
      switchGroupAria: 'Alternar entre modo Simples e Avançado',
      switchToAdvancedHint: 'Mudar para modo Avançado',
      switchToSimpleHint: 'Voltar para modo Simples',
    },
    home: {
      headline: 'Sua arte. Sua prova.',
      subline: 'Sempre grátis. Sem cadastro. Sem envio de imagens.',
      localOnlyBadge: '100% local no seu dispositivo',
      createCardTitle: 'Certificar arte',
      verifyCardTitle: 'Verificar arte',
      sampleDemoLink: '🔍 Testar verificação com um desenho de exemplo',
    },
    create: {
      pageTitle: 'Assinar meu desenho',
      step3Cta: 'Assinar e salvar',
      celebrationTitle: 'Seu desenho assinado está pronto!',
      backupCardTitle: '🔑 Salvar chave de recuperação (.chkey.json)',
    },
    verify: {
      pageTitle: 'Verificar imagem',
      verdictPassTitle: '✅ Arte autêntica verificada!',
      verdictSnsTitle: '✅ Assinatura verificada via QR!',
      verdictWarnTitle: '⚠️ Selo não encontrado ou imagem alterada',
    },
  }),
  it: makeFallbackSimple({
    mode: {
      simpleLabel: 'Semplice',
      advancedLabel: 'Avanzata',
      switchGroupAria: 'Passa tra modalità Semplice e Avanzata',
      switchToAdvancedHint: 'Passa alla modalità Avanzata',
      switchToSimpleHint: 'Torna alla modalità Semplice',
    },
    home: {
      headline: 'La tua arte. La tua prova.',
      subline: 'Sempre gratis. Nessun account. Nessun caricamento.',
      localOnlyBadge: '100% locale sul tuo dispositivo',
      createCardTitle: 'Certifica opera',
      verifyCardTitle: 'Verifica opera',
      sampleDemoLink: '🔍 Prova la verifica con un disegno di esempio',
    },
    create: {
      pageTitle: 'Firma il mio disegno',
      step3Cta: 'Firma e salva',
      celebrationTitle: 'Il tuo disegno firmato è pronto!',
      backupCardTitle: '🔑 Salva chiave di recupero (.chkey.json)',
    },
    verify: {
      pageTitle: 'Controlla immagine',
      verdictPassTitle: '✅ Opera autentica verificata!',
      verdictSnsTitle: '✅ Firma verificata tramite QR!',
      verdictWarnTitle: '⚠️ Sigillo non trovato o immagine modificata',
    },
  }),
  ar: makeFallbackSimple({
    mode: {
      simpleLabel: 'بسيط',
      advancedLabel: 'متقدم',
      switchGroupAria: 'التبديل بين الوضع البسيط والمتقدم',
      switchToAdvancedHint: 'التبديل إلى الوضع المتقدم',
      switchToSimpleHint: 'العودة إلى الوضع البسيط',
    },
    home: {
      headline: 'فنك. دليلك.',
      subline: 'مجاني دائماً · بدون تسجيل · بدون رفع الصور',
      localOnlyBadge: 'يعمل 100% محلياً على جهازك فقط',
      createCardTitle: 'توثيق العمل',
      verifyCardTitle: 'التحقق من العمل',
      sampleDemoLink: '🔍 جرّب التحقق باستخدام رسمة تجريبية',
    },
    create: {
      pageTitle: 'توقيع رسمتي',
      step3Cta: 'توقيع وحفظ الصورة',
      celebrationTitle: 'رسمتك الموقّعة جاهزة!',
      backupCardTitle: '🔑 حفظ مفتاح الاسترداد (.chkey.json)',
    },
    verify: {
      pageTitle: 'فحص الصورة',
      verdictPassTitle: '✅ عمل أصلي موثّق!',
      verdictSnsTitle: '✅ تم التحقق من التوقيع عبر رمز QR!',
      verdictWarnTitle: '⚠️ لم يتم العثور على ختم أو تم تعديل الصورة',
    },
  }),
};
