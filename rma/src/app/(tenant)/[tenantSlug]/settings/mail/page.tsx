import { redirect } from "next/navigation";
import { Mail } from "lucide-react";
import { requireTenantAdmin } from "@/platform/auth/authorization";
import { getServerTr } from "@/platform/i18n/lang";
import { mailboxConfig } from "@/platform/integrations/mailserver/rules";
import { listMailboxes } from "@/platform/integrations/mailserver/mailboxes";
import { PageHeader, Card, CardHeader } from "@/components/ui";
import MailboxManager from "./MailboxManager";

export const dynamic = "force-dynamic";

export default async function MailSettingsPage({ params }: { params: Promise<{ tenantSlug: string }> }) {
  const { tenantSlug } = await params;
  try {
    await requireTenantAdmin(tenantSlug);
  } catch {
    redirect(`/${tenantSlug}`);
  }
  const tr = await getServerTr();
  const cfg = mailboxConfig();
  const enabled = !!cfg && cfg.tenantSlug === tenantSlug;

  let boxes: Awaited<ReturnType<typeof listMailboxes>> = [];
  let loadError: string | null = null;
  if (enabled) {
    try {
      boxes = await listMailboxes();
    } catch {
      loadError = tr("The mail server did not answer. Try again in a minute.", "Почтовый сервер не ответил. Попробуйте через минуту.");
    }
  }

  return (
    <main className="p-6">
      <div className="max-w-4xl space-y-4">
        <PageHeader
          title={tr("Mail", "Почта")}
          subtitle={tr(
            "Company mailboxes on your domain: create a box, give a new password, delete.",
            "Ящики компании на вашем домене: создать ящик, выдать новый пароль, удалить."
          )}
          icon={<Mail className="h-4.5 w-4.5" />}
        />

        {!enabled ? (
          <Card className="p-4 text-sm text-ink-2">
            {tr("The mail server is not connected to this workspace.", "Почтовый сервер не подключён к этому рабочему месту.")}
          </Card>
        ) : (
          <>
            <MailboxManager
              slug={tenantSlug}
              domain={cfg!.domain}
              webmailUrl={cfg!.webmailUrl}
              boxes={boxes}
              loadError={loadError}
            />

            <Card className="overflow-hidden">
              <CardHeader title={tr("How to open your mail", "Как войти в почту")} />
              <div className="space-y-3 p-4 text-sm text-ink-2">
                <ol className="list-decimal space-y-1 pl-5">
                  <li>
                    {tr("Open", "Откройте")}{" "}
                    <a href={cfg!.webmailUrl} target="_blank" rel="noreferrer" className="font-medium text-brand underline">
                      {cfg!.webmailUrl.replace(/^https:\/\//, "")}
                    </a>
                    {tr(" in any browser.", " в любом браузере.")}
                  </li>
                  <li>
                    {tr("Username: the name before @, e.g. ", "Имя пользователя: имя до @, например ")}
                    <b>lilia</b>
                    {tr(" (the full address works too).", " (полный адрес тоже подходит).")}
                  </li>
                  <li>{tr("Password: the one given here. Press «Log in».", "Пароль: тот, что выдан здесь. Нажмите «Войти».")}</li>
                </ol>
                <div>
                  <p className="font-medium text-ink">{tr("On a phone (iPhone Mail, Gmail, Outlook)", "На телефоне (Почта iPhone, Gmail, Outlook)")}</p>
                  <p>
                    {tr("Add account → Other → IMAP. Incoming: ", "Добавить аккаунт → Другое → IMAP. Входящие: ")}
                    <code>mail.{cfg!.domain}</code>, 993, SSL.{" "}
                    {tr("Outgoing: ", "Исходящие: ")}
                    <code>mail.{cfg!.domain}</code>, 465, SSL.{" "}
                    {tr("Login is the full address.", "Логин — полный адрес.")}
                  </p>
                </div>
              </div>
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
