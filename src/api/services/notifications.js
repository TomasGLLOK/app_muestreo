import { get, post } from "@/api/services/http-client";

export function listNotifications(unreadOnly = false) {
  return get("/api/notifications", { unread_only: unreadOnly ? "true" : "false" });
}

export function markNotificationRead(notificationId) {
  return post(`/api/notifications/${notificationId}/read`, {});
}
