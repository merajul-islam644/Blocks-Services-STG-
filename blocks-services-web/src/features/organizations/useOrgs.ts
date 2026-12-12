import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { describeIamError } from "../iam/iamApi";
import { createOrganization, getOrgConfig, getOrganization, getSignupSettings, listAllOrganizations, listMyOrganizations, saveOrgConfig, saveSignupSettings, switchOrg, updateOrganization } from "./orgsApi";
import { useAuth } from "../../app/providers/AuthProvider";
import type { SignupSettings } from "./orgsApi";

export function useMyOrganizations(enabled: boolean) {
  return useQuery({
    queryKey: ["orgs", "my"],
    queryFn: () => listMyOrganizations(),
    enabled
  });
}

export function useAllOrganizations(search: string, page: number, pageSize: number) {
  return useQuery({
    queryKey: ["orgs", "all", search, page, pageSize],
    queryFn: () => listAllOrganizations(search, page, pageSize)
  });
}

export function useOrgConfig() {
  return useQuery({
    queryKey: ["orgs", "config"],
    queryFn: () => getOrgConfig()
  });
}

export function useOrganization(organizationId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["orgs", "detail", organizationId],
    queryFn: () => getOrganization(String(organizationId)),
    enabled: enabled && Boolean(organizationId)
  });
}

export function useSignupSettings() {
  return useQuery({
    queryKey: ["orgs", "signup-settings"],
    queryFn: () => getSignupSettings()
  });
}

// Mutations: switching replaces the session's org context server-side, so the
// whole cache invalidates and the session re-reads. Every other mutation is a
// tenant-boundary change the UI has already confirmed with the user.
export function useOrgActions() {
  const queryClient = useQueryClient();
  const { refresh } = useAuth();

  const invalidateEverything = async () => {
    await queryClient.invalidateQueries();
    await refresh();
  };

  return {
    create: useMutation({ mutationFn: (input: { name: string; description?: string }) => createOrganization(input), onSuccess: () => { void invalidateEverything(); toast.success("Organization created."); }, onError: (err: unknown) => toast.error(describeIamError(err)) }),
    update: useMutation({
      mutationFn: ({ organizationId, patch }: { organizationId: string; patch: Record<string, unknown> }) => updateOrganization(organizationId, patch),
      onSuccess: () => { void invalidateEverything(); toast.success("Organization updated."); },
      onError: (err: unknown) => toast.error(describeIamError(err))
    }),
    saveConfig: useMutation({
      mutationFn: (patch: { current: Record<string, unknown>; patch: Record<string, unknown> }) => saveOrgConfig(patch.current, patch.patch),
      onSuccess: () => { void invalidateEverything(); toast.success("Organization policy saved."); },
      onError: (err: unknown) => { void invalidateEverything(); toast.error(describeIamError(err)); }
    }),
    saveSignupSettings: useMutation({
      mutationFn: (settings: SignupSettings) => saveSignupSettings(settings),
      onSuccess: invalidateEverything
    }),
    switch: useMutation({ mutationFn: (organizationId: string) => switchOrg(organizationId), onSuccess: (_r, orgId) => { void invalidateEverything(); toast.success(`Switched to a new organization context.`); void orgId; }, onError: (err: unknown) => toast.error(describeIamError(err)) })
  };
}
