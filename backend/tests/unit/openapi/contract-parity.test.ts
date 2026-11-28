import { describe, expect, it } from 'vitest';
import { ApiDocumentBuilder } from '@/core/http/openapi/api-document.builder.js';
import type { OpenApiRegistry } from '@/core/http/openapi/openapi.registry.js';
import type { RegisteredOperation } from '@/core/http/openapi/openapi.types.js';
import {
  authContracts,
  authenticationResponse,
  oauthCallbackContract,
} from '@/modules/auth/web/dto/auth.openapi.js';
import { messageContracts, resourceResponse } from '@/modules/messages/web/dto/message.openapi.js';

function documentFor(operation: RegisteredOperation) {
  const registry = { all: () => [operation] } as unknown as OpenApiRegistry;

  return new ApiDocumentBuilder(registry).document();
}

describe('OpenAPI contract parity (A5, A6, M7)', () => {
  it('documents the OAuth JSON callback with the authentication response DTO', () => {
    const contract = oauthCallbackContract('github');

    expect(contract.responses[200]?.schema).toBe(authenticationResponse);
  });

  it('documents logout without a required request body', () => {
    expect(authContracts.logout.request?.bodyRequired).toBe(false);

    const document = documentFor({
      method: 'post',
      path: '/api/auth/logout',
      contract: authContracts.logout,
    });

    const requestBody = document.paths?.['/api/auth/logout']?.post?.requestBody;
    expect(requestBody && 'required' in requestBody ? requestBody.required : undefined).toBe(false);
  });

  it('keeps message success responses on the shared response factory', () => {
    for (const contract of Object.values(messageContracts)) {
      for (const [status, response] of Object.entries(contract.responses)) {
        if (!status.startsWith('2') || response.schema === undefined) {
          continue;
        }

        expect(response).toEqual(resourceResponse(response.description, response.schema));
      }
    }
  });
});
