#!/usr/bin/env python3
"""Server-side TARS OTP provider: read the newest RTA OTP mail straight from the local
maildir of the OTP mailbox (the mail server runs on this host) and write the code to
TARS_OTP_FILE. Never prints the code. Exits 0 once a code newer than its own start is
written, 2 on timeout."""
import email, glob, os, re, sys, time
from email import policy
from email.utils import parsedate_to_datetime
from pathlib import Path

MAILDIR = os.environ.get("TARS_OTP_MAILDIR", "/opt/rma-crm/mail/data/rma.network/ruslan")
OTP_FILE = Path(os.environ.get("TARS_OTP_FILE", "/tmp/tars-otp.txt"))
TIMEOUT = int(os.environ.get("TARS_OTP_TIMEOUT_SECONDS", "600"))
OTP_RE = re.compile(r"Authentication\s+Code\s*\(OTP\).*?\bis\s+(\d{4,8})\b", re.I | re.S)


def code_of(path: str, started: float):
    message = email.message_from_bytes(Path(path).read_bytes(), policy=policy.default)
    sender = (message.get("From") or "").lower()
    if "rta.ae" not in sender and "tars" not in sender:
        return None
    try:
        sent = parsedate_to_datetime(message.get("Date")).timestamp()
    except Exception:
        return None
    if sent < started - 30:  # a delayed older OTP must never be used
        return None
    body = ""
    for part in (message.walk() if message.is_multipart() else [message]):
        if part.get_content_type() in ("text/plain", "text/html"):
            try:
                body += part.get_content()
            except Exception:
                payload = part.get_payload(decode=True)
                if payload:
                    body += payload.decode("utf-8", "ignore")
    match = OTP_RE.search((message.get("Subject") or "") + "\n" + re.sub(r"<[^>]*>", " ", body))
    return (sent, match.group(1)) if match else None


def main() -> int:
    OTP_FILE.unlink(missing_ok=True)
    started = time.time()
    print(f"[otp-maildir] watching {MAILDIR}; output {OTP_FILE}", flush=True)
    while time.time() - started < TIMEOUT:
        found = []
        for folder in ("new", "cur"):
            for path in glob.glob(f"{MAILDIR}/{folder}/*"):
                if os.path.getmtime(path) >= started - 30:
                    hit = code_of(path, started)
                    if hit:
                        found.append(hit)
        if found:
            fd = os.open(OTP_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w") as output:
                output.write(max(found)[1])
            print("[otp-maildir] new RTA OTP written", flush=True)
            return 0
        time.sleep(3)
    print("[otp-maildir] no new OTP before timeout", flush=True)
    return 2


if __name__ == "__main__":
    sys.exit(main())
