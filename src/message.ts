import type { AnyBlock, MessageAttachment } from "@slack/types";

/** A Slack-compatible incoming-webhook payload. Unknown top-level keys are retained. */
export interface Message {
  text?: string;
  blocks?: AnyBlock[];
  attachments?: MessageAttachment[];
  username?: string;
  icon_emoji?: string;
  icon_url?: string;
  channel?: string;
  mrkdwn?: boolean;
  response_type?: "ephemeral" | "in_channel";
  [key: string]: unknown;
}
