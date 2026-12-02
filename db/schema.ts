// Postgres: website accounts for buyers and sellers. HubSpot stays the CRM; each account links to its
// HubSpot contact, and every request or offer it sends is recorded in `submissions` so the team can track it in /admin.
import {pgTable,text,integer,bigint,boolean,serial,index,uniqueIndex} from 'drizzle-orm/pg-core';

// Timestamps stay as milliseconds since epoch (plain numbers), exactly as before.
const ms=(name:string)=>bigint(name,{mode:'number'});

export const users=pgTable('users',{
 id:serial('id').primaryKey(),
 email:text('email').unique(), // stored lower case; optional since December 2026 (accounts sign in with their mobile)
 passwordHash:text('password_hash').notNull(), // pbkdf2$iterations$salt$hash (src/auth/password.ts)
 name:text('name').notNull(),
 phone:text('phone').notNull(), // Egyptian mobile, national 10 digits without the leading 0 (1xxxxxxxxx)
 isBroker:boolean('is_broker').notNull().default(false),
 company:text('company').notNull().default(''),
 hubspotContactId:text('hubspot_contact_id'),
 disabled:boolean('disabled').notNull().default(false),
 createdAt:ms('created_at').notNull(), // ms since epoch
 lastLoginAt:ms('last_login_at'),
},t=>[index('users_hubspot_contact').on(t.hubspotContactId),index('users_phone').on(t.phone)]);

