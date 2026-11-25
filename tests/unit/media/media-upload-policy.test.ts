import { describe, expect, it } from 'vitest';
import { InvalidMediaInputException } from '@/core/errors/domain.error.js';
import { MediaUploadPolicy } from '@/modules/media/logic/media-upload-policy.js';

describe('media upload policy (R6)', () => {
  it('fails at boot when an allowed content type has no extension', () => {
    expect(() => MediaUploadPolicy.from('image/custom')).toThrow(/extension/);
  });

  it('owns the allowlist and the extension for each allowed type', () => {
    const policy = MediaUploadPolicy.from('image/png, image/jpeg');

    expect(policy.contentTypes).toEqual(['image/png', 'image/jpeg']);
    expect(policy.extensionFor('image/png')).toBe('png');
    expect(policy.extensionFor('image/jpeg')).toBe('jpg');
  });

  it('rejects unsupported types and non-positive byte counts at runtime', () => {
    const policy = MediaUploadPolicy.from('image/png');

    expect(() => policy.assert('image/svg+xml', 5)).toThrow(InvalidMediaInputException);
    expect(() => policy.assert('image/png', 0)).toThrow(InvalidMediaInputException);
  });
});
