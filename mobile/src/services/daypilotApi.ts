import { apiClient } from "./apiClient";
import type {
  AssistantReply,
  AuthTokenResponse,
  AvailabilityBlock,
  CalendarConnection,
  CheckInRecord,
  DailyInsight,
  DaySchedule,
  RecurrenceRule,
  ScheduleProposal,
  TaskItem,
  TaskPriority,
  TaskStatus,
  UserPreferences,
  UserProfile,
  WeeklyInsight,
} from "../types/api";

export const daypilotApi = {
  // Auth
  register(payload: {
    email: string;
    password: string;
    display_name: string;
    timezone: string;
  }) {
    return apiClient.request<AuthTokenResponse>("/auth/register", {
      method: "POST",
      body: payload,
      auth: false,
    });
  },

  login(payload: { email: string; password: string }) {
    return apiClient.request<AuthTokenResponse>("/auth/login", {
      method: "POST",
      body: payload,
      auth: false,
    });
  },

  logout(refreshToken: string | null) {
    return apiClient.request<{ status: string }>("/auth/logout", {
      method: "POST",
      body: { refresh_token: refreshToken },
    });
  },

  // User Profile & Preferences
  getMe() {
    return apiClient.request<UserProfile>("/users/me", { cacheKey: "user_profile" });
  },

  updateMe(payload: Partial<UserPreferences> & { display_name?: string; timezone?: string }) {
    return apiClient.request<UserProfile>("/users/me", {
      method: "PATCH",
      body: payload,
    });
  },

  exportMyData() {
    return apiClient.request<Record<string, unknown>>("/users/me/export");
  },

  deleteMyAccount() {
    return apiClient.request<{ status: string }>("/users/me", { method: "DELETE" });
  },

  // Tasks
  listTasks(params?: { status?: string; priority?: string; category?: string; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.priority) qs.set("priority", params.priority);
    if (params?.category) qs.set("category", params.category);
    if (params?.search) qs.set("search", params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return apiClient.request<TaskItem[]>(`/tasks${suffix}`, {
      cacheKey: `tasks:${suffix || "all"}`,
    });
  },

  getTodayTasks() {
    return apiClient.request<TaskItem[]>("/tasks/today", { cacheKey: "tasks_today" });
  },

  createTask(payload: {
    title: string;
    description?: string;
    category?: string;
    priority?: TaskPriority;
    estimated_minutes?: number;
    scheduled_start?: string;
    scheduled_end?: string;
    due_at?: string;
    is_fixed?: boolean;
    notes?: string;
    recurrence?: RecurrenceRule;
    create_default_reminder?: boolean;
    reminder_offset_minutes?: number;
    reminder_channel?: "push" | "local" | "email" | "both";
  }) {
    return apiClient.request<TaskItem>("/tasks", {
      method: "POST",
      body: payload,
      queueIfOffline: true,
    });
  },

  updateTask(
    taskId: string,
    payload: Partial<{
      title: string;
      description: string;
      category: string;
      priority: TaskPriority;
      status: TaskStatus;
      estimated_minutes: number;
      scheduled_start: string;
      scheduled_end: string;
      is_fixed: boolean;
      update_scope: "single" | "all_future";
      occurrence_id: string;
    }>
  ) {
    return apiClient.request<TaskItem>(`/tasks/${taskId}`, {
      method: "PATCH",
      body: payload,
      queueIfOffline: true,
    });
  },

  deleteTask(taskId: string) {
    return apiClient.request<{ status: string; cancelled_notification_jobs: number }>(
      `/tasks/${taskId}`,
      { method: "DELETE" }
    );
  },

  // Schedule
  getDaySchedule(dateStr?: string) {
    const suffix = dateStr ? `?date=${encodeURIComponent(dateStr)}` : "";
    return apiClient.request<DaySchedule>(`/schedule/day${suffix}`, {
      cacheKey: `schedule_day:${dateStr || "today"}`,
    });
  },

  planSchedule(payload: { target_date?: string; task_ids?: string[] }) {
    return apiClient.request<ScheduleProposal>("/schedule/plan", {
      method: "POST",
      body: payload,
    });
  },

  listProposals(statusFilter?: string) {
    const suffix = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    return apiClient.request<ScheduleProposal[]>(`/schedule/proposals${suffix}`);
  },

  approveProposal(proposalId: string) {
    return apiClient.request<ScheduleProposal>(`/schedule/proposals/${proposalId}/approve`, {
      method: "POST",
    });
  },

  rejectProposal(proposalId: string) {
    return apiClient.request<ScheduleProposal>(`/schedule/proposals/${proposalId}/reject`, {
      method: "POST",
    });
  },

  rescheduleOccurrence(occurrenceId: string, payload: { preferred_date?: string; create_proposal?: boolean; reason?: string }) {
    return apiClient.request<{
      occurrence_id: string;
      candidate_slots: Array<{ start_time: string; end_time: string; duration_minutes: number; label?: string }>;
      conflicts: Array<{ conflict_type: string; message: string }>;
      proposal?: ScheduleProposal | null;
    }>(`/occurrences/${occurrenceId}/reschedule-options`, {
      method: "POST",
      body: payload,
    });
  },

  createAvailabilityBlock(payload: {
    title: string;
    block_type: "available" | "unavailable" | "fixed_commitment";
    start_time: string;
    end_time: string;
  }) {
    return apiClient.request<AvailabilityBlock>("/schedule/availability", {
      method: "POST",
      body: payload,
    });
  },

  // Reminders
  createReminder(payload: {
    occurrence_id: string;
    reminder_type?: "pre_start" | "start" | "followup_checkin" | "custom";
    offset_minutes?: number;
    channel?: "push" | "local" | "email" | "both";
  }) {
    return apiClient.request("/reminders", { method: "POST", body: payload });
  },

  sendTestReminderEmail() {
    return apiClient.request<{
      success: boolean;
      mode: string;
      recipient_email: string;
      provider_message_id?: string | null;
      message: string;
    }>("/reminders/test-email", { method: "POST" });
  },

  snoozeReminder(reminderId: string, snoozeMinutes = 10) {
    return apiClient.request(`/reminders/${reminderId}/snooze`, {
      method: "POST",
      body: { snooze_minutes: snoozeMinutes },
    });
  },

  // Check-ins
  submitCheckIn(
    occurrenceId: string,
    payload: {
      outcome: "completed" | "partially_completed" | "missed" | "skipped";
      reason_code?: string;
      note?: string;
      completion_percent?: number;
      request_reschedule?: boolean;
    }
  ) {
    return apiClient.request<CheckInRecord>(`/occurrences/${occurrenceId}/check-ins`, {
      method: "POST",
      body: payload,
      queueIfOffline: true,
    });
  },

  listCheckIns() {
    return apiClient.request<CheckInRecord[]>("/check-ins", { cacheKey: "check_ins" });
  },

  // AI Assistant
  sendAssistantMessage(payload: { message: string; conversation_id?: string }) {
    return apiClient.request<AssistantReply>("/assistant/messages", {
      method: "POST",
      body: payload,
    });
  },

  listConversations() {
    return apiClient.request<
      Array<{ id: string; title: string; updated_at: string; message_count: number }>
    >("/assistant/conversations");
  },

  getConversation(conversationId: string) {
    return apiClient.request<{
      id: string;
      title: string;
      messages: AssistantReply["message"][];
    }>(`/assistant/conversations/${conversationId}`);
  },

  // Insights
  getDailyInsights(dateStr?: string) {
    const suffix = dateStr ? `?date=${encodeURIComponent(dateStr)}` : "";
    return apiClient.request<DailyInsight>(`/insights/daily${suffix}`, {
      cacheKey: `insights_daily:${dateStr || "today"}`,
    });
  },

  getWeeklyInsights() {
    return apiClient.request<WeeklyInsight>("/insights/weekly", {
      cacheKey: "insights_weekly",
    });
  },

  // Calendar Integration
  listCalendarConnections() {
    return apiClient.request<CalendarConnection[]>("/integrations/calendar");
  },

  connectCalendar(payload: {
    provider: string;
    external_account_email: string;
    access_token: string;
  }) {
    return apiClient.request<CalendarConnection>("/integrations/calendar/connect", {
      method: "POST",
      body: payload,
    });
  },

  syncCalendar(provider: string) {
    return apiClient.request<{ status: string; imported_busy_blocks: number; message: string }>(
      `/integrations/calendar/${provider}/sync`,
      { method: "POST", body: {} }
    );
  },

  disconnectCalendar(provider: string) {
    return apiClient.request<{ status: string }>(`/integrations/calendar/${provider}`, {
      method: "DELETE",
    });
  },
};
