CREATE TABLE public.contract_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name text NOT NULL CHECK (length(trim(company_name)) BETWEEN 1 AND 200),
    contact_name text NOT NULL CHECK (length(trim(contact_name)) BETWEEN 1 AND 200),
    email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
    plan text NOT NULL CHECK (length(plan) BETWEEN 1 AND 80),
    locations text NOT NULL CHECK (length(locations) BETWEEN 1 AND 80),
    camera_count text NOT NULL CHECK (length(camera_count) BETWEEN 1 AND 80),
    terms_accepted boolean NOT NULL CHECK (terms_accepted),
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','rejected')),
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.contract_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.contract_requests FROM PUBLIC, anon, authenticated;

GRANT INSERT (
    company_name, contact_name, email, plan,
    locations, camera_count, terms_accepted
) ON public.contract_requests TO anon, authenticated;

GRANT SELECT ON public.contract_requests TO authenticated;
GRANT UPDATE (status) ON public.contract_requests TO authenticated;

CREATE POLICY contract_submit
ON public.contract_requests
FOR INSERT TO anon, authenticated
WITH CHECK (terms_accepted AND status = 'pending');

CREATE POLICY contract_admin_read
ON public.contract_requests
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'admin'
    )
);

CREATE POLICY contract_admin_update
ON public.contract_requests
FOR UPDATE TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'admin'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'admin'
    )
);

CREATE TABLE public.company_access_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL DEFAULT auth.uid()
        REFERENCES auth.users(id) ON DELETE CASCADE,
    organization_id uuid NOT NULL
        REFERENCES public.organizations(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_access_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.company_access_logs FROM PUBLIC, anon, authenticated;

GRANT INSERT (organization_id)
ON public.company_access_logs TO authenticated;

GRANT SELECT
ON public.company_access_logs TO authenticated;

CREATE POLICY company_access_insert
ON public.company_access_logs
FOR INSERT TO authenticated
WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'company'
        AND r.organization_id = company_access_logs.organization_id
    )
);

CREATE POLICY company_access_admin_read
ON public.company_access_logs
FOR SELECT TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.user_roles r
        WHERE r.user_id = (SELECT auth.uid())
        AND r.role = 'admin'
    )
);