// Only the SHA-256 of the cookie token is stored, so a database leak does not expose live sessions.
export const sessions=pgTable('sessions',{
 tokenHash:text('token_hash').primaryKey(),
 userId:integer('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
 expiresAt:ms('expires_at').notNull(),
 createdAt:ms('created_at').notNull(),
},t=>[index('sessions_user').on(t.userId)]);

// One row per buyer request, offer or "keep looking" sent from an account (live HubSpot submissions only).
export const submissions=pgTable('submissions',{
 id:serial('id').primaryKey(),
 userId:integer('user_id').notNull().references(()=>users.id,{onDelete:'cascade'}),
 kind:text('kind',{enum:['buyer_request','offer','keep_looking']}).notNull(),
 ref:text('ref').notNull().default(''), // BM- reference: the buyer's own request, or the request an offer answers
 hubspotContactId:text('hubspot_contact_id'),
 hubspotDealId:text('hubspot_deal_id'),
 summaryJson:text('summary_json').notNull(), // snapshot of what was sent
 createdAt:ms('created_at').notNull(),
},t=>[index('submissions_user').on(t.userId),index('submissions_contact').on(t.hubspotContactId)]);

// Rate counters shared by all server instances: failed sign-ins per IP and per e-mail, and buyer-chat requests
// per IP (key "chat:<ip>").
export const loginAttempts=pgTable('login_attempts',{
 key:text('key').primaryKey(),
 count:integer('count').notNull(),
 windowStart:ms('window_start').notNull(),
});

// Buyer-chat spend: one row per UTC day with totals only (no message text, no IP, no user). Written after every
// OpenAI reply; read by the daily spend cap (src/assistant/usage.ts) and the admin "AI chat" tab.
export const assistantUsage=pgTable('assistant_usage',{
 day:text('day').primaryKey(), // YYYY-MM-DD (UTC)
 requests:integer('requests').notNull().default(0), // OpenAI calls that returned (billed), including unusable replies
 failed:integer('failed').notNull().default(0), // of those, replies we could not use (cut off, refused, bad JSON)
 refused:integer('refused').notNull().default(0), // chat messages turned away because the daily cap was reached
 inputTokens:ms('input_tokens').notNull().default(0), // all prompt tokens, cached included
 cachedTokens:ms('cached_tokens').notNull().default(0),
 outputTokens:ms('output_tokens').notNull().default(0), // reasoning tokens included
 reasoningTokens:ms('reasoning_tokens').notNull().default(0),
 costMicros:ms('cost_micros').notNull().default(0), // estimated cost in millionths of a US dollar
});

// Close buyer ↔ seller matches found by src/matching/run.ts (admin "Matches"): one row per buyer request and seller
// offer pair, never suggested twice. The snapshot keeps what both sides wanted/offered and their contact details at
// match time, for the team only. status: new → called_buyer / called_seller → done | not_fit (ai_rejected rows are
// pairs the AI check judged not a fit; they stay hidden but stop the pair from being checked again).
export const matches=pgTable('matches',{
 id:serial('id').primaryKey(),
 buyerContactId:text('buyer_contact_id').notNull(),
 buyerRef:text('buyer_ref').notNull().default(''),
 sellerDealId:text('seller_deal_id').notNull(),
 sellerContactId:text('seller_contact_id').notNull().default(''),
 score:integer('score').notNull(),
 reasons:text('reasons').notNull().default(''), // rule reasons, " · " separated
 aiReason:text('ai_reason'),
 aiConfidence:text('ai_confidence'), // high | medium | low
 snapshotJson:text('snapshot_json').notNull(),
 status:text('status').notNull().default('new'),
 notes:text('notes').notNull().default(''),
 handledBy:text('handled_by').notNull().default(''),
 hubspotTask:boolean('hubspot_task').notNull().default(false),
 createdAt:ms('created_at').notNull(),
 updatedAt:ms('updated_at').notNull(),
},t=>[uniqueIndex('matches_pair').on(t.buyerContactId,t.sellerDealId),index('matches_status').on(t.status)]);

// Team admin accounts for /admin (separate from buyer/seller `users`). role: admin | supervisor. Supervisors also
// see the Team tab: add/disable admins, reset passwords and follow everyone's activity. The first supervisor is
// created once with the ADMIN_PASSWORD setup key (src/admin/auth.ts).
export const admins=pgTable('admins',{
 id:serial('id').primaryKey(),
 email:text('email').notNull().unique(), // lower case
 name:text('name').notNull(),
 passwordHash:text('password_hash').notNull(),
 role:text('role',{enum:['admin','supervisor']}).notNull().default('admin'),
 mustChangePassword:boolean('must_change_password').notNull().default(false), // set when a supervisor gives a temporary password
 pending:boolean('pending').notNull().default(false), // signed up with the team code; no access until a supervisor approves
 phone:text('phone').notNull().default(''), // mobile given at sign-up, for the supervisor to check who it is
 disabled:boolean('disabled').notNull().default(false),
 createdBy:text('created_by').notNull().default(''),
 createdAt:ms('created_at').notNull(),
 lastLoginAt:ms('last_login_at'),
});

// Small admin settings set from the Team tab. "team_code": hash of the code people need to request team access
// (no row = sign-up closed).
export const adminSettings=pgTable('admin_settings',{
 key:text('key').primaryKey(),
 value:text('value').notNull(),
 updatedBy:text('updated_by').notNull().default(''),
 updatedAt:ms('updated_at').notNull(),
});

// Admin sign-in sessions; only the SHA-256 of the cookie token is stored.
export const adminSessions=pgTable('admin_sessions',{
 tokenHash:text('token_hash').primaryKey(),
 adminId:integer('admin_id').notNull().references(()=>admins.id,{onDelete:'cascade'}),
 expiresAt:ms('expires_at').notNull(),
 createdAt:ms('created_at').notNull(),
},t=>[index('admin_sessions_admin').on(t.adminId)]);

// What each admin did (actions only, never page views), for the supervisor's Team tab. The name is copied so the
// log still reads correctly if an admin is renamed or removed.
export const adminActivity=pgTable('admin_activity',{
 id:serial('id').primaryKey(),
 adminId:integer('admin_id').references(()=>admins.id,{onDelete:'set null'}),
 adminName:text('admin_name').notNull(),
 area:text('area').notNull(), // session | buyers | sellers | matches | accounts | team
 action:text('action').notNull(), // e.g. approve, reject, status, notes, follow_up, reset, disable, sign_in
 target:text('target').notNull().default(''), // readable label: BM ref, account e-mail, match #id, admin e-mail
 detail:text('detail').notNull().default(''), // short extra text: new status, comment (trimmed)
 createdAt:ms('created_at').notNull(),
},t=>[index('admin_activity_admin').on(t.adminId,t.createdAt),index('admin_activity_time').on(t.createdAt)]);

export type User=typeof users.$inferSelect;
export type Admin=typeof admins.$inferSelect;
export type Submission=typeof submissions.$inferSelect;
