import { z } from 'zod';

export const setAvatarSchema = z.object({ mediaId: z.uuid() });
