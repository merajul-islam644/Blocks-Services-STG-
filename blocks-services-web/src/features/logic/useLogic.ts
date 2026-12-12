import { useQuery } from "@tanstack/react-query";
import { listFunctionsLive, listProxiesLive, listSchedulesLive, listWorkflowsLive } from "./logicApi";

// One cached live query per Logic resource (staleTime from the app default).
// A 403 here means the signed-in user lacks Logic-management roles in THIS
// tenant — pages render their managed-note instead of pretending.
export function useWorkflowsLive() {
  return useQuery({ queryKey: ["logic", "workflows"], queryFn: listWorkflowsLive });
}

export function useFunctionsLive() {
  return useQuery({ queryKey: ["logic", "functions"], queryFn: listFunctionsLive });
}

export function useProxiesLive() {
  return useQuery({ queryKey: ["logic", "proxies"], queryFn: listProxiesLive });
}

export function useSchedulesLive() {
  return useQuery({ queryKey: ["logic", "schedules"], queryFn: listSchedulesLive });
}
