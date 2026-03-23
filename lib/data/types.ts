export type UserRole = "member" | "manager" | "admin";

export type RfpStatus = "draft" | "in_progress" | "submitted" | "completed" | "archived";

export type TaskStatus = "todo" | "in_progress" | "completed" | "cancelled";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
  slack_user_id: string | null;
  timezone: string;
  notification_prefs: Record<string, unknown>;
};

export type Customer = {
  id: string;
  name: string;
  slack_channel_id: string | null;
  slack_channel_name: string | null;
  rfp_email_recipients: string[];
  rfp_email_exclude_org_defaults: boolean;
};

export type Rfp = {
  id: string;
  customer_id: string;
  title: string;
  deadline: string;
  status: RfpStatus;
  arphie_url: string | null;
  arphie_external_id: string | null;
  notes: string | null;
};

export type TaskRow = {
  id: string;
  rfp_id: string;
  parent_task_id: string | null;
  title: string;
  deadline: string;
  status: TaskStatus;
  notes: string | null;
};

export type TaskAssigneeRow = {
  task_id: string;
  user_id: string;
  assigned_by: string | null;
  assigned_at: string;
};

export type OrgSettings = {
  max_task_nesting_depth: number;
};

export type OrgRfpEmailSettings = {
  default_emails: string[];
  trigger_statuses: RfpStatus[];
};
