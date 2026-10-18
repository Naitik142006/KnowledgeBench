import axios from "axios";

export interface ScheduleItem {
  id: string;
  name: string;
  query: string;
  sources: string[];
  frequency: string;
  cron_expression: string;
  is_active: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobRunItem {
  id: string;
  schedule_id: string | null;
  schedule_name: string | null;
  job_type: string;
  status: "pending" | "running" | "completed" | "failed";
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  sources_checked: number;
  sources_updated: number;
  sources_skipped: number;
  concepts_extracted: number;
  error_message: string | null;
  run_metadata: Record<string, any>;
  created_at: string;
}

export interface ChangeAlertItem {
  id: string;
  job_run_id: string;
  schedule_id: string | null;
  schedule_name: string | null;
  alert_type: "regression" | "concept_drift" | "source_update";
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  description: string;
  previous_score: number | null;
  new_score: number | null;
  score_delta: number | null;
  is_acknowledged: boolean;
  created_at: string;
}

export interface AutomationSummary {
  total_schedules: number;
  active_schedules: number;
  total_job_runs: number;
  successful_runs: number;
  unacknowledged_alerts: number;
  sources_refreshed_today: number;
}

export interface CreateSchedulePayload {
  name: string;
  query: string;
  sources: string[];
  frequency: string;
  cron_expression?: string;
  is_active?: boolean;
}

export const fetchAutomationSummary = async (): Promise<AutomationSummary> => {
  const res = await axios.get<AutomationSummary>("/api/automation/summary");
  return res.data;
};

export const fetchSchedules = async (): Promise<ScheduleItem[]> => {
  const res = await axios.get<ScheduleItem[]>("/api/automation/schedules");
  return res.data;
};

export const createSchedule = async (payload: CreateSchedulePayload): Promise<ScheduleItem> => {
  const res = await axios.post<ScheduleItem>("/api/automation/schedules", payload);
  return res.data;
};

export const updateSchedule = async (
  id: string,
  payload: Partial<CreateSchedulePayload> & { is_active?: boolean }
): Promise<ScheduleItem> => {
  const res = await axios.put<ScheduleItem>(`/api/automation/schedules/${id}`, payload);
  return res.data;
};

export const deleteSchedule = async (id: string): Promise<void> => {
  await axios.delete(`/api/automation/schedules/${id}`);
};

export const triggerScheduleRunNow = async (id: string): Promise<JobRunItem> => {
  const res = await axios.post<JobRunItem>(`/api/automation/schedules/${id}/run-now`);
  return res.data;
};

export const fetchJobRuns = async (limit: number = 20): Promise<JobRunItem[]> => {
  const res = await axios.get<JobRunItem[]>(`/api/automation/job-runs?limit=${limit}`);
  return res.data;
};

export const fetchAlerts = async (limit: number = 30): Promise<ChangeAlertItem[]> => {
  const res = await axios.get<ChangeAlertItem[]>(`/api/automation/alerts?limit=${limit}`);
  return res.data;
};

export const acknowledgeAlert = async (id: string): Promise<void> => {
  await axios.post(`/api/automation/alerts/${id}/ack`);
};
