
-- ============================================================
-- HELMET AI
-- Migration: Initial organization core
-- Version: 20261202000100
--
-- Scope:
--   Profiles
--   Organizations
--   Organization memberships
--   Buildings
--   Floors
--   Zones
--
-- IMPORTANT:
--   This migration does not create organizations or users.
--   Organization provisioning will be controlled by the backend.
-- ============================================================


-- ============================================================
-- 1. PROFILES
-- ============================================================

CREATE TABLE public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================
-- 2. ORGANIZATIONS
-- ============================================================

CREATE TABLE public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT organizations_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT organizations_slug_format
        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);


-- ============================================================
-- 3. ORGANIZATION MEMBERS
-- ============================================================

CREATE TABLE public.organization_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    organization_id UUID NOT NULL
        REFERENCES public.organizations(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES auth.users(id) ON DELETE CASCADE,

    role TEXT NOT NULL
        CHECK (role IN ('owner', 'admin', 'operator', 'viewer')),

    status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('invited', 'active', 'suspended', 'revoked')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT organization_members_unique_user
        UNIQUE (organization_id, user_id),

    CONSTRAINT organization_members_unique_id_org
        UNIQUE (id, organization_id)
);

CREATE INDEX idx_organization_members_user
    ON public.organization_members(user_id);

CREATE INDEX idx_organization_members_org_status
    ON public.organization_members(organization_id, status);


-- ============================================================
-- 4. BUILDINGS
-- ============================================================

CREATE TABLE public.buildings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    organization_id UUID NOT NULL
        REFERENCES public.organizations(id) ON DELETE CASCADE,

    name TEXT NOT NULL,
    description TEXT,
    address TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT buildings_name_not_empty
        CHECK (length(trim(name)) > 0),

    CONSTRAINT buildings_unique_name
        UNIQUE (organization_id, name),

    CONSTRAINT buildings_unique_id_org
        UNIQUE (id, organization_id)
);

CREATE INDEX idx_buildings_organization
    ON public.buildings(organization_id);


-- ============================================================
-- 5. FLOORS
-- ============================================================

CREATE TABLE public.floors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    organization_id UUID NOT NULL,
    building_id UUID NOT NULL,

    name TEXT NOT NULL,
    level_number INTEGER NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT floors_building_same_organization
        FOREIGN KEY (building_id, organization_id)
        REFERENCES public.buildings(id, organization_id)
        ON DELETE CASCADE,

    CONSTRAINT floors_unique_level
        UNIQUE (building_id, level_number),

    CONSTRAINT floors_unique_name
        UNIQUE (building_id, name),

    CONSTRAINT floors_unique_id_building_org
        UNIQUE (id, building_id, organization_id),

    CONSTRAINT floors_name_not_empty
        CHECK (length(trim(name)) > 0)
);

CREATE INDEX idx_floors_building
    ON public.floors(building_id, organization_id);



-- ============================================================
-- 6. ZONES
-- ============================================================

CREATE TABLE public.zones (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    organization_id UUID NOT NULL,
    building_id UUID NOT NULL,
    floor_id UUID,

    name TEXT NOT NULL,
    description TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT zones_building_same_organization
        FOREIGN KEY (building_id, organization_id)
        REFERENCES public.buildings(id, organization_id)
        ON DELETE CASCADE,

    CONSTRAINT zones_floor_same_building
        FOREIGN KEY (floor_id, building_id, organization_id)
        REFERENCES public.floors(id, building_id, organization_id)
        ON DELETE CASCADE,

    CONSTRAINT zones_name_not_empty
        CHECK (length(trim(name)) > 0)
);

CREATE UNIQUE INDEX idx_zones_unique_building_level_name
    ON public.zones(building_id, name)
    WHERE floor_id IS NULL;

CREATE UNIQUE INDEX idx_zones_unique_floor_name
    ON public.zones(floor_id, name)
    WHERE floor_id IS NOT NULL;

CREATE INDEX idx_zones_building
    ON public.zones(building_id, organization_id);

CREATE INDEX idx_zones_floor
    ON public.zones(floor_id)
    WHERE floor_id IS NOT NULL;



