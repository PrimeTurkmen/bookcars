import { randomInt } from "node:crypto";

export type Mailbox = { address: string; used: string; protected: boolean };

export type MailboxConfig = {
  container: string;
  domain: string;
  tenantSlug: string;
  webmailUrl: string;
  protected: string[];
};

// Enabled only where MAILSERVER_CONTAINER is set (production VDS). The
// protected boxes default to the one TARS sends its login codes to.
export function mailboxConfig(env: NodeJS.ProcessEnv = process.env): MailboxConfig | null {
  const container = env.MAILSERVER_CONTAINER?.trim();
  if (!container) return null;
  const domain = (env.MAILSERVER_DOMAIN ?? "rma.network").trim().toLowerCase();
  return {
    container,
    domain,
    tenantSlug: (env.MAILSERVER_TENANT ?? "rma").trim(),
    webmailUrl: (env.MAILSERVER_WEBMAIL_URL ?? `https://mail.${domain}`).trim(),
    protected: (env.MAILSERVER_PROTECTED ?? `ruslan@${domain}`)
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}

// `setup email list` prints one line per box:
//   * info@rma.network ( 5.0K / ~ ) [0%]
export function parseMailboxList(stdout: string, domain: string, protectedList: string[] = []): Mailbox[] {
  const out: Mailbox[] = [];
  for (const line of stdout.replace(/\x1b\[[0-9;]*m/g, "").split("\n")) {
    const m = line.match(/^\*\s+(\S+@\S+)\s+\(\s*([^/)]*?)\s*\//);
    if (!m) continue;
    const address = m[1].toLowerCase();
    if (!address.endsWith(`@${domain}`)) continue;
    out.push({ address, used: m[2] || "0", protected: protectedList.includes(address) });
  }
  return out.sort((a, b) => a.address.localeCompare(b.address));
}

// The part before @. Lowercase latin letters, digits, dot, dash, underscore;
// must start and end with a letter or digit.
export function normalizeLocalPart(input: string): string {
  const v = input.trim().toLowerCase().replace(/@.*$/, "");
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/.test(v) || v.includes("..")) {
    throw new Error("Mailbox name: latin letters, digits, dot or dash only");
  }
  return v;
}

// 14 characters without look-alikes (0/O, 1/l/I) so it can be read aloud
// or typed from a phone screen.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generateMailboxPassword(length = 14): string {
  let p = "";
  while (p.length < length) p += ALPHABET[randomInt(ALPHABET.length)];
  return p;
}
