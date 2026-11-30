-- White & Gold AI Solutions - Task 1 (Leads API)
-- Initial database schema for real estate leads and chronological agent notes.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Leads table
CREATE TABLE IF NOT EXISTS public.leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL CHECK (char_length(trim(name)) > 0 AND char_length(name) <= 150),
    phone TEXT NOT NULL CHECK (phone ~ '^\+1[2-9][0-9]{9}$'),
    email TEXT NULL CHECK (
        email IS NULL
        OR email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    ),
    source TEXT NOT NULL CHECK (
        source IN ('website', 'instagram', 'facebook', 'phone', 'referral')
    ),
    budget NUMERIC(14, 2) NULL CHECK (budget IS NULL OR budget > 0),
    looking_for TEXT NULL CHECK (looking_for IS NULL OR char_length(looking_for) <= 1000),
    status TEXT NOT NULL DEFAULT 'new' CHECK (
        status IN ('new', 'contacted', 'qualified', 'closed_won', 'closed_lost')
    ),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Chronological notes added by agents over time
CREATE TABLE IF NOT EXISTS public.lead_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lead_id UUID NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
    content TEXT NOT NULL CHECK (char_length(trim(content)) > 0 AND char_length(content) <= 2000),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Deduplication & query performance indexes (for filtering & pagination across thousands of leads)
CREATE UNIQUE INDEX IF NOT EXISTS leads_phone_unique_idx
    ON public.leads (phone);

CREATE INDEX IF NOT EXISTS leads_email_lower_idx
    ON public.leads (lower(email))
    WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS leads_created_at_id_idx
    ON public.leads (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS leads_status_source_created_at_idx
    ON public.leads (status, source, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS leads_source_created_at_idx
    ON public.leads (source, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS lead_notes_lead_id_created_at_idx
    ON public.lead_notes (lead_id, created_at ASC, id ASC);

-- 4. Automatically keep updated_at current on every lead modification
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_leads_set_updated_at ON public.leads;
CREATE TRIGGER trg_leads_set_updated_at
    BEFORE UPDATE ON public.leads
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- 5. Lock down direct public access via Supabase PostgREST.
-- Only server-side requests using the secret / service_role key bypass RLS.
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_notes ENABLE ROW LEVEL SECURITY;
