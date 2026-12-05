export function createZohoMailComposeUrl(
  recipient: string,
  subject = "",
  body = ""
): string {
  const params = new URLSearchParams();
  if (recipient.trim()) params.set("to", recipient.trim());
  if (subject) params.set("subject", subject);
  if (body) params.set("body", body);
  const query = params.toString();
  return `https://mail.zoho.com/zm/#compose${query ? `?${query}` : ""}`;
}
