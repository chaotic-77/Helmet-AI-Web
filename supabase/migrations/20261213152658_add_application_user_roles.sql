CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'company')),
  organization_id UUID NULL REFERENCES public.organizations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT company_role_requires_organization CHECK (role <> 'company' OR organization_id IS NOT NULL),
  CONSTRAINT admin_role_has_no_organization CHECK (role <> 'admin' OR organization_id IS NULL)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_roles FROM anon, authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;
CREATE POLICY user_roles_select_own ON public.user_roles
FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()));;
