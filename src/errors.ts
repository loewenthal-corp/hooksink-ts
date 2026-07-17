/** An error that maps to an HTTP status and Slack-compatible plain-text body. */
export class ResponseError extends Error {
  public constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
    this.name = "ResponseError";
  }
}

/** Constructors for errors understood by Slack incoming-webhook clients. */
export const Errors = {
  invalidPayload: (): ResponseError => new ResponseError(400, "invalid_payload"),
  noText: (): ResponseError => new ResponseError(400, "no_text"),
  tooManyAttachments: (): ResponseError => new ResponseError(400, "too_many_attachments"),
  payloadTooLarge: (): ResponseError => new ResponseError(413, "payload_too_large"),
  methodNotAllowed: (): ResponseError => new ResponseError(405, "method_not_allowed"),
  internal: (): ResponseError => new ResponseError(500, "rollup_error"),
  channelIsArchived: (): ResponseError => new ResponseError(410, "channel_is_archived"),
  noTeam: (): ResponseError => new ResponseError(404, "no_team"),
  noService: (): ResponseError => new ResponseError(404, "no_service"),
  noServiceId: (): ResponseError => new ResponseError(404, "no_service_id"),
  teamDisabled: (): ResponseError => new ResponseError(403, "team_disabled"),
  actionProhibited: (): ResponseError => new ResponseError(403, "action_prohibited"),
  postingToGeneralChannelDenied: (): ResponseError =>
    new ResponseError(403, "posting_to_general_channel_denied"),
  invalidToken: (): ResponseError => new ResponseError(403, "invalid_token"),
  noActiveHooks: (): ResponseError => new ResponseError(404, "no_active_hooks"),
} as const;
