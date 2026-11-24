import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from '@/core/database/schema/auth.schema.js';

/**
 * Notification tables owned by the `notifications` module.
 *
 * Target handles are encrypted at rest; only a hash and a short hint are
 * available for lookup and display. The outbox is the durable delivery record:
 * one row per event, recipient, and type, with attempts and status kept for
 * retries and reconciliation.
 */
export const notificationTargets = pgTable(
  'notification_targets',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: text('platform').notNull(),
    handleCiphertext: text('handle_ciphertext').notNull(),
    handleIv: text('handle_iv').notNull(),
    handleAuthTag: text('handle_auth_tag').notNull(),
    handleHash: text('handle_hash').notNull(),
    handleHint: text('handle_hint').notNull(),
    label: text('label'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'notification_targets_platform_check',
      sql`${table.platform} in ('web', 'ios', 'android', 'custom')`,
    ),
    check('notification_targets_handle_hash_check', sql`char_length(${table.handleHash}) = 64`),
    check(
      'notification_targets_handle_hint_check',
      sql`char_length(${table.handleHint}) between 1 and 4`,
    ),
    check(
      'notification_targets_label_check',
      sql`${table.label} is null or char_length(${table.label}) between 1 and 120`,
    ),
    uniqueIndex('notification_targets_user_hash_active_unique')
      .on(table.userId, table.handleHash)
      .where(sql`${table.revokedAt} is null`),
    index('notification_targets_user_created_index').on(table.userId, table.createdAt.desc()),
  ],
);

export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    eventId: uuid('event_id').notNull(),
    targetId: uuid('target_id')
      .notNull()
      .references(() => notificationTargets.id, { onDelete: 'restrict' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'notification_outbox_type_check',
      sql`${table.type} in ('message_created', 'message_reply', 'mention_created')`,
    ),
    check(
      'notification_outbox_status_check',
      sql`${table.status} in ('pending', 'sent', 'failed', 'dead')`,
    ),
    check('notification_outbox_attempts_check', sql`${table.attempts} >= 0`),
    uniqueIndex('notification_outbox_event_user_type_unique').on(
      table.eventId,
      table.userId,
      table.type,
    ),
    index('notification_outbox_status_next_index').on(table.status, table.nextAttemptAt),
    index('notification_outbox_user_created_index').on(table.userId, table.createdAt.desc()),
  ],
);
