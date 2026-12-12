import { useCurrentUser } from "../profile/useCurrentUser";

// Feature-gating helper (blocks-iam-access-control, facet 1): read-only checks
// against the signed-in user's own roles and permissions from iam.me.
export function useAdminAccess() {
  const me = useCurrentUser();
  const profile = me.data?.data;
  const roles = (profile?.roles ?? []).map((entry) => String(entry).toLowerCase());
  const permissions = (profile?.permissions ?? []).map((entry) => String(entry).toLowerCase());

  const isAdmin = roles.includes("administrator");

  // Matches if any of the user's permissions/roles contain any of the given
  // name fragments — tolerant of display-name vs. code differences.
  function can(...names: string[]): boolean {
    if (isAdmin) return true;
    const haystack = [...permissions, ...roles];
    return haystack.some((entry) => names.some((name) => entry.includes(name.toLowerCase())));
  }

  return { isAdmin, can, loading: me.isLoading };
}
