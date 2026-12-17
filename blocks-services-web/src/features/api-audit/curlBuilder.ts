import { blocksClient } from "../../lib/blocks/client";

/**
 * Builds a copyable curl for one audited call against this tenant's
 * gateway, shared by the live API Audit page and the Audit History detail
 * modal. Method display strings from the SDK catalog carry no verb
 * ("auth.userInfo()") — those default to GET, same convention everywhere.
 */
export function buildCallCurl(
  method: string,
  endpoint: string,
  headers?: { key: string; value: string }[],
  bodyJson?: string
): string {
  const first = method.split(" ")[0] ?? "";
  const verb = /^(GET|POST|PUT|PATCH|DELETE)$/i.test(first) ? first.toUpperCase() : "GET";
  const path = endpoint.split(" ").find((part) => part.startsWith("/")) ?? endpoint;
  const url = `${blocksClient.config.apiUrl}${path.split("{")[0] ?? path}`;
  const lines = [
    `curl -X ${verb} '${url}'`,
    `  -H 'x-blocks-key: ${blocksClient.config.xBlocksKey}'`,
    `  -H 'Authorization: Bearer <your-token>'`
  ];
  const userHeaders = headers ?? [];
  for (const header of userHeaders) {
    if (header.key) lines.push(`  -H '${header.key}: ${header.value}'`);
  }
  if (["POST", "PUT", "PATCH"].includes(verb)) {
    const hasContentType = userHeaders.some((header) => header.key.toLowerCase() === "content-type");
    if (!hasContentType) lines.push(`  -H 'Content-Type: application/json'`);
    const body = bodyJson?.trim();
    // Shell-escape single quotes so a JSON body pastes in runnable form.
    lines.push(body ? `  -d '${body.replace(/'/g, "'\\''")}'` : `  -d '{}'`);
  }
  return lines.join(" \\\n");
}
