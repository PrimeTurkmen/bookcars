"use client";

import { useActionState, useState } from "react";
import { Copy, Check, KeyRound, Trash2, Lock, Plus } from "lucide-react";
import { useTr, type Tr } from "@/platform/i18n/client";
import { Card, CardHeader, Table, TH, TD, Button, Input } from "@/components/ui";
import type { Mailbox } from "@/platform/integrations/mailserver/rules";
import {
  createMailboxAction,
  resetMailboxPasswordAction,
  deleteMailboxAction,
  type MailboxActionState,
} from "./actions";

const ERRORS: Record<string, [string, string]> = {
  "This mailbox already exists": ["This mailbox already exists", "Такой ящик уже есть"],
  "Mailbox not found": ["Mailbox not found", "Ящик не найден"],
  "This mailbox is protected": ["This mailbox receives the TARS codes and cannot be deleted", "На этот ящик приходят коды TARS, его нельзя удалить"],
  "Type the full address to confirm": ["Type the full address to confirm", "Для подтверждения впишите адрес полностью"],
  "Mailbox name: latin letters, digits, dot or dash only": [
    "Mailbox name: latin letters, digits, dot or dash only",
    "Имя ящика: только латинские буквы, цифры, точка или дефис",
  ],
  "Mail server is not configured": ["Mail server is not connected", "Почтовый сервер не подключён"],
};

function errorText(tr: Tr, e?: string) {
  if (!e) return null;
  const known = ERRORS[e];
  return known ? tr(known[0], known[1]) : tr("Mail server error. Try again.", "Ошибка почтового сервера. Попробуйте ещё раз.");
}

function OneTimePassword({ address, password, webmailUrl }: { address: string; password: string; webmailUrl: string }) {
  const tr = useTr();
  const [copied, setCopied] = useState(false);
  const text = `${tr("Mail", "Почта")}: ${webmailUrl}\n${tr("Login", "Логин")}: ${address}\n${tr("Password", "Пароль")}: ${password}`;
  return (
    <div className="rounded-field border border-warn-line bg-warn-soft p-3 text-sm" data-qa="mailbox-password">
      <p className="font-semibold text-ink">{tr("Save this password now", "Сохраните пароль сейчас")}</p>
      <p className="mt-0.5 text-ink-2">
        {tr("It is shown only once. Send it to the person.", "Он показывается один раз. Отправьте его сотруднику.")}
      </p>
      <pre className="mt-2 whitespace-pre-wrap rounded bg-surface px-2 py-1.5 font-mono text-xs text-ink">{text}</pre>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {}
        }}
        className="mt-2 flex h-8 items-center gap-1.5 rounded-field border border-line bg-surface px-3 text-xs font-medium text-ink-2 hover:bg-sunken"
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? tr("Copied", "Скопировано") : tr("Copy login and password", "Скопировать логин и пароль")}
      </button>
    </div>
  );
}

