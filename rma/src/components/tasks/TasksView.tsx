"use client";

import { useState } from "react";
import {
  PageHeader,
  Card,
  CardHeader,
  Badge,
  Button,
  Input,
  Select,
  Label,
  EmptyState,
  cx,
  type BadgeTone,
} from "@/components/ui";
import { Modal, ModalFooter, ModalError } from "@/components/ui/Modal";
import { CheckCircle2, Circle, Clock, ClipboardList, Plus } from "lucide-react";
import { formatDate, humaniseStatus } from "@/lib/format";
import { createTask, reassignTask, completeTask, updateTaskStatus } from "@/modules/tasks/actions";

import type { task as TaskTable } from "@/platform/db/schema";
import { useTr, type Tr } from "@/platform/i18n/client";

function ruPlural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const statusLabel = (tr: Tr, s: string): string =>
  ({ open: tr("Open", "Открыта"), in_progress: tr("In progress", "В работе"), done: tr("Done", "Готово") } as Record<string, string>)[s] ?? humaniseStatus(s);

const roleLabel = (tr: Tr, r: string): string =>
  ({
    sales: tr("sales", "продажи"),
    sales_manager: tr("sales_manager", "менеджер продаж"),
    general_manager: tr("general_manager", "управляющий"),
    security: tr("security", "безопасность"),
    programs_department: tr("programs_department", "отдел программ"),
    finance: tr("finance", "финансы"),
    fleet: tr("fleet", "автопарк"),
    primary: tr("primary", "основной"),
    technical: tr("technical", "технический отдел"),
    hr: tr("hr", "кадры"),
  } as Record<string, string>)[r] ?? r;

type Task = typeof TaskTable.$inferSelect;
type Company = { id: string; name: string; businessLine: string };

const STATUS_ICON: Record<string, React.ReactNode> = {
  open: <Circle className="h-4 w-4 text-info" />,
  in_progress: <Clock className="h-4 w-4 text-warn" />,
  done: <CheckCircle2 className="h-4 w-4 text-success" />,
};
const STATUS_TONE: Record<string, BadgeTone> = {
  open: "info",
  in_progress: "warning",
  done: "success",
};

const ROLES = ["sales", "sales_manager", "general_manager", "security", "programs_department", "finance", "fleet", "primary", "technical", "hr"];

