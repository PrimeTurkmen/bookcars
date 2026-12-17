import type { Tr } from "@/platform/i18n/client";

/**
 * Server actions and the contract route answer in English (their messages are also read by
 * scripts and tests). Known answers are shown in the viewer's language here; anything
 * unknown is shown as the server sent it.
 */
const EXACT: Record<string, string> = {
  "Pick a vehicle and a valid date range": "Выберите машину и правильные даты",
  "Failed to create rental": "Не удалось создать аренду",
  "Invalid start date": "Неверная дата начала",
  "Invalid return date": "Неверная дата возврата",
  "Return date must be after start date": "Дата возврата должна быть позже даты начала",
  "Customer is required": "Выберите клиента",
  "Vehicle is required": "Выберите машину",
  "Customer not found": "Клиент не найден",
  "Vehicle not found": "Машина не найдена",
  "Deal not found": "Сделка не найдена",
  "Rental not found": "Аренда не найдена",
  "Customer type must be tourist, resident or owner": "Арендатор: турист, резидент или владелец",
  "Daily mileage limit must be a positive integer": "Лимит пробега — целое число больше нуля",
  "This vehicle has been sold and can't be rented": "Машина продана, сдать её нельзя",
  "Vehicle already has a rental in this period": "Машина уже занята на эти даты",
  "Vehicle already has a booking (imported calendar) in this period": "Машина уже занята на эти даты (бронь из календаря)",
  "Extension failed": "Не удалось продлить",
  "Enter a valid new return date": "Введите правильную новую дату возврата",
  "Only an active or reserved rental can be extended": "Продлить можно только активную аренду или бронь",
  "New return must be later than the current return date": "Новая дата возврата должна быть позже текущей",
  "Another booking overlaps the extension period": "На время продления машина уже забронирована",
  "An imported calendar booking overlaps the extension period": "На время продления есть бронь из календаря",
  "Contract operation failed": "Не удалось выполнить действие с договором",
  "Unauthorized": "Войдите в систему заново",
  "Forbidden": "Недостаточно прав",
  "Not found": "Не найдено",
  "No authenticated TARS session is available on the server": "На сервере нет активного входа в TARS",
  "Rental not found in tenant": "Аренда не найдена",
  "Review and apply the customer's document data before generating a contract": "Перед созданием договора проверьте и подтвердите документы клиента",
};

const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^No price tier for this vehicle \((\w+), (\d+) days?\)$/, (m) => `Для этой машины нет тарифа (${m[1].toUpperCase()}, дней: ${m[2]})`],
  [/^Contract data is incomplete: (.+)\. Review the customer documents and vehicle Mulkiya first\.$/, (m) => `Не хватает данных для договора: ${m[1]}. Сначала проверьте документы клиента и Mulkiya машины.`],
  [/^TARS contract (\S+) already exists\. Sync its PDF instead of generating a new contract\.$/, (m) => `Договор TARS ${m[1]} уже есть. Загрузите его PDF, новый договор создавать не нужно.`],
];

export function serverMessage(tr: Tr, message: string): string {
  const exact = EXACT[message];
  if (exact) return tr(message, exact);
  for (const [pattern, render] of PATTERNS) {
    const match = message.match(pattern);
    if (match) return tr(message, render(match));
  }
  return message;
}
