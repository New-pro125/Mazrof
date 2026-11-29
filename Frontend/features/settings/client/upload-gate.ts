export function canUpload(sizeBytes: number, maxLimitFileSizeMb: number): boolean {
  return sizeBytes <= maxLimitFileSizeMb * 1024 * 1024;
}
