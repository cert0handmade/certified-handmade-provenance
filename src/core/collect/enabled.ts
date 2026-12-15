// Enabled by default for the production release; set VITE_CHM_COLLECT=0 to disable.
export const collectEnabled = import.meta.env.VITE_CHM_COLLECT !== '0';
