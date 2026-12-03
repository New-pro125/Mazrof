export type E2eeDevice = {
  deviceId: string;
  userId: string;
  identityPublicKey: string;
  signingPublicKey: string;
  identitySignature: string;
  signedPrekeyId: number;
  hasOneTimePreKeys: boolean;
  rotatedAt: string | null;
  createdAt: string;
};

export type E2eeCurrentDevice = {
  deviceId: string;
  device: E2eeDevice | null;
};

export type E2eeBootstrapStatus =
  | "idle"
  | "checking"
  | "generating"
  | "registering"
  | "ready"
  | "keys_missing"
  | "unsupported"
  | "storage_unavailable"
  | "error";

export type E2eeBootstrapState = {
  status: E2eeBootstrapStatus;
  message: string | null;
  registeredAt: string | null;
  deviceId: string | null;
};

export type E2eeBundle = {
  deviceId: string;
  userId: string;
  signingPublicKey: string;
  identityPublicKey: string;
  identitySignature: string;
  signedPrekey: {
    id: number;
    publicKey: string;
    signature: string;
  };
  oneTimePrekey: {
    id: number;
    publicKey: string;
  };
};

export type E2eeDevicePage = {
  items: E2eeDevice[];
  nextCursor: string | null;
  pageSize: number;
};
