import {
  getCurrentDeviceAction,
  registerDeviceAction,
  rotateDeviceAction,
} from "../actions/devices";

import type { E2eeBootstrapDeps } from "./bootstrap";
import { createKeyMaterial, isE2eeCryptoSupported } from "./crypto";
import { createIndexedDbKeyStore } from "./key-store";

export function createDefaultE2eeDependencies(): E2eeBootstrapDeps {
  return {
    crypto: {
      isSupported: () => isE2eeCryptoSupported(),
      createKeyMaterial: () => createKeyMaterial(),
    },
    keyStore: createIndexedDbKeyStore(),
    actions: {
      getCurrentDevice: () => getCurrentDeviceAction(),
      register: (input) => registerDeviceAction(input),
      rotate: (input) => rotateDeviceAction(input),
    },
  };
}
