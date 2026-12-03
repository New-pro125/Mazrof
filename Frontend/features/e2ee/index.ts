export type { E2eeDevice, E2eeBundle, E2eeDevicePage, E2eeCurrentDevice } from "./domain/e2ee";

export type {
  DeviceRegistrationInput,
  PrekeyReplenishmentInput,
  DeviceListQueryInput,
  UserParamsInput,
  BundleParamsInput,
} from "./contract/inputs";

export {
  deviceRegistrationInputSchema,
  prekeyReplenishmentInputSchema,
  deviceListQueryInputSchema,
  userParamsInputSchema,
  bundleParamsInputSchema,
} from "./contract/inputs";

export {
  oneTimePrekeyDtoSchema,
  deviceDtoSchema,
  currentDeviceDtoSchema,
  listPaginationDtoSchema,
  bundleDtoSchema,
} from "./contract/dto";

export {
  registerDeviceAction,
  getCurrentDeviceAction,
  listMyDevicesAction,
  listUserDevicesAction,
  rotateDeviceAction,
} from "./actions/devices";
export { replenishPrekeysAction, fetchBundleAction } from "./actions/prekeys";

export { useE2eeDevices, useE2eeDeviceActions, useE2eeBundle } from "./client/use-e2ee";

export { E2eeBootstrapProvider, useE2eeBootstrap } from "./client/use-e2ee-bootstrap";
export type { E2eeBootstrapState, E2eeBootstrapStatus } from "./domain/e2ee";
export { E2eeStatus } from "./ui/containers/e2ee-status";
