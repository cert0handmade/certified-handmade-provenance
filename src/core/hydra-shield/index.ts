export {
  HYDRA_SHIELD_CHANGED_EVENT,
  HYDRA_SHIELD_STORAGE_KEY,
  isHydraShieldEnabled,
  setHydraShieldEnabled,
} from './config';
export {
  HYDRA_SHIELD_KEY_BYTES,
  HYDRA_SHIELD_MAGIC,
  HYDRA_SHIELD_PAYLOAD_BYTES,
  HYDRA_SHIELD_VERSION,
  decodeHydraShieldPayload,
  encodeHydraShieldPayload,
  generateHydraShieldKey,
} from './payload';
export type { HydraShieldPayload } from './payload';
export {
  HydraShieldCapacityError,
  embedHydraShield,
  extractHydraShield,
} from './watermark';
export type {
  HydraShieldEmbedOptions,
  HydraShieldEmbedResult,
  HydraShieldExtractResult,
} from './watermark';
export { recoverHydraShieldProofUrl } from './recover';
export type { HydraShieldRecovery } from './recover';
