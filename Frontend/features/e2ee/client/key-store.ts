import type { GeneratedE2eeKeyMaterial } from "./crypto";

const DB_NAME = "mazrof-e2ee";
const DB_VERSION = 1;
const STORE_NAME = "key-bundles";

export type E2eeKeyMaterial = GeneratedE2eeKeyMaterial & {
  createdAt: string;
};

export type StoredE2eeKeyBundle = {
  id: string;
  version: 1;
  userId: string;
  deviceId: string;
  createdAt: string;
  registeredAt: string | null;
  active: E2eeKeyMaterial | null;
  pendingRotation: E2eeKeyMaterial | null;
};

export interface E2eeKeyStore {
  get(userId: string, deviceId: string): Promise<StoredE2eeKeyBundle | null>;
  createIfAbsent(record: StoredE2eeKeyBundle): Promise<StoredE2eeKeyBundle>;
  put(record: StoredE2eeKeyBundle): Promise<void>;
  delete(userId: string, deviceId: string): Promise<void>;
}

export class E2eeStorageError extends Error {
  constructor(
    message = "Encryption keys could not be stored",
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = "E2eeStorageError";
  }
}

function recordId(userId: string, deviceId: string): string {
  return `${userId}:${deviceId}`;
}

function isConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: string }).name === "ConstraintError"
  );
}

function toStorageError(error: unknown): E2eeStorageError {
  if (error instanceof E2eeStorageError) {
    return error;
  }

  return new E2eeStorageError("Encryption keys could not be stored", error);
}

export class IndexedDbE2eeKeyStore implements E2eeKeyStore {
  private database: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory | undefined = globalThis.indexedDB) {}

  async get(userId: string, deviceId: string): Promise<StoredE2eeKeyBundle | null> {
    const db = await this.open();

    try {
      const value = await this.read<StoredE2eeKeyBundle | undefined>(db, (store) =>
        store.get(recordId(userId, deviceId)),
      );

      return value ?? null;
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async createIfAbsent(record: StoredE2eeKeyBundle): Promise<StoredE2eeKeyBundle> {
    const db = await this.open();

    try {
      await this.add(db, record);
      return record;
    } catch (error) {
      if (isConstraintError(error)) {
        const existing = await this.get(record.userId, record.deviceId);
        if (existing) {
          return existing;
        }
      }

      throw toStorageError(error);
    }
  }

  async put(record: StoredE2eeKeyBundle): Promise<void> {
    const db = await this.open();

    try {
      await this.write(db, (store) => store.put(record));
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async delete(userId: string, deviceId: string): Promise<void> {
    const db = await this.open();

    try {
      await this.write(db, (store) => store.delete(recordId(userId, deviceId)));
    } catch (error) {
      throw toStorageError(error);
    }
  }

  private open(): Promise<IDBDatabase> {
    if (!this.database) {
      this.database = new Promise<IDBDatabase>((resolve, reject) => {
        if (!this.factory) {
          reject(new E2eeStorageError("IndexedDB is unavailable"));
          return;
        }

        let request: IDBOpenDBRequest;

        try {
          request = this.factory.open(DB_NAME, DB_VERSION);
        } catch (error) {
          reject(toStorageError(error));
          return;
        }

        request.onupgradeneeded = () => {
          const db = request.result;

          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "id" });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          reject(new E2eeStorageError("IndexedDB could not be opened", request.error));
        request.onblocked = () =>
          reject(new E2eeStorageError("IndexedDB upgrade was blocked"));
      });
    }

    return this.database;
  }

  private read<T>(db: IDBDatabase, operation: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readonly");
      const request = operation(transaction.objectStore(STORE_NAME));

      transaction.oncomplete = () => resolve(request.result as T);
      transaction.onerror = () =>
        reject(new E2eeStorageError("Encryption keys could not be read", transaction.error));
      transaction.onabort = () =>
        reject(new E2eeStorageError("Encryption key read was aborted", transaction.error));
    });
  }

  private add(db: IDBDatabase, record: StoredE2eeKeyBundle): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const request = transaction.objectStore(STORE_NAME).add(record);
      let failure: unknown = null;

      request.onerror = (event) => {
        failure = request.error;
        event.preventDefault();
      };
      transaction.oncomplete = () => (failure ? reject(failure) : resolve());
      transaction.onerror = () => reject(failure ?? transaction.error);
      transaction.onabort = () => reject(failure ?? transaction.error);
    });
  }

  private write(db: IDBDatabase, operation: (store: IDBObjectStore) => IDBRequest): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const request = operation(transaction.objectStore(STORE_NAME));
      let failure: unknown = null;

      request.onerror = (event) => {
        failure = request.error;
        event.preventDefault();
      };
      transaction.oncomplete = () => (failure ? reject(failure) : resolve());
      transaction.onerror = () => reject(failure ?? transaction.error);
      transaction.onabort = () => reject(failure ?? transaction.error);
    });
  }
}

export function createIndexedDbKeyStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): E2eeKeyStore {
  return new IndexedDbE2eeKeyStore(factory);
}
