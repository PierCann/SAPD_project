CREATE TABLE IF NOT EXISTS teachers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  teacher_id uuid NOT NULL REFERENCES teachers(id),
  status text NOT NULL DEFAULT 'LOBBY',
  config jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_teacher_idx ON sessions(teacher_id, created_at DESC);

CREATE TABLE IF NOT EXISTS teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id),
  name text NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(session_id, name),
  UNIQUE(session_id, id)
);

-- Only the first event owns the command key. Subsequent events reference it.
CREATE TABLE IF NOT EXISTS domain_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id),
  sequence_number integer NOT NULL CHECK (sequence_number > 0),
  command_id uuid,
  parent_command_id uuid,
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('TEACHER','STUDENT')),
  actor_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(command_id, parent_command_id) = 1),
  CONSTRAINT events_command_key UNIQUE(command_id),
  CONSTRAINT events_sequence_key UNIQUE(session_id, sequence_number),
  UNIQUE(session_id, command_id),
  FOREIGN KEY (session_id, parent_command_id) REFERENCES domain_events(session_id, command_id)
);
CREATE INDEX IF NOT EXISTS events_parent_idx ON domain_events(parent_command_id)
  WHERE parent_command_id IS NOT NULL;

CREATE OR REPLACE FUNCTION reject_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'domain_events is append-only' USING ERRCODE = '55000';
END;
$$;
CREATE OR REPLACE TRIGGER events_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
  ON domain_events FOR EACH STATEMENT EXECUTE FUNCTION reject_event_mutation();

CREATE TABLE IF NOT EXISTS round_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES sessions(id),
  round_number integer NOT NULL CHECK (round_number > 0),
  sequence_number integer NOT NULL,
  state_snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(session_id, round_number),
  UNIQUE(session_id, sequence_number),
  FOREIGN KEY (session_id, sequence_number) REFERENCES domain_events(session_id, sequence_number)
);

CREATE TABLE IF NOT EXISTS session_projections (
  session_id uuid PRIMARY KEY REFERENCES sessions(id),
  phase text NOT NULL,
  current_round_number integer NOT NULL DEFAULT 0 CHECK (current_round_number >= 0),
  last_sequence_number integer NOT NULL DEFAULT 0 CHECK (last_sequence_number >= 0),
  expires_at timestamptz,
  team_count integer NOT NULL DEFAULT 0 CHECK (team_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leaderboard_projections (
  session_id uuid NOT NULL,
  team_id uuid NOT NULL,
  team_name text NOT NULL,
  score integer NOT NULL DEFAULT 0,
  correct_streak integer NOT NULL DEFAULT 0 CHECK (correct_streak >= 0),
  last_round_delta integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, team_id),
  FOREIGN KEY (session_id, team_id) REFERENCES teams(session_id, id)
);
CREATE INDEX IF NOT EXISTS leaderboard_rank_idx
  ON leaderboard_projections(session_id, score DESC, team_id);

CREATE TABLE IF NOT EXISTS round_answer_projections (
  session_id uuid NOT NULL,
  round_number integer NOT NULL CHECK (round_number > 0),
  team_id uuid NOT NULL,
  command_id uuid NOT NULL UNIQUE,
  is_correct boolean NOT NULL,
  points_earned integer NOT NULL,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, round_number, team_id),
  FOREIGN KEY (session_id, team_id) REFERENCES teams(session_id, id),
  FOREIGN KEY (session_id, command_id) REFERENCES domain_events(session_id, command_id)
);
