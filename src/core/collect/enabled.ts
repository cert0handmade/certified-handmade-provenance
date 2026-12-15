// Preview on loopback; hosted builds require explicit operator opt-in.
const flag = import.meta.env.VITE_CHM_COLLECT;
export const collectEnabled = flag === '1' || (flag === undefined && typeof window !== 'undefined'
  && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname));
