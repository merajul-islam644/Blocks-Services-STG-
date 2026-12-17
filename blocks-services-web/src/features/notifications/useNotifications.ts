import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { listInbox, markAllNotificationsRead, markNotificationRead, sendDemoNotification } from "./notificationsApi";

// Inbox for the signed-in user. Light polling keeps the topbar badge fresh
// without wiring the SignalR hub (real-time push can replace this later).
export function useInboxQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["notifier", "inbox"],
    queryFn: () => listInbox(false),
    enabled,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true
  });
}

export function useNotificationsMutations() {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["notifier"] });

  return {
    markOneRead: useMutation({
      mutationFn: (id: string) => markNotificationRead(id),
      onSuccess: invalidate,
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Mark-read failed.")
    }),
    markAllRead: useMutation({
      mutationFn: () => markAllNotificationsRead(),
      onSuccess: () => { invalidate(); toast.success("All notifications marked read."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Mark-all-read failed.")
    }),
    sendDemo: useMutation({
      mutationFn: ({ userId, text }: { userId: string; text: string }) => sendDemoNotification(userId, text),
      onSuccess: () => { invalidate(); toast.success("Notification sent."); },
      onError: (err: unknown) => toast.error(err instanceof Error ? err.message : "Send failed.")
    })
  };
}
