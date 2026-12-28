export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type TaskStatus =
  | "planned"
  | "in_progress"
  | "completed"
  | "partially_completed"
  | "missed"
  | "skipped"
  | "cancelled";

export interface UserPreferences {
  workday_start: string;
  workday_end: string;
  break_buffer_minutes: number;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  notifications_enabled: boolean;
  email_reminders_enabled: boolean;
  default_reminder_channel: "push" | "local" | "email" | "both";
  default_reminder_offset_minutes: number;
  checkin_grace_minutes: number;
  no_response_policy: "mark_no_response" | "mark_missed";
  generic_lockscreen_notifications: boolean;
  expo_push_token?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  timezone: string;
  created_at: string;
  preferences: UserPreferences;
}

export interface AuthTokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: {
    id: string;
    email: string;
    display_name: string;
    timezone: string;
    created_at: string;
  };
}

export interface RecurrenceRule {
  id?: string;
  frequency: "daily" | "weekly" | "custom";
  interval: number;
  days_of_week?: number[] | null;
  start_date?: string;
  end_date?: string | null;
  max_occurrences?: number | null;
}

export interface TaskOccurrence {
  id: string;
  task_id: string;
  occurrence_key: string;
  scheduled_start: string;
  scheduled_end: string;
  occurrence_status: TaskStatus;
  is_fixed: boolean;
  task_title?: string | null;
  task_priority?: TaskPriority | null;
  task_category?: string | null;
}

export interface TaskItem {
  id: string;
  user_id: string;
  title: string;
  description?: string | null;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  estimated_minutes: number;
  scheduled_start?: string | null;
  scheduled_end?: string | null;
  due_at?: string | null;
  is_fixed: boolean;
  notes?: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  recurrence_rule?: RecurrenceRule | null;
  occurrences: TaskOccurrence[];
}

export interface ScheduleTimelineItem {
  schedule_item_id: string;
  occurrence_id: string;
  task_id: string;
  task_title: string;
  category: string;
  priority: TaskPriority;
  occurrence_status: TaskStatus;
  start_time: string;
  end_time: string;
  is_locked: boolean;
  source: string;
}

export interface AvailabilityBlock {
  id: string;
  user_id: string;
  title: string;
  block_type: "available" | "unavailable" | "fixed_commitment";
  start_time: string;
  end_time: string;
  source: string;
}

export interface TimeSlot {
  start_time: string;
  end_time: string;
  duration_minutes: number;
  label?: string | null;
}

export interface ScheduleConflict {
  conflict_type: string;
  message: string;
  involved_ids: string[];
}

export interface DaySchedule {
  date: string;
  timezone: string;
  workday_start: string;
  workday_end: string;
  items: ScheduleTimelineItem[];
  availability_blocks: AvailabilityBlock[];
  free_slots: TimeSlot[];
  conflicts: ScheduleConflict[];
}

export interface ScheduleProposal {
  id: string;
  user_id: string;
  proposal_type: "daily_plan" | "reschedule";
  target_date?: string | null;
  rationale: string;
  proposed_changes: Array<{
    action: string;
    task_id: string;
    task_title: string;
    occurrence_id?: string | null;
    previous_start?: string | null;
    previous_end?: string | null;
    proposed_start: string;
    proposed_end: string;
    priority?: string;
    reason?: string;
  }>;
  conflicts: ScheduleConflict[];
  status: "pending" | "approved" | "rejected" | "expired";
  created_at: string;
  approved_at?: string | null;
  rejected_at?: string | null;
}

export interface CheckInRecord {
  id: string;
  user_id: string;
  occurrence_id: string;
  task_id?: string | null;
  task_title?: string | null;
  outcome: "completed" | "partially_completed" | "missed" | "skipped" | "no_response";
  reason_code?: string | null;
  note?: string | null;
  completion_percent: number;
  verification_level: string;
  reported_at: string;
  reschedule_proposal?: ScheduleProposal | null;
}

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls_json?: Array<{
    tool_name: string;
    arguments: Record<string, unknown>;
    result_summary: Record<string, unknown>;
  }> | null;
  proposal_id?: string | null;
  created_at: string;
}

export interface AssistantReply {
  conversation_id: string;
  reply: string;
  provider_used: string;
  tool_executions: Array<{
    tool_name: string;
    arguments: Record<string, unknown>;
    result_summary: Record<string, unknown>;
  }>;
  proposal?: ScheduleProposal | null;
  needs_clarification: boolean;
  clarifying_questions: string[];
  message: AssistantMessage;
}

export interface DailyInsight {
  date: string;
  timezone: string;
  total_scheduled: number;
  completed_count: number;
  partial_count: number;
  missed_count: number;
  skipped_count: number;
  no_response_count: number;
  completion_rate: number;
  recommendations: string[];
}

export interface WeeklyInsight {
  start_date: string;
  end_date: string;
  timezone: string;
  total_scheduled: number;
  total_completed: number;
  total_partial: number;
  total_missed: number;
  total_no_response: number;
  completion_rate: number;
  consistency_streak_days: number;
  daily_trends: Array<{
    date: string;
    scheduled: number;
    completed: number;
    missed: number;
    completion_rate: number;
  }>;
  top_missed_reasons: Array<{ reason_code: string; count: number }>;
  recommendations: string[];
}

export interface CalendarConnection {
  id: string;
  provider: string;
  external_account_email?: string | null;
  scopes: string;
  status: string;
  last_synced_at?: string | null;
  last_error?: string | null;
  adapter_mode: string;
}
