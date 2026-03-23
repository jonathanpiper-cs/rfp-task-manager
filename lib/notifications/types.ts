export type SlackNotifier = {
  notifyTaskAssigned(input: {
    assigneeSlackUserId?: string | null;
    channelId?: string | null;
    taskTitle: string;
    rfpTitle: string;
    customerName: string;
    assignerName?: string | null;
  }): Promise<void>;
};

export type EmailNotifier = {
  sendRfpStatusEmail(input: {
    to: string[];
    rfpTitle: string;
    customerName: string;
    newStatus: string;
  }): Promise<void>;
};