function RowActions({ slug, box, webmailUrl }: { slug: string; box: Mailbox; webmailUrl: string }) {
  const tr = useTr();
  const [mode, setMode] = useState<"idle" | "reset" | "delete">("idle");
  const [resetState, resetAction, resetting] = useActionState<MailboxActionState | null, FormData>(
    resetMailboxPasswordAction.bind(null, slug),
    null
  );
  const [delState, delAction, deleting] = useActionState<MailboxActionState | null, FormData>(
    deleteMailboxAction.bind(null, slug),
    null
  );

  if (resetState?.password) {
    return <OneTimePassword address={box.address} password={resetState.password} webmailUrl={webmailUrl} />;
  }

  if (mode === "reset") {
    return (
      <form action={resetAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="address" value={box.address} />
        <span className="text-xs text-ink-2">
          {tr("The old password will stop working.", "Старый пароль перестанет работать.")}
        </span>
        <Button type="submit" size="sm" disabled={resetting}>
          {resetting ? tr("Working…", "Подождите…") : tr("Give new password", "Выдать новый пароль")}
        </Button>
        <button type="button" onClick={() => setMode("idle")} className="text-xs text-ink-3 hover:underline">
          {tr("Cancel", "Отмена")}
        </button>
        {resetState?.error && <span className="text-xs text-danger">{errorText(tr, resetState.error)}</span>}
      </form>
    );
  }

  if (mode === "delete") {
    return (
      <form action={delAction} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="address" value={box.address} />
        <span className="text-xs text-danger">
          {tr("All mail in this box will be erased. Type the address:", "Вся почта в ящике будет стёрта. Впишите адрес:")}
        </span>
        <Input name="confirm" placeholder={box.address} className="h-8 w-56 text-xs" autoComplete="off" />
        <Button type="submit" size="sm" variant="danger" disabled={deleting}>
          {deleting ? tr("Deleting…", "Удаляем…") : tr("Delete", "Удалить")}
        </Button>
        <button type="button" onClick={() => setMode("idle")} className="text-xs text-ink-3 hover:underline">
          {tr("Cancel", "Отмена")}
        </button>
        {delState?.error && <span className="text-xs text-danger">{errorText(tr, delState.error)}</span>}
      </form>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => setMode("reset")}
        className="flex items-center gap-1 text-xs font-medium text-ink-2 hover:text-ink hover:underline"
      >
        <KeyRound className="h-3.5 w-3.5" />
        {tr("New password", "Новый пароль")}
      </button>
      {box.protected ? (
        <span className="flex items-center gap-1 text-xs text-ink-3" title={tr("TARS sends its login codes here", "Сюда приходят коды входа TARS")}>
          <Lock className="h-3.5 w-3.5" />
          {tr("TARS codes", "Коды TARS")}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setMode("delete")}
          className="flex items-center gap-1 text-xs font-medium text-ink-3 hover:text-danger hover:underline"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {tr("Delete", "Удалить")}
        </button>
      )}
    </div>
  );
}

export default function MailboxManager({
  slug,
  domain,
  webmailUrl,
  boxes,
  loadError,
}: {
  slug: string;
  domain: string;
  webmailUrl: string;
  boxes: Mailbox[];
  loadError: string | null;
}) {
  const tr = useTr();
  const [state, action, pending] = useActionState<MailboxActionState | null, FormData>(
    createMailboxAction.bind(null, slug),
    null
  );

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader title={tr("New mailbox", "Новый ящик")} />
        <div className="space-y-3 p-4">
          <form action={action} className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-field border border-line bg-surface focus-within:border-brand">
              <input
                name="name"
                required
                placeholder="lilia"
                autoComplete="off"
                data-qa="mailbox-name"
                className="h-9 w-44 bg-transparent px-3 text-sm text-ink outline-none"
              />
              <span className="pr-3 text-sm text-ink-3">@{domain}</span>
            </div>
            <Button type="submit" disabled={pending} data-qa="mailbox-create">
              <Plus className="h-4 w-4" />
              {pending ? tr("Creating…", "Создаём…") : tr("Create mailbox", "Создать ящик")}
            </Button>
            {state?.error && <span className="text-sm text-danger">{errorText(tr, state.error)}</span>}
          </form>
          {state?.password && state.address && (
            <OneTimePassword address={state.address} password={state.password} webmailUrl={webmailUrl} />
          )}
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title={tr("Mailboxes", "Ящики")} count={boxes.length} />
        {loadError ? (
          <p className="p-4 text-sm text-danger">{loadError}</p>
        ) : (
          <Table fixed>
            <colgroup>
              <col className="w-[52%] sm:w-[45%]" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <TH>{tr("Address", "Адрес")}</TH>
                <TH>{tr("Actions", "Действия")}</TH>
              </tr>
            </thead>
            <tbody>
              {boxes.map((b) => (
                <tr key={b.address} className="align-top" data-qa="mailbox-row">
                  <TD>
                    <div className="break-all font-medium text-ink">{b.address}</div>
                    <div className="text-xs text-ink-3">
                      {tr("Used", "Занято")}: {b.used}
                    </div>
                  </TD>
                  <TD>
                    <RowActions slug={slug} box={b} webmailUrl={webmailUrl} />
                  </TD>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
