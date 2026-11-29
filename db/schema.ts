import { sql } from 'drizzle-orm';
import { bigint, check, index, integer, numeric, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const dateTime = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' });
const chainNumber = (name: string) => bigint(name, { mode: 'number' });

export const users = pgTable('users', {
  wallet_address: text('wallet_address').primaryKey(),
  display_name: text('display_name'),
  last_signed_in_at: dateTime('last_signed_in_at').notNull().defaultNow(),
  created_at: dateTime('created_at').notNull().defaultNow(),
}, (table) => [
  check('users_wallet_address_check', sql`${table.wallet_address} ~ '^0x[a-f0-9]{40}$'`),
]);

export const authNonces = pgTable('auth_nonces', {
  nonce: text('nonce').primaryKey(),
  wallet_address: text('wallet_address').notNull(),
  message: text('message').notNull(),
  expires_at: dateTime('expires_at').notNull(),
}, (table) => [index('idx_auth_nonces_expiration').on(table.expires_at)]);

export const walletSessions = pgTable('wallet_sessions', {
  token_hash: text('token_hash').primaryKey(),
  wallet_address: text('wallet_address').notNull().references(() => users.wallet_address, { onDelete: 'cascade' }),
  expires_at: dateTime('expires_at').notNull(),
}, (table) => [index('idx_wallet_sessions_expiration').on(table.expires_at)]);

export const bounties = pgTable('bounties', {
  id: uuid('id').primaryKey().defaultRandom(),
  onchain_bounty_id: chainNumber('onchain_bounty_id').unique(),
  title: text('title').notNull(),
  short_description: text('short_description').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  creator_address: text('creator_address').notNull().references(() => users.wallet_address, { onDelete: 'restrict' }),
  reward_wei: text('reward_wei').notNull(),
  reward_eth: numeric('reward_eth', { mode: 'number' }).notNull(),
  duration_hours: integer('duration_hours').notNull(),
  deadline: dateTime('deadline').notNull(),
  review_deadline: dateTime('review_deadline').notNull(),
  content_hash: text('content_hash').notNull(),
  creation_tx_hash: text('creation_tx_hash').notNull().unique(),
  status: text('status').notNull().default('Active'),
  winner_address: text('winner_address'),
  winner_submission_id: uuid('winner_submission_id'),
  created_at: dateTime('created_at').notNull().defaultNow(),
  updated_at: dateTime('updated_at').notNull().defaultNow(),
}, (table) => [
  check('bounties_title_check', sql`char_length(${table.title}) between 5 and 140`),
  check('bounties_short_description_check', sql`char_length(${table.short_description}) between 10 and 260`),
  check('bounties_description_check', sql`char_length(${table.description}) >= 20`),
  check('bounties_category_check', sql`${table.category} in ('Smart Contracts', 'dApp Development', 'Web3 Design', 'Security Audits', 'Agentic Wallets & MCP')`),
  check('bounties_reward_check', sql`${table.reward_eth} > 0`),
  check('bounties_duration_check', sql`${table.duration_hours} between 1 and 48`),
  check('bounties_tx_hash_check', sql`${table.creation_tx_hash} ~ '^0x[a-f0-9]{64}$'`),
  check('bounties_status_check', sql`${table.status} in ('Active', 'UnderReview', 'Completed', 'Expired', 'Refunded')`),
]);

export const submissions = pgTable('submissions', {
  id: uuid('id').primaryKey().defaultRandom(),
  bounty_id: uuid('bounty_id').notNull().references(() => bounties.id, { onDelete: 'cascade' }),
  onchain_bounty_id: chainNumber('onchain_bounty_id').notNull(),
  onchain_submission_id: chainNumber('onchain_submission_id'),
  contributor_address: text('contributor_address').notNull().references(() => users.wallet_address, { onDelete: 'restrict' }),
  title: text('title').notNull(),
  explanation: text('explanation').notNull(),
  evidence_url: text('evidence_url').notNull(),
  github_url: text('github_url'),
  additional_links: text('additional_links').array().notNull().default(sql`'{}'::text[]`),
  content_hash: text('content_hash').notNull(),
  tx_hash: text('tx_hash').notNull().unique(),
  status: text('status').notNull().default('Submitted'),
  created_at: dateTime('created_at').notNull().defaultNow(),
}, (table) => [
  unique('submissions_bounty_contributor_unique').on(table.bounty_id, table.contributor_address),
  index('idx_submissions_contributor').on(table.contributor_address),
  check('submissions_title_check', sql`char_length(${table.title}) between 4 and 140`),
  check('submissions_explanation_check', sql`char_length(${table.explanation}) >= 20`),
  check('submissions_tx_hash_check', sql`${table.tx_hash} ~ '^0x[a-f0-9]{64}$'`),
  check('submissions_status_check', sql`${table.status} in ('Submitted', 'Winner', 'NotSelected')`),
]);

export const transactions = pgTable('transactions', {
  id: uuid('id').primaryKey().defaultRandom(),
  bounty_id: uuid('bounty_id').references(() => bounties.id, { onDelete: 'set null' }),
  onchain_bounty_id: chainNumber('onchain_bounty_id'),
  bounty_title: text('bounty_title').notNull(),
  tx_type: text('tx_type').notNull(),
  amount_eth: numeric('amount_eth', { mode: 'number' }).notNull(),
  sender_address: text('sender_address').notNull(),
  recipient_address: text('recipient_address').notNull(),
  tx_hash: text('tx_hash').notNull().unique(),
  status: text('status').notNull().default('Pending'),
  block_number: chainNumber('block_number'),
  created_at: dateTime('created_at').notNull().defaultNow(),
}, (table) => [
  index('idx_transactions_bounty').on(table.bounty_id),
  index('idx_transactions_sender').on(table.sender_address),
  index('idx_transactions_recipient').on(table.recipient_address),
  check('transactions_type_check', sql`${table.tx_type} in ('BountyFunding', 'Submission', 'RewardPayout', 'Refund')`),
  check('transactions_amount_check', sql`${table.amount_eth} >= 0`),
  check('transactions_sender_check', sql`${table.sender_address} ~ '^0x[a-f0-9]{40}$'`),
  check('transactions_recipient_check', sql`${table.recipient_address} ~ '^0x[a-f0-9]{40}$'`),
  check('transactions_tx_hash_check', sql`${table.tx_hash} ~ '^0x[a-f0-9]{64}$'`),
  check('transactions_status_check', sql`${table.status} in ('Pending', 'Confirmed', 'Failed')`),
]);
