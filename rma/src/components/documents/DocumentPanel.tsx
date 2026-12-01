"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { getDocuments, deleteDocument } from "@/modules/documents/queries";
import { uploadDocumentForEntity } from "@/modules/documents/actions";
import { getWhatsAppDocumentMessages, importWhatsAppDocument } from "@/modules/documents/whatsapp-document-actions";
import { FileText, X, Trash2, Paperclip } from "lucide-react";
import { DocumentRecognition } from "./DocumentRecognition";
import type { RecognizedCustomerData, RecognizedVehicleData } from "@/modules/documents/recognition";

const CATEGORIES = [
  { id: "contract", label: "Contract" },
  { id: "id", label: "Emirates ID" },
  { id: "passport", label: "Passport" },
  { id: "license", label: "Driving licence" },
  { id: "international_license", label: "International driving permit" },
  { id: "mulkiya", label: "Mulkiya / registration card" },
  { id: "inspection", label: "Inspection" },
  { id: "other", label: "Other" },
];

type Doc = Awaited<ReturnType<typeof getDocuments>>[number];
type WhatsAppDoc = Awaited<ReturnType<typeof getWhatsAppDocumentMessages>>[number];

export function DocumentPanel({ tenantId, entityType, entityId, entityLabel, onClose }: {
  tenantId: string;
  entityType: string;
  entityId: string;
  entityLabel: string;
  onClose?: () => void;
}) {
  const router = useRouter();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState(entityType === "customer" ? "id" : entityType === "vehicle" ? "mulkiya" : "other");
  const [refreshTick, setRefreshTick] = useState(0);
  const [whatsAppDocs, setWhatsAppDocs] = useState<WhatsAppDoc[]>([]);
  const [selectedWhatsApp, setSelectedWhatsApp] = useState("");

  const load = useCallback(async () => {
    try {
      const rows = await getDocuments(tenantId, { entityType, entityId });
      setDocs(rows);
      setError(null);
    } catch (err) {
      console.error(err);
      setError("Failed to load documents");
    }
  }, [tenantId, entityType, entityId]);

  const fetchKey = `${tenantId}|${entityType}|${entityId}|${refreshTick}`;
  const [prevFetchKey, setPrevFetchKey] = useState(fetchKey);
  if (prevFetchKey !== fetchKey) {
    setPrevFetchKey(fetchKey);
    setLoading(true);
  }

  useEffect(() => {
    let active = true;
    getDocuments(tenantId, { entityType, entityId })
      .then((rows) => {
        if (!active) return;
        setDocs(rows);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.error(err);
        setError("Failed to load documents");
        setLoading(false);
      });
    return () => { active = false; };
  }, [tenantId, entityType, entityId, refreshTick]);

  useEffect(() => {
    if (entityType !== "customer" && entityType !== "rental") return;
    let active = true;
    getWhatsAppDocumentMessages(tenantId, { entityType, entityId })
      .then((rows) => {
        if (!active) return;
        setWhatsAppDocs(rows);
        setSelectedWhatsApp((current) => current || rows[0]?.id || "");
      })
      .catch(() => { if (active) setWhatsAppDocs([]); });
    return () => { active = false; };
  }, [tenantId, entityType, entityId, refreshTick]);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await uploadDocumentForEntity(tenantId, { entityType, entityId, category, file });
      await load();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleWhatsAppImport() {
    if (!selectedWhatsApp || (entityType !== "customer" && entityType !== "rental")) return;
    setUploading(true);
    setError(null);
    try {
      await importWhatsAppDocument(tenantId, { entityType, entityId }, category, selectedWhatsApp);
      await load();
      router.refresh();
      setRefreshTick((tick) => tick + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "WhatsApp import failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this document?")) return;
    try {
      await deleteDocument(tenantId, id);
      setRefreshTick((tick) => tick + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-ink-3" />
          <h3 className="text-sm font-semibold text-ink">Documents — {entityLabel}</h3>
        </div>
        {onClose && <button onClick={onClose} className="rounded p-1 text-ink-3 hover:bg-sunken hover:text-ink"><X className="h-4 w-4" /></button>}
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-ink-3">Category</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink focus:border-brand-400 focus:outline-none">
            {CATEGORIES.filter((c) => {
              if (c.id === "mulkiya") return entityType === "vehicle";
              if (["id", "passport", "license", "international_license"].includes(c.id)) return entityType === "customer";
              return entityType !== "vehicle" || ["inspection", "other"].includes(c.id);
            }).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-medium uppercase tracking-wide text-ink-3">Upload</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={handleFileChange} disabled={uploading} className="mt-1 block w-full text-sm text-ink-2 file:mr-3 file:rounded-lg file:border-0 file:bg-sunken file:px-3 file:py-1.5 file:font-medium file:text-ink hover:file:bg-sunken disabled:opacity-50" />
        </div>
      </div>
      {whatsAppDocs.length > 0 && (entityType === "customer" || entityType === "rental") && (
        <div className="mb-4 flex flex-wrap items-end gap-2 rounded-lg bg-sunken p-3">
          <div className="min-w-52 flex-1">
            <label htmlFor={`whatsapp-document-${entityId}`} className="block text-[11px] font-medium uppercase tracking-wide text-ink-3">Received in WhatsApp</label>
            <select id={`whatsapp-document-${entityId}`} value={selectedWhatsApp} onChange={(e) => setSelectedWhatsApp(e.target.value)} className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-1.5 text-sm text-ink">
              {whatsAppDocs.map((doc) => <option key={doc.id} value={doc.id}>{doc.mediaPath.split("/").pop()} · {doc.createdAt.toLocaleDateString("en-GB")}</option>)}
            </select>
          </div>
          <button type="button" onClick={handleWhatsAppImport} disabled={uploading || !selectedWhatsApp} className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Import as selected category</button>
        </div>
      )}
      {entityType === "customer" && <p className="mb-3 text-xs text-ink-3">Upload or import an Emirates ID + licence, or a passport + international permit. Recognition creates an editable draft for staff review.</p>}
      {entityType === "vehicle" && <p className="mb-3 text-xs text-ink-3">Upload the Mulkiya to extract the VIN, plate, colour and registration expiry into an editable draft.</p>}
      {uploading && <p className="mb-3 text-sm text-ink-3">Uploading and reading the document…</p>}
      {error && <div className="mb-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</div>}

      {loading ? <p className="text-sm text-ink-3">Loading documents…</p> : docs.length === 0 ? <p className="text-sm text-ink-3">No documents yet.</p> : (
        <ul className="space-y-2">
          {docs.map((d) => (
            <li key={d.id} className="rounded-lg border border-line-soft bg-sunken px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <a href={`/api/files/${d.id}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 text-sm text-ink hover:text-ink">
                  <FileText className="h-4 w-4 shrink-0 text-ink-3" />
                  <span className="max-w-[200px] truncate">{d.filename}</span>
                  <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] uppercase text-ink-2">{d.category.replaceAll("_", " ")}</span>
                  <span className="text-[11px] text-ink-3">({(d.sizeBytes / 1024).toFixed(1)} KB)</span>
                </a>
                <button onClick={() => handleDelete(d.id)} className="rounded p-1 text-ink-3 hover:bg-danger-soft hover:text-danger" aria-label="Delete document"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
              {((entityType === "customer" && ["id", "license", "passport", "international_license"].includes(d.category)) ||
                (entityType === "vehicle" && d.category === "mulkiya")) && d.recognitionStatus !== "not_requested" && (
                <DocumentRecognition
                  tenantId={tenantId}
                  documentId={d.id}
                  entityType={entityType}
                  category={d.category}
                  previewUrl={d.mimeType.startsWith("image/") ? `/api/files/${d.id}` : undefined}
                  status={d.recognitionStatus}
                  data={(d.recognizedData as (RecognizedCustomerData & RecognizedVehicleData) | null) ?? null}
                  error={d.recognitionError}
                  onUpdated={load}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
