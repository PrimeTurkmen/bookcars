# Production hosting comes first

- **RMA CRM deploys only to its own Hostinger VDS: `rma-vps` (`31.97.105.52`). Never use `takevps` / `187.127.219.106` for RMA deployments, databases, backups, or runtime dependencies.** The public URL is `https://crm.rma.network`; see `rma/AGENTS.md` before any work.

# TARS is reachable only from inside the UAE

- **`tars.rta.ae` does not answer the RMA server directly** (the VDS is in Jakarta; the connection just times out). Do not debug that as a login, cookie, OTP or TLS problem.
- TARS works from exactly two places: **a local computer in the UAE** (the operator Mac), and **the RMA server only through the UAE gateway** (`rma-tars-gateway.service` → Tailscale exit node `parrot`, fallback `zamtek-pi`; local proxy `127.0.0.1:1056`).
- Anything on the server that must reach TARS has to opt into that proxy. A plain `curl`, `fetch`, Playwright or agent-browser call from the server without it will hang.
- If the scheduled sync fails with "TARS unreachable through the gateway", check that `parrot` is online first.
- Verified 2026-11-30. Details are in the dated notes at the end of `rma/AGENTS.md`.

# Project identity

- MyCRM is the underlying CRM built by the owner.
- TAKE Auto was the previous client for whom MyCRM was originally built.
- This workspace adapts the same MyCRM for a different, new client named RMA. This client's deployment is called **RMA CRM**.
- Refer to the current client's application as **RMA CRM** in user-facing discussion. Do not call RMA the underlying product, treat TAKE Auto as the current client, or rename historic client integration identifiers indiscriminately.
- The current application is in `rma/`; read `rma/AGENTS.md` for its architecture rules. Its older TAKE Auto handoff describes the inherited implementation, not the current client identity.

Identity clarified explicitly by the owner on 2026-10-21.
