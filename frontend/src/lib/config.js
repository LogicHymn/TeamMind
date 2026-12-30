const rawClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || "";

export const GOOGLE_CLIENT_ID =
  rawClientId && !rawClientId.startsWith("<") ? rawClientId : "";

export const hasGoogleClientId = Boolean(GOOGLE_CLIENT_ID);
