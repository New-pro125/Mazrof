import "server-only";

import { requireSession } from "@/shared/server/auth";

import { toDomainUserFromShared } from "../contract/session.mapper";
import type { SessionUser } from "../domain/session";

export async function getViewer(): Promise<SessionUser> {
  const session = await requireSession();
  return toDomainUserFromShared(session);
}
