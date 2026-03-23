import type { EmailNotifier } from "./types";

/** MVP: log only. Swap for Resend / SES. */
export const consoleEmailNotifier: EmailNotifier = {
  async sendRfpStatusEmail(input) {
    console.info("[email:rfp-status]", input);
  },
};