export default function TasksView({
  tasks,
  tenantSlug,
  companies = [],
  canManage = false,
}: {
  tasks: Task[];
  tenantSlug: string;
  tenantId: string;
  companies?: Company[];
  canManage?: boolean;
}) {
  const tr = useTr();
  const [filter, setFilter] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = filter ? tasks.filter((t) => t.status === filter) : tasks;
  const columns = Array.from(new Set(tasks.map((t) => t.column).filter(Boolean)));

  async function onReassign(taskId: string, role: string) {
    if (!role) return;
    setBusyId(taskId);
    try {
      await reassignTask(tenantSlug, taskId, role);
      window.location.reload();
    } finally {
      setBusyId(null);
    }
  }

  async function onToggleDone(taskId: string, done: boolean) {
    setBusyId(taskId);
    try {
      if (done) {
        await completeTask(tenantSlug, taskId);
      } else {
        await updateTaskStatus(tenantSlug, taskId, "open");
      }
      window.location.reload();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title={tr("Tasks", "Задачи")}
        subtitle={tr(`${tasks.length} task${tasks.length === 1 ? "" : "s"} — operational + delegated`, `${tasks.length} ${ruPlural(tasks.length, "задача", "задачи", "задач")} — текущие и порученные`)}
        icon={<ClipboardList className="h-4.5 w-4.5" />}
        action={
          canManage ? (
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" />
              {tr("New task", "Новая задача")}
            </Button>
          ) : undefined
        }
      />

      {showCreate && (
        <CreateTaskModal tenantSlug={tenantSlug} companies={companies} onClose={() => setShowCreate(false)} />
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <button
          onClick={() => setFilter(null)}
          className={cx(
            "rounded-full px-3 py-1 text-xs font-medium transition-colors",
            filter === null ? "bg-brand-600 text-white" : "bg-sunken text-ink-2 hover:bg-brand-50 hover:text-brand-700"
          )}
        >
          {tr("All", "Все")}
        </button>
        {["open", "in_progress", "done"].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={cx(
              "rounded-full px-3 py-1 text-xs font-medium transition-colors",
              filter === s ? "bg-brand-600 text-white" : "bg-sunken text-ink-2 hover:bg-brand-50 hover:text-brand-700"
            )}
          >
            {statusLabel(tr, s)}
          </button>
        ))}
      </div>

      {filtered.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(columns.length > 0 ? columns : [null]).map((col) => (
            <Card key={col ?? "all"} className="overflow-hidden">
              <CardHeader title={col ?? tr("Tasks", "Задачи")} />
              <ul className="divide-y divide-line-soft">
                {filtered
                  .filter((t) => (col ? t.column === col : true))
                  .map((t) => (
                    <li key={t.id} className="px-4 py-3 transition-colors hover:bg-sunken/60">
                      <div className="flex items-center gap-2">
                        {STATUS_ICON[t.status] ?? <Circle className="h-4 w-4 text-ink-3" />}
                        <span className="text-sm font-medium text-ink">{t.title}</span>
                      </div>
                      {t.description && <p className="mt-1 line-clamp-2 text-xs text-ink-2">{t.description}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Badge tone={STATUS_TONE[t.status] ?? "neutral"}>{statusLabel(tr, t.status)}</Badge>
                        {t.board && <Badge tone="brand">{t.board}</Badge>}
                        {t.dueDate && <span className="text-[10px] text-ink-3">{tr("Due", "Срок")} {formatDate(t.dueDate)}</span>}
                      </div>
                      {canManage && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={t.status === "done" ? "ghost" : "secondary"}
                            disabled={busyId === t.id}
                            onClick={() => onToggleDone(t.id, t.status !== "done")}
                          >
                            {t.status === "done" ? tr("Reopen", "Вернуть в работу") : tr("Complete", "Выполнено")}
                          </Button>
                          <Select
                            defaultValue=""
                            disabled={busyId === t.id}
                            onChange={(e) => onReassign(t.id, e.target.value)}
                            className="h-7 px-2 pr-7 text-xs"
                          >
                            <option value="">{tr("Reassign to…", "Передать…")}</option>
                            {ROLES.map((r) => (
                              <option key={r} value={r}>{roleLabel(tr, r)}</option>
                            ))}
                          </Select>
                        </div>
                      )}
                    </li>
                  ))}
              </ul>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<CheckCircle2 className="h-5 w-5" />}
          title={tr("No tasks yet", "Задач пока нет")}
          description={tr("Create one with “New task”.", "Создайте задачу кнопкой «Новая задача».")}
        />
      )}
    </div>
  );
}

function CreateTaskModal({ tenantSlug, companies, onClose }: { tenantSlug: string; companies: Company[]; onClose: () => void }) {
  const tr = useTr();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(formData: FormData) {
    setBusy(true);
    setError(null);
    try {
      await createTask(tenantSlug, formData);
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Could not create task", "Не удалось создать задачу"));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={tr("New task", "Новая задача")}
      subtitle={tr("Assign work to a role — e.g. delegate to security.", "Поручите работу отделу — например, безопасности.")}
      onClose={onClose}
    >
      <form action={submit}>
        {error && <ModalError>{error}</ModalError>}

        <div className="space-y-4">
          <div>
            <Label htmlFor="task-title">{tr("Title", "Название")}</Label>
            <Input id="task-title" name="title" required className="w-full" placeholder={tr("Contact overdue lessee…", "Связаться с должником…")} />
          </div>

          <div>
            <Label htmlFor="task-company">{tr("Branch / company", "Филиал / компания")}</Label>
            <Select id="task-company" name="companyId" className="w-full">
              <option value="">{tr("— none —", "— не выбрано —")}</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.businessLine})</option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="task-role">{tr("Assign to role", "Кому поручить")}</Label>
            <Select id="task-role" name="role" defaultValue="security" className="w-full">
              {ROLES.map((r) => <option key={r} value={r}>{roleLabel(tr, r)}</option>)}
            </Select>
          </div>

          <div>
            <Label htmlFor="task-due">{tr("Due date", "Срок")}</Label>
            <Input id="task-due" name="dueDate" type="date" className="w-full" />
          </div>
        </div>

        <ModalFooter>
          <Button type="button" variant="ghost" onClick={onClose}>{tr("Cancel", "Отмена")}</Button>
          <Button type="submit" disabled={busy}>{busy ? tr("Creating…", "Создаём…") : tr("Create & assign", "Создать и поручить")}</Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}
