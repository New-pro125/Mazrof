const ONE_TIME_PREKEY_COUNT = 50;
const MAX_31_BIT_ID = 2_147_483_647;
const encoder = new TextEncoder();

export type GeneratedE2eeKeyMaterial = {
  signingPrivateKey: CryptoKey;
  identityPrivateKey: CryptoKey;
  signingPublicKey: string;
  identityPublicKey: string;
  identitySignature: string;
  signedPrekey: {
    id: number;
    privateKey: CryptoKey;
    publicKey: string;
    signature: string;
  };
  oneTimePrekeys: Array<{
    id: number;
    privateKey: CryptoKey;
    publicKey: string;
  }>;
};

export async function isE2eeCryptoSupported(
  subtle: SubtleCrypto | null | undefined = globalThis.crypto?.subtle,
): Promise<boolean> {
  if (!subtle) {
    return false;
  }

  try {
    await subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    await subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]);
    return true;
  } catch {
    return false;
  }
}

export function base64UrlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";

  for (const byte of view) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function random31BitId(): number {
  const buffer = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buffer);
  const value = buffer[0] & 0x7fffffff;

  return value === 0 ? 1 : value;
}

function uniquePrekeyIds(count: number): number[] {
  const ids = new Set<number>();

  while (ids.size < count) {
    ids.add(random31BitId());
  }

  return [...ids];
}

async function exportRaw(subtle: SubtleCrypto, key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await subtle.exportKey("raw", key));
}

async function signLabeled(
  subtle: SubtleCrypto,
  privateKey: CryptoKey,
  label: string,
  payload: Uint8Array,
): Promise<Uint8Array> {
  const prefix = encoder.encode(label);
  const data = new Uint8Array(prefix.length + payload.length);
  data.set(prefix);
  data.set(payload, prefix.length);

  return new Uint8Array(await subtle.sign({ name: "Ed25519" }, privateKey, data));
}

export async function createKeyMaterial(
  subtle: SubtleCrypto = globalThis.crypto.subtle,
): Promise<GeneratedE2eeKeyMaterial> {
  const signing = (await subtle.generateKey({ name: "Ed25519" }, false, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const identity = (await subtle.generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as CryptoKeyPair;
  const signedPrekey = (await subtle.generateKey({ name: "X25519" }, false, [
    "deriveBits",
  ])) as CryptoKeyPair;

  const identityPublic = await exportRaw(subtle, identity.publicKey);
  const signedPrekeyPublic = await exportRaw(subtle, signedPrekey.publicKey);
  const signedPrekeyId = random31BitId();
  const identitySignature = await signLabeled(
    subtle,
    signing.privateKey,
    "e2ee-identity:",
    identityPublic,
  );
  const signedPrekeySignature = await signLabeled(
    subtle,
    signing.privateKey,
    `e2ee-signed-prekey:${signedPrekeyId}:`,
    signedPrekeyPublic,
  );

  const oneTimePrekeys = await Promise.all(
    uniquePrekeyIds(ONE_TIME_PREKEY_COUNT).map(async (id) => {
      const pair = (await subtle.generateKey({ name: "X25519" }, false, [
        "deriveBits",
      ])) as CryptoKeyPair;

      return {
        id,
        privateKey: pair.privateKey,
        publicKey: base64UrlEncode(await exportRaw(subtle, pair.publicKey)),
      };
    }),
  );

  return {
    signingPrivateKey: signing.privateKey,
    identityPrivateKey: identity.privateKey,
    signingPublicKey: base64UrlEncode(await exportRaw(subtle, signing.publicKey)),
    identityPublicKey: base64UrlEncode(identityPublic),
    identitySignature: base64UrlEncode(identitySignature),
    signedPrekey: {
      id: signedPrekeyId,
      privateKey: signedPrekey.privateKey,
      publicKey: base64UrlEncode(signedPrekeyPublic),
      signature: base64UrlEncode(signedPrekeySignature),
    },
    oneTimePrekeys,
  };
}

export { MAX_31_BIT_ID };
