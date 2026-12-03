/** @jest-environment node */
import {
  base64UrlDecode,
  base64UrlEncode,
  createKeyMaterial,
  isE2eeCryptoSupported,
} from "../client/crypto";

const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();

function concat(...parts: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

async function verifySignature(
  signingPublicKey: string,
  signature: string,
  payload: Uint8Array<ArrayBuffer>,
): Promise<boolean> {
  const key = await subtle.importKey(
    "raw",
    base64UrlDecode(signingPublicKey),
    { name: "Ed25519" },
    false,
    ["verify"],
  );
  return subtle.verify({ name: "Ed25519" }, key, base64UrlDecode(signature), payload);
}

describe("E2EE WebCrypto", () => {
  it("detects support and rejects a missing or failing subtle implementation", async () => {
    await expect(isE2eeCryptoSupported()).resolves.toBe(true);
    await expect(isE2eeCryptoSupported(null)).resolves.toBe(false);
    await expect(
      isE2eeCryptoSupported({
        generateKey: () => Promise.reject(new Error("unsupported")),
      } as unknown as SubtleCrypto),
    ).resolves.toBe(false);
  });

  it("round-trips unpadded base64url", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const encoded = base64UrlEncode(bytes);

    expect(encoded).not.toMatch(/[+/=]/);
    expect(Array.from(base64UrlDecode(encoded))).toEqual(Array.from(bytes));
  });

  it("generates public material with backend-compatible lengths and signatures", async () => {
    const material = await createKeyMaterial();

    expect(material.signingPublicKey).toHaveLength(43);
    expect(material.identityPublicKey).toHaveLength(43);
    expect(material.identitySignature).toHaveLength(86);
    expect(material.signedPrekey.publicKey).toHaveLength(43);
    expect(material.signedPrekey.signature).toHaveLength(86);
    expect(material.oneTimePrekeys).toHaveLength(50);
    expect(material.signingPrivateKey.extractable).toBe(false);
    expect(material.identityPrivateKey.extractable).toBe(false);
    expect(material.signingPrivateKey.usages).toEqual(["sign"]);

    await expect(
      verifySignature(
        material.signingPublicKey,
        material.identitySignature,
        concat(encoder.encode("e2ee-identity:"), base64UrlDecode(material.identityPublicKey)),
      ),
    ).resolves.toBe(true);

    await expect(
      verifySignature(
        material.signingPublicKey,
        material.signedPrekey.signature,
        concat(
          encoder.encode(`e2ee-signed-prekey:${material.signedPrekey.id}:`),
          base64UrlDecode(material.signedPrekey.publicKey),
        ),
      ),
    ).resolves.toBe(true);
  });

  it("generates 50 unique positive 31-bit one-time prekey ids", async () => {
    const material = await createKeyMaterial();
    const ids = material.oneTimePrekeys.map((prekey) => prekey.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toBeGreaterThan(0);
      expect(id).toBeLessThanOrEqual(2_147_483_647);
    }
  });
});
