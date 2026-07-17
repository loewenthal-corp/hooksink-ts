/** Return a normalized media type while tolerating malformed parameters. */
export function mediaType(contentType: string): string {
  return (contentType.split(";", 1)[0] ?? "").trim().toLowerCase();
}

/** Extract the JSON payload from an accepted Slack-compatible wire shape. */
export function decodeBody(contentType: string, body: string, formEncoded: boolean): string {
  if (mediaType(contentType) !== "application/x-www-form-urlencoded") {
    return body;
  }

  if (!formEncoded) {
    return "";
  }

  return new URLSearchParams(body).get("payload") ?? "";
}
