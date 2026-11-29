CREATE TABLE "auth_nonces" (
	"nonce" text PRIMARY KEY,
	"wallet_address" text NOT NULL,
	"message" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bounties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"onchain_bounty_id" bigint UNIQUE,
	"title" text NOT NULL,
	"short_description" text NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"creator_address" text NOT NULL,
	"reward_wei" text NOT NULL,
	"reward_eth" numeric NOT NULL,
	"duration_hours" integer NOT NULL,
	"deadline" timestamp with time zone NOT NULL,
	"review_deadline" timestamp with time zone NOT NULL,
	"content_hash" text NOT NULL,
	"creation_tx_hash" text NOT NULL UNIQUE,
	"status" text DEFAULT 'Active' NOT NULL,
	"winner_address" text,
	"winner_submission_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bounties_title_check" CHECK (char_length("title") between 5 and 140),
	CONSTRAINT "bounties_short_description_check" CHECK (char_length("short_description") between 10 and 260),
	CONSTRAINT "bounties_description_check" CHECK (char_length("description") >= 20),
	CONSTRAINT "bounties_category_check" CHECK ("category" in ('Smart Contracts', 'dApp Development', 'Web3 Design', 'Security Audits', 'Agentic Wallets & MCP')),
	CONSTRAINT "bounties_reward_check" CHECK ("reward_eth" > 0),
	CONSTRAINT "bounties_duration_check" CHECK ("duration_hours" between 1 and 48),
	CONSTRAINT "bounties_tx_hash_check" CHECK ("creation_tx_hash" ~ '^0x[a-f0-9]{64}$'),
	CONSTRAINT "bounties_status_check" CHECK ("status" in ('Active', 'UnderReview', 'Completed', 'Expired', 'Refunded'))
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"bounty_id" uuid NOT NULL,
	"onchain_bounty_id" bigint NOT NULL,
	"onchain_submission_id" bigint,
	"contributor_address" text NOT NULL,
	"title" text NOT NULL,
	"explanation" text NOT NULL,
	"evidence_url" text NOT NULL,
	"github_url" text,
	"additional_links" text[] DEFAULT '{}'::text[] NOT NULL,
	"content_hash" text NOT NULL,
	"tx_hash" text NOT NULL UNIQUE,
	"status" text DEFAULT 'Submitted' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "submissions_bounty_contributor_unique" UNIQUE("bounty_id","contributor_address"),
	CONSTRAINT "submissions_title_check" CHECK (char_length("title") between 4 and 140),
	CONSTRAINT "submissions_explanation_check" CHECK (char_length("explanation") >= 20),
	CONSTRAINT "submissions_tx_hash_check" CHECK ("tx_hash" ~ '^0x[a-f0-9]{64}$'),
	CONSTRAINT "submissions_status_check" CHECK ("status" in ('Submitted', 'Winner', 'NotSelected'))
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"bounty_id" uuid,
	"onchain_bounty_id" bigint,
	"bounty_title" text NOT NULL,
	"tx_type" text NOT NULL,
	"amount_eth" numeric NOT NULL,
	"sender_address" text NOT NULL,
	"recipient_address" text NOT NULL,
	"tx_hash" text NOT NULL UNIQUE,
	"status" text DEFAULT 'Pending' NOT NULL,
	"block_number" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_type_check" CHECK ("tx_type" in ('BountyFunding', 'Submission', 'RewardPayout', 'Refund')),
	CONSTRAINT "transactions_amount_check" CHECK ("amount_eth" >= 0),
	CONSTRAINT "transactions_sender_check" CHECK ("sender_address" ~ '^0x[a-f0-9]{40}$'),
	CONSTRAINT "transactions_recipient_check" CHECK ("recipient_address" ~ '^0x[a-f0-9]{40}$'),
	CONSTRAINT "transactions_tx_hash_check" CHECK ("tx_hash" ~ '^0x[a-f0-9]{64}$'),
	CONSTRAINT "transactions_status_check" CHECK ("status" in ('Pending', 'Confirmed', 'Failed'))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"wallet_address" text PRIMARY KEY,
	"display_name" text,
	"last_signed_in_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_wallet_address_check" CHECK ("wallet_address" ~ '^0x[a-f0-9]{40}$')
);
--> statement-breakpoint
CREATE TABLE "wallet_sessions" (
	"token_hash" text PRIMARY KEY,
	"wallet_address" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_auth_nonces_expiration" ON "auth_nonces" ("expires_at");--> statement-breakpoint
CREATE INDEX "idx_submissions_contributor" ON "submissions" ("contributor_address");--> statement-breakpoint
CREATE INDEX "idx_transactions_bounty" ON "transactions" ("bounty_id");--> statement-breakpoint
CREATE INDEX "idx_transactions_sender" ON "transactions" ("sender_address");--> statement-breakpoint
CREATE INDEX "idx_transactions_recipient" ON "transactions" ("recipient_address");--> statement-breakpoint
CREATE INDEX "idx_wallet_sessions_expiration" ON "wallet_sessions" ("expires_at");--> statement-breakpoint
ALTER TABLE "bounties" ADD CONSTRAINT "bounties_creator_address_users_wallet_address_fkey" FOREIGN KEY ("creator_address") REFERENCES "users"("wallet_address") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_bounty_id_bounties_id_fkey" FOREIGN KEY ("bounty_id") REFERENCES "bounties"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_contributor_address_users_wallet_address_fkey" FOREIGN KEY ("contributor_address") REFERENCES "users"("wallet_address") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_bounty_id_bounties_id_fkey" FOREIGN KEY ("bounty_id") REFERENCES "bounties"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "wallet_sessions" ADD CONSTRAINT "wallet_sessions_wallet_address_users_wallet_address_fkey" FOREIGN KEY ("wallet_address") REFERENCES "users"("wallet_address") ON DELETE CASCADE;