import type { ErrorMapper } from '@/core/errors/error-mapper.js';

/** Declares the HTTP statuses owned by one feature module. */
export interface ModuleErrorCatalog {
  register(mapper: ErrorMapper): void;
}

/** Registers several module catalogs on the same central mapper. */
export class CombinedErrorCatalog implements ModuleErrorCatalog {
  constructor(private readonly catalogs: readonly ModuleErrorCatalog[]) {}

  register(mapper: ErrorMapper): void {
    for (const catalog of this.catalogs) {
      catalog.register(mapper);
    }
  }
}

export const combineErrorCatalogs = (...catalogs: ModuleErrorCatalog[]): ModuleErrorCatalog =>
  new CombinedErrorCatalog(catalogs);
