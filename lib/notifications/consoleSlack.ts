import type { SlackNotifier } from "./types";

/** MVP: log only. Swap for real Slack Web API implementation. */
export const consoleSlackNotifier: SlackNotifier = {
  async notifyTaskAssigned(input) {
    console.info("[slack:task-assigned]", input);
  },
};
