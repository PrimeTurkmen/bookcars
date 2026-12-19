import "server-only";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mailboxConfig, parseMailboxList, normalizeLocalPart, generateMailboxPassword, type Mailbox } from "./rules";

// Mailboxes live in the docker-mailserver container on the same VDS
// (`rma-mail`). The CRM service runs as root there, so it drives the
// container's own `setup email …` tool instead of editing its files.
// Passwords are generated here, returned once to the admin and never stored
// by the CRM.

const run = promisify(execFile);

async function setup(container: string, args: string[]): Promise<string> {
  const { stdout } = await run("docker", ["exec", container, "setup", "email", ...args], {
    timeout: 30_000,
    maxBuffer: 1 << 20,
  });
  return stdout;
}

export async function listMailboxes(): Promise<Mailbox[]> {
  const cfg = mailboxConfig();
  if (!cfg) return [];
  return parseMailboxList(await setup(cfg.container, ["list"]), cfg.domain, cfg.protected);
}

export async function createMailbox(localPart: string): Promise<{ address: string; password: string }> {
  const cfg = mailboxConfig();
  if (!cfg) throw new Error("Mail server is not configured");
  const address = `${normalizeLocalPart(localPart)}@${cfg.domain}`;
  const existing = await listMailboxes();
  if (existing.some((m) => m.address === address)) throw new Error("This mailbox already exists");
  const password = generateMailboxPassword();
  await setup(cfg.container, ["add", address, password]);
  return { address, password };
}

export async function resetMailboxPassword(address: string): Promise<string> {
  const cfg = mailboxConfig();
  if (!cfg) throw new Error("Mail server is not configured");
  const existing = await listMailboxes();
  if (!existing.some((m) => m.address === address)) throw new Error("Mailbox not found");
  const password = generateMailboxPassword();
  await setup(cfg.container, ["update", address, password]);
  return password;
}

export async function deleteMailbox(address: string): Promise<void> {
  const cfg = mailboxConfig();
  if (!cfg) throw new Error("Mail server is not configured");
  if (cfg.protected.includes(address)) throw new Error("This mailbox is protected");
  const existing = await listMailboxes();
  if (!existing.some((m) => m.address === address)) throw new Error("Mailbox not found");
  // -y skips the interactive question; the mail itself is removed too.
  await setup(cfg.container, ["del", "-y", address]);
}
