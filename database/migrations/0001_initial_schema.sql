-- ABODI CHAT initial schema
-- PostgreSQL 17 / Neon
-- Stores only room membership, active invitations, each participant's current draft,
-- and the single latest completed message. No message-history table is created.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version varchar(100) PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status varchar(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  last_completed_message text,
  last_completed_by_member_id uuid,
  last_completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (last_completed_message IS NULL AND last_completed_by_member_id IS NULL AND last_completed_at IS NULL)
    OR
    (last_completed_message IS NOT NULL AND last_completed_by_member_id IS NOT NULL AND last_completed_at IS NOT NULL)
  )
);

CREATE TABLE room_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  participant_slot smallint NOT NULL CHECK (participant_slot IN (1, 2)),
  session_token_hash char(64) NOT NULL UNIQUE,
  session_expires_at timestamptz NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, participant_slot),
  UNIQUE (room_id, id)
);

ALTER TABLE rooms
  ADD CONSTRAINT rooms_last_completed_member_fk
  FOREIGN KEY (id, last_completed_by_member_id)
  REFERENCES room_members (room_id, id)
  DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE room_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL UNIQUE REFERENCES rooms(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE live_drafts (
  room_id uuid NOT NULL,
  member_id uuid NOT NULL,
  content text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id),
  FOREIGN KEY (room_id, member_id)
    REFERENCES room_members (room_id, id)
    ON DELETE CASCADE,
  CHECK (char_length(content) <= 10000)
);

CREATE INDEX room_members_room_id_idx ON room_members(room_id);
CREATE INDEX room_invites_expiry_idx ON room_invites(expires_at);
CREATE INDEX live_drafts_room_id_updated_at_idx ON live_drafts(room_id, updated_at DESC);

INSERT INTO schema_migrations (version) VALUES ('0001_initial_schema');

COMMIT;
