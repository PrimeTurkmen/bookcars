"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Badge } from "@/components/ui";
import { FileText, Download, RefreshCcw, PenLine, Copy, MessageCircle } from "lucide-react";
import { getContractSignatureStatus, requestContractSignature } from "@/modules/rental/signing-actions";
import { useTr } from "@/platform/i18n/client";
import { serverMessage } from "@/components/rental/server-message";

interface Props {
  tenantId: string;
  customerPhone?: string | null;
  rentalStatus?: string;
  rentalId: string;
  tenantSlug: string;
  customerId: string;
  contractUrl: string | null | undefined;
  tarsDocumentNumber: string | null | undefined;
  customerDocumentsReviewed: boolean;
  canGenerate: boolean;
}

export function ContractSection({ tenantId, customerPhone, rentalStatus, rentalId, tenantSlug, customerId, contractUrl: initialUrl, tarsDocumentNumber, customerDocumentsReviewed, canGenerate }: Props) {
  const router = useRouter();
  const tr = useTr();
  const [url, setUrl] = useState<string | null>(initialUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  type SignState = { status: string; expiresAt: Date; signedAt: Date | null; signerName: string | null; createdAt: Date } | null;
  const [sign, setSign] = useState<SignState>(null);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getContractSignatureStatus(tenantId, rentalId).then((value) => { if (!cancelled) setSign(value); }).catch(() => {});
    return () => { cancelled = true; };
  }, [tenantId, rentalId, url]);

  async function handleRequestSignature() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await requestContractSignature(tenantId, tenantSlug, rentalId);
      setLink(result.url);
      setSign({ status: "pending", expiresAt: result.expiresAt, signedAt: null, signerName: null, createdAt: new Date() });
      setNotice(tr("Signing link created. Send it to the customer; it works once and for 7 days.", "Ссылка на подпись создана. Отправьте её клиенту: она работает один раз и 7 дней."));
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Could not create the signing link", "Не удалось создать ссылку на подпись"));
    } finally {
      setBusy(false);
    }
  }
  const canSign = canGenerate && !tarsDocumentNumber && Boolean(url) && sign?.status !== "signed" && ["reserved", "active"].includes(rentalStatus ?? "reserved");
  const waDigits = (customerPhone ?? "").replace(/\D/g, "");

  async function handleGenerate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const source = tarsDocumentNumber ? "?source=tars" : "";
      const res = await fetch(`/api/rentals/${rentalId}/contract${source}`, { method: "POST" });
      const json = (await res.json()) as { url?: string; created?: boolean; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error ? serverMessage(tr, json.error) : tr("Contract operation failed", "Не удалось выполнить действие с договором"));
      setUrl(json.url);
      setNotice(tarsDocumentNumber ? tr("Existing TARS contract is attached to this rental.", "Договор из TARS прикреплён к аренде.") : tr("RMA contract is ready.", "Договор RMA готов."));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? serverMessage(tr, e.message) : tr("Contract operation failed", "Не удалось выполнить действие с договором"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {url ? (
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="success">{tr("Contract ready", "Договор готов")}</Badge>
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-700 hover:underline">
            <Download className="h-4 w-4" /> {tr("Download PDF", "Скачать PDF")}
          </a>
          {tarsDocumentNumber && <span className="text-xs text-ink-3">{tr("Original TARS contract", "Исходный договор TARS")} {tarsDocumentNumber}</span>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone="neutral">{tarsDocumentNumber ? tr("TARS PDF not synced", "PDF из TARS не загружен") : tr("No contract yet", "Договора ещё нет")}</Badge>
            {canGenerate && (
              <Button size="sm" onClick={handleGenerate} disabled={busy}>
                {tarsDocumentNumber ? <RefreshCcw className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                {busy ? tr("Working…", "Выполняем…") : tarsDocumentNumber ? tr(`Sync existing TARS PDF ${tarsDocumentNumber}`, `Загрузить PDF из TARS ${tarsDocumentNumber}`) : tr("Generate RMA contract PDF", "Создать договор RMA (PDF)")}
              </Button>
            )}
          </div>
          {!tarsDocumentNumber && (
            <div className="text-xs text-ink-3">
              <p>{customerDocumentsReviewed ? tr("Customer documents were reviewed. The PDF uses only saved customer, vehicle and rental data.", "Документы клиента проверены. В PDF попадают только сохранённые данные клиента, машины и аренды.") : tr("Review and apply the customer's documents before generating the PDF.", "Перед созданием PDF проверьте и подтвердите документы клиента.")}</p>
              <Link href={`/${tenantSlug}/customers/${customerId}`} className="mt-1 inline-block font-medium text-brand-700 hover:underline">{tr("Review customer & WhatsApp documents", "Проверить документы клиента и фото из WhatsApp")}</Link>
            </div>
          )}
        </div>
      )}
      {url && !tarsDocumentNumber && (
        <div className="flex flex-col gap-2 border-t border-line-soft pt-3">
          {sign?.status === "signed" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="success">{tr("Signed by customer", "Клиент подписал")}</Badge>
              <span className="text-xs text-ink-2">{sign.signerName}{sign.signedAt ? ` · ${new Date(sign.signedAt).toLocaleString()}` : ""}. {tr("The PDF above is the signed copy with the company stamp.", "PDF выше — подписанный экземпляр с печатью компании.")}</span>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={sign?.status === "pending" ? "warning" : "neutral"}>{sign?.status === "pending" ? tr("Waiting for the customer's signature", "Ждём подпись клиента") : tr("Not signed yet", "Не подписан")}</Badge>
                {canSign && (
                  <Button size="sm" variant={sign?.status === "pending" ? "secondary" : "primary"} onClick={handleRequestSignature} disabled={busy}>
                    <PenLine className="h-4 w-4" /> {sign?.status === "pending" ? tr("Create a new link", "Создать новую ссылку") : tr("Send for signature", "Отправить на подпись")}
                  </Button>
                )}
              </div>
              {link && (
                <div className="flex flex-wrap items-center gap-2 rounded-field bg-sunken p-2">
                  <code className="min-w-0 flex-1 truncate text-xs text-ink">{link}</code>
                  <Button size="sm" variant="secondary" onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); }}>
                    <Copy className="h-3.5 w-3.5" /> {copied ? tr("Copied", "Скопировано") : tr("Copy", "Скопировать")}
                  </Button>
                  {waDigits.length >= 9 && (
                    <a href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`RMA Car Rental: please read and sign your rental contract here: ${link}`)}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-field bg-success px-3 text-sm font-medium text-white">
                      <MessageCircle className="h-3.5 w-3.5" /> {tr("Send on WhatsApp", "Отправить в WhatsApp")}
                    </a>
                  )}
                </div>
              )}
              {sign?.status === "pending" && !link && <p className="text-xs text-ink-3">{tr("A link was created", "Ссылка создана")} {new Date(sign.createdAt).toLocaleString()}. {tr("For security it is shown only once; create a new one to resend (the old one stops working).", "Для безопасности она показывается один раз. Чтобы отправить снова, создайте новую (старая перестанет работать).")}</p>}
            </>
          )}
        </div>
      )}
      {notice && <p role="status" className="text-xs text-success">{notice}</p>}
      {error && <p role="alert" className="whitespace-pre-wrap text-xs text-danger">{error}</p>}
    </div>
  );
}
