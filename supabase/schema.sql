-- Schema exclusivo do MVP de documentação automática.
-- Projeto: Business Data
-- Tudo neste arquivo pertence a documentacao_quartavia.
-- Não criar objetos em public.

CREATE SCHEMA IF NOT EXISTS documentacao_quartavia;

CREATE OR REPLACE FUNCTION documentacao_quartavia.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE documentacao_quartavia.automations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  platform text NOT NULL,
  external_id text NOT NULL,
  name text NOT NULL,
  description text,
  active boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  folder_id text,
  folder_name text,
  created_at_source timestamptz,
  updated_at_source timestamptz,
  normalized_definition jsonb NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  documentation_status text NOT NULL DEFAULT 'pending',
  documentation_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT automations_platform_check
    CHECK (platform IN ('make', 'n8n')),
  CONSTRAINT automations_documentation_status_check
    CHECK (documentation_status IN ('pending', 'processing', 'completed', 'error')),
  CONSTRAINT automations_platform_external_id_key
    UNIQUE (platform, external_id)
);

CREATE INDEX automations_platform_idx
  ON documentacao_quartavia.automations (platform);

CREATE INDEX automations_active_idx
  ON documentacao_quartavia.automations (active);

CREATE INDEX automations_documentation_status_idx
  ON documentacao_quartavia.automations (documentation_status);

CREATE INDEX automations_updated_at_source_idx
  ON documentacao_quartavia.automations (updated_at_source);

CREATE TRIGGER automations_set_updated_at
BEFORE UPDATE ON documentacao_quartavia.automations
FOR EACH ROW
EXECUTE FUNCTION documentacao_quartavia.set_updated_at();

CREATE TABLE documentacao_quartavia.automation_documentation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  automation_id uuid NOT NULL,
  summary text,
  purpose text,
  trigger_description text,
  flow_description text,
  inputs jsonb,
  outputs jsonb,
  integrations jsonb,
  observations jsonb,
  ai_model text,
  generated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT automation_documentation_automation_id_fkey
    FOREIGN KEY (automation_id)
    REFERENCES documentacao_quartavia.automations (id)
    ON DELETE CASCADE,
  CONSTRAINT automation_documentation_automation_id_key
    UNIQUE (automation_id)
);

CREATE TRIGGER automation_documentation_set_updated_at
BEFORE UPDATE ON documentacao_quartavia.automation_documentation
FOR EACH ROW
EXECUTE FUNCTION documentacao_quartavia.set_updated_at();

-- Acesso via SDK (service_role). Sem GRANT para anon/authenticated.
GRANT USAGE ON SCHEMA documentacao_quartavia TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE documentacao_quartavia.automations TO service_role;
GRANT SELECT ON TABLE documentacao_quartavia.automation_documentation TO service_role;
