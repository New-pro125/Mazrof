export function generateKeyPair(...args: unknown[]): Promise<{
    publicKey: string;
    privateKey: string;
}>;
export function encryptMessage(...args: unknown[]): Promise<ArrayBuffer>;
export function decryptMessage(...args: unknown[]): Promise<string>;
