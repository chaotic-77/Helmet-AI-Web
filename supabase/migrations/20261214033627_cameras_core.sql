BEGIN;

ALTER TABLE public.zones
ADD CONSTRAINT zones_unique_id_org
UNIQUE (id, organization_id);

CREATE TABLE public.cameras (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    organization_id UUID NOT NULL
        REFERENCES public.organizations(id) ON DELETE CASCADE,

    zone_id UUID NOT NULL,

    name TEXT NOT NULL,

    connection_type TEXT NOT NULL
        CHECK (connection_type IN ('network', 'usb', 'mobile')),

    connection_address TEXT,

    enabled BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT cameras_zone_same_organization
        FOREIGN KEY (zone_id, organization_id)
        REFERENCES public.zones(id, organization_id)
        ON DELETE RESTRICT,

    CONSTRAINT cameras_name_valid
        CHECK (length(trim(name)) BETWEEN 1 AND 60),

    CONSTRAINT cameras_network_address_required
        CHECK (
            connection_type <> 'network'
            OR NULLIF(trim(connection_address), '') IS NOT NULL
        ),

    CONSTRAINT cameras_unique_id_org
        UNIQUE (id, organization_id)
);

CREATE UNIQUE INDEX idx_cameras_unique_name
ON public.cameras (
    organization_id,
    zone_id,
    lower(trim(name))
);

CREATE INDEX idx_cameras_organization
ON public.cameras(organization_id);

CREATE INDEX idx_cameras_zone
ON public.cameras(zone_id, organization_id);

CREATE TRIGGER cameras_updated_at
BEFORE UPDATE ON public.cameras
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cameras ENABLE ROW LEVEL SECURITY;

CREATE POLICY cameras_select_policy
ON public.cameras
FOR SELECT
TO authenticated
USING (
    private.is_org_member(organization_id)
);

CREATE POLICY cameras_insert_policy
ON public.cameras
FOR INSERT
TO authenticated
WITH CHECK (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

CREATE POLICY cameras_update_policy
ON public.cameras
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

CREATE POLICY cameras_delete_policy
ON public.cameras
FOR DELETE
TO authenticated
USING (
    private.has_org_role(
        organization_id,
        ARRAY['owner', 'admin']::TEXT[]
    )
);

REVOKE ALL ON TABLE public.cameras
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, DELETE
ON public.cameras
TO authenticated;

GRANT UPDATE (
    zone_id,
    name,
    connection_type,
    connection_address,
    enabled
)
ON public.cameras
TO authenticated;

COMMIT;
