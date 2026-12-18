import type { Tr } from "@/platform/i18n/client";

/**
 * Server modules for customers, documents and booking proposals answer in English
 * (their text is asserted by tests and reused by scripts). The customer screens show
 * those answers through this table, so Russian staff read them in Russian.
 */
const EXACT: Record<string, string> = {
  "Review the customer's documents first.": "Сначала проверьте документы клиента.",
  "Add the driving licence expiry date.": "Укажите срок действия водительских прав.",
  "Add an Emirates ID or passport valid until the return date.": "Нужен Emirates ID или паспорт, действующий до даты возврата.",
  "No WhatsApp messages from this customer's phone in the last 21 days.": "За последние 21 день с телефона клиента нет сообщений в WhatsApp.",
  "The customer did not name a car.": "Клиент не назвал машину.",
  "Dates are incomplete, so availability was not checked.": "Даты указаны не полностью, занятость машин не проверялась.",
  "Every matching car is booked for these dates.": "Все подходящие машины заняты на эти даты.",
  "Type DELETE to confirm": "Введите DELETE для подтверждения",
  "Customer not found": "Клиент не найден",
  "This customer has linked CRM history and cannot be deleted": "У клиента есть история в CRM, удалить его нельзя",
  "Enter the customer’s name.": "Введите имя клиента.",
  "This customer no longer exists. Return to the customer directory and try again.": "Этого клиента больше нет. Вернитесь к списку клиентов и повторите.",
  "Customer document not found": "Документ клиента не найден",
  "Run document recognition before applying its data": "Сначала запустите распознавание документа",
  "Vehicle Mulkiya document not found": "Mulkiya машины не найдена",
  "Vehicle not found": "Машина не найдена",
  "Rental not found": "Аренда не найдена",
  "Rental contract must be a PDF": "Договор аренды должен быть в PDF",
  "A contract is already attached to this rental": "К этой аренде уже прикреплён договор",
  "Enter a valid odometer reading for a rental inspection photo": "Укажите правильный пробег для фото осмотра",
  "WhatsApp document not found for this customer": "Документ из WhatsApp для этого клиента не найден",
  "WhatsApp document is empty or larger than 10 MB": "Документ из WhatsApp пустой или больше 10 МБ",
  "Document recognition returned invalid data": "Распознавание вернуло неверные данные",
  "Unauthorized": "Нет доступа",
};

const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string]> = [
  [/^Driving licence expires before the rental ends \((.+)\)\.$/, (m) => `Водительские права истекают раньше конца аренды (${m[1]}).`],
  [/^No car in the fleet matches "(.+)"\.$/, (m) => `В автопарке нет машины «${m[1]}».`],
];

export function localizeKnown(tr: Tr, message: string): string {
  const exact = EXACT[message];
  if (exact) return tr(message, exact);
  for (const [pattern, ru] of PATTERNS) {
    const match = message.match(pattern);
    if (match) return tr(message, ru(match));
  }
  return message;
}
