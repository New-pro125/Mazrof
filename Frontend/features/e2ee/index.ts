export type { E2eeDevice, E2eeBundle, E2eeDevicePage } from "./domain/e2ee";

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
  listPaginationDtoSchema,
  bundleDtoSchema,
} from "./contract/dto";

export {
  registerDeviceAction,
  listMyDevicesAction,
  listUserDevicesAction,
  rotateDeviceAction,
} from "./actions/devices";
export { replenishPrekeysAction, fetchBundleAction } from "./actions/prekeys";

export { useE2eeDevices, useE2eeDeviceActions, useE2eeBundle } from "./client/use-e2ee";
