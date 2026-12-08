CREATE TABLE telegram_link_codes (
  token_hash BYTEA PRIMARY KEY,
  customer_account_id UUID NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_telegram_link_codes_account_expiry
  ON telegram_link_codes (customer_account_id, expires_at);

CREATE TABLE telegram_customer_links (
  customer_account_id UUID PRIMARY KEY REFERENCES customer_accounts(id) ON DELETE CASCADE,
  telegram_user_id BIGINT NOT NULL UNIQUE,
  telegram_chat_id BIGINT NOT NULL UNIQUE,
  telegram_username TEXT NOT NULL DEFAULT '',
  linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE telegram_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_account_id UUID NOT NULL UNIQUE REFERENCES customer_accounts(id) ON DELETE CASCADE,
  mode TEXT NOT NULL DEFAULT 'assistant' CHECK (mode IN ('assistant', 'human')),
  state TEXT NOT NULL DEFAULT 'idle',
  state_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_activity_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE telegram_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES telegram_conversations(id) ON DELETE CASCADE,
  source_update_id BIGINT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'assistant', 'support')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (conversation_id, source_update_id, role)
);

CREATE INDEX idx_telegram_messages_conversation_created
  ON telegram_messages (conversation_id, created_at DESC);
CREATE INDEX idx_telegram_messages_retention
  ON telegram_messages (created_at);

CREATE TABLE telegram_updates (
  update_id BIGINT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed')),
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE INDEX idx_telegram_updates_retention
  ON telegram_updates (created_at);

CREATE TABLE telegram_support_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_update_id BIGINT NOT NULL UNIQUE,
  conversation_id UUID NOT NULL REFERENCES telegram_conversations(id) ON DELETE CASCADE,
  customer_account_id UUID NOT NULL REFERENCES customer_accounts(id) ON DELETE CASCADE,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('human_support', 'cancel_order')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'closed')),
  message TEXT NOT NULL,
  notification_claimed_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_telegram_support_requests_open
  ON telegram_support_requests (created_at DESC)
  WHERE status = 'open';

ALTER TABLE telegram_link_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_customer_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE telegram_support_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON telegram_link_codes, telegram_customer_links, telegram_conversations,
  telegram_messages, telegram_updates, telegram_support_requests FROM anon, authenticated;

CREATE POLICY telegram_backend_link_codes ON telegram_link_codes
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY telegram_backend_customer_links ON telegram_customer_links
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY telegram_backend_conversations ON telegram_conversations
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY telegram_backend_messages ON telegram_messages
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY telegram_backend_updates ON telegram_updates
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY telegram_backend_support_requests ON telegram_support_requests
  FOR ALL TO app_service USING (TRUE) WITH CHECK (TRUE);

GRANT SELECT, INSERT, UPDATE, DELETE ON telegram_link_codes, telegram_customer_links,
  telegram_conversations, telegram_messages, telegram_updates, telegram_support_requests TO app_service;