-- ============================================================
-- 7. UPDATED_AT TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER organizations_updated_at
BEFORE UPDATE ON public.organizations
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER organization_members_updated_at
BEFORE UPDATE ON public.organization_members
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER buildings_updated_at
BEFORE UPDATE ON public.buildings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER floors_updated_at
BEFORE UPDATE ON public.floors
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER zones_updated_at
BEFORE UPDATE ON public.zones
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- 8. AUTOMATIC PROFILE CREATION
-- ============================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, full_name)
    VALUES (
        NEW.id,
        COALESCE(
            NEW.raw_user_meta_data ->> 'full_name',
            NEW.raw_user_meta_data ->> 'name'
        )
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ============================================================
-- 9. SECURITY HELPER FUNCTIONS
-- ============================================================

-- ============================================================
-- 9. SECURITY HELPER FUNCTIONS
-- ============================================================

CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private
FROM PUBLIC, anon, authenticated;

GRANT USAGE ON SCHEMA private
TO authenticated;


CREATE OR REPLACE FUNCTION private.is_org_member(target_org UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.organization_members AS m
        WHERE m.organization_id = target_org
          AND m.user_id = (SELECT auth.uid())
          AND m.status = 'active'
    );
$$;


CREATE OR REPLACE FUNCTION private.has_org_role(
    target_org UUID,
    allowed_roles TEXT[]
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.organization_members AS m
        WHERE m.organization_id = target_org
          AND m.user_id = (SELECT auth.uid())
          AND m.status = 'active'
          AND m.role = ANY(allowed_roles)
    );
$$;


CREATE OR REPLACE FUNCTION private.shares_organization(target_user UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.organization_members AS mine
        JOIN public.organization_members AS theirs
          ON theirs.organization_id = mine.organization_id
        WHERE mine.user_id = (SELECT auth.uid())
          AND theirs.user_id = target_user
          AND mine.status = 'active'
          AND theirs.status = 'active'
    );
$$;

-- ============================================================
-- 10. ENABLE ROW LEVEL SECURITY
-- ============================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;


-- ============================================================
-- 11. PROFILE POLICIES
-- ============================================================

CREATE POLICY profiles_select_policy
ON public.profiles
FOR SELECT
TO authenticated
USING (
    id = (SELECT auth.uid())
    OR private.shares_organization(id)
);

CREATE POLICY profiles_update_policy
ON public.profiles
FOR UPDATE
TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()));


-- ============================================================
-- 12. ORGANIZATION POLICIES
-- ============================================================

CREATE POLICY organizations_select_policy
ON public.organizations
FOR SELECT
TO authenticated
USING (private.is_org_member(id));


-- ============================================================
-- 13. MEMBERSHIP POLICIES
-- ============================================================

CREATE POLICY organization_members_select_policy
ON public.organization_members
FOR SELECT
TO authenticated
USING (
    user_id = (SELECT auth.uid())
    OR private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);


-- ============================================================
-- 14. BUILDING POLICIES
-- ============================================================

CREATE POLICY buildings_select_policy
ON public.buildings
FOR SELECT
TO authenticated
USING (private.is_org_member(organization_id));

CREATE POLICY buildings_insert_policy
ON public.buildings
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY buildings_update_policy
ON public.buildings
FOR UPDATE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
)
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY buildings_delete_policy
ON public.buildings
FOR DELETE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);


-- ============================================================
-- 15. FLOOR POLICIES
-- ============================================================

CREATE POLICY floors_select_policy
ON public.floors
FOR SELECT
TO authenticated
USING (private.is_org_member(organization_id));

CREATE POLICY floors_insert_policy
ON public.floors
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY floors_update_policy
ON public.floors
FOR UPDATE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
)
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY floors_delete_policy
ON public.floors
FOR DELETE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);


-- ============================================================
-- 16. ZONE POLICIES
-- ============================================================

CREATE POLICY zones_select_policy
ON public.zones
FOR SELECT
TO authenticated
USING (private.is_org_member(organization_id));

CREATE POLICY zones_insert_policy
ON public.zones
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY zones_update_policy
ON public.zones
FOR UPDATE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
)
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY zones_delete_policy
ON public.zones
FOR DELETE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);


-- ============================================================
-- 17. EXPLICIT TABLE PRIVILEGES
-- ============================================================

REVOKE ALL ON TABLE
    public.profiles,
    public.organizations,
    public.organization_members,
    public.buildings,
    public.floors,
    public.zones
FROM anon, authenticated;

GRANT SELECT ON TABLE
    public.profiles,
    public.organizations,
    public.organization_members,
    public.buildings,
    public.floors,
    public.zones
TO authenticated;

GRANT UPDATE (full_name, avatar_url)
ON public.profiles
TO authenticated;

GRANT INSERT, UPDATE, DELETE
ON TABLE
    public.buildings,
    public.floors,
    public.zones
TO authenticated;


-- ============================================================
-- 18. FUNCTION PRIVILEGES
-- ============================================================

REVOKE ALL ON FUNCTION private.is_org_member(UUID)
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION private.has_org_role(UUID, TEXT[])
FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION private.shares_organization(UUID)
FROM PUBLIC, anon;


GRANT EXECUTE ON FUNCTION private.is_org_member(UUID)
TO authenticated;

GRANT EXECUTE ON FUNCTION private.has_org_role(UUID, TEXT[])
TO authenticated;

GRANT EXECUTE ON FUNCTION private.shares_organization(UUID)
TO authenticated;


-- The profile and updated_at trigger functions are not intended
-- to be called directly by application users.

REVOKE ALL ON FUNCTION public.handle_new_user()
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.set_updated_at()
FROM PUBLIC, anon, authenticated;



-- ============================================================
-- END OF MIGRATION
-- ============================================================
