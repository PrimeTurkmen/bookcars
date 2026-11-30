# Handoff для Artem — RMA CRM, 2026-11-30

Production: `https://crm.rma.network` → `rma-vps` / `srv2077538` / `31.97.105.52`.
Код на проде = `main` после PR #7 и PR #8 (ветки `fix/rma-go-live-2026-11-30`, `fix/rma-tars-source-of-truth-2026-11-30`). Миграции применены до `0093`, неприменённых 0.
Проверка на этом коммите: 1416 тестов проходят, `tsc --noEmit` чистый, production build на сервере прошёл.
Бэкапы: `/root/rma-backups/` (`pre-go-live-20261130-105410`, `pre-tars-state-20261130-120509`, ночные `nightly-*`).

Деплой и TARS-импорт — строго по `docs/DEPLOY-HOSTINGER.md`. Правила архитектуры и решения владельца — `AGENTS.md`, раздел «RMA go-live decisions (owner, 2026-11-30)».

## Что сделано 30.11 и работает на проде

| Что | Где в коде | Состояние |
|---|---|---|
| Фактический арендатор внутри одного договора TARS (миграция `0092`) | `modules/rental-charges/actual-renter*.ts`, `core.ts`, `components/rental/ActualRenterPanel.tsx` | Работает. Штрафы и Salik привязываются по времени события к тому, у кого была машина; иначе к держателю договора. Добавление/удаление периода перепривязывает открытые начисления. |
| Карточки аренд на доске Rent | `modules/rental/deal-cards.ts`, `deal-card-rules.ts`, вызов в `scripts/run-rental-operations.ts` | Работает, сверка раз в час. На доске: Active rental 21, Closed 48. |
| Статус договора в TARS на аренде (миграция `0093`) | `modules/rental/tars-state.ts`, `components/rental/TarsStateBadge.tsx` | Работает. Красный = открыт, фиолетовый = закрыт в CRM, но не подтверждён в TARS, зелёный = TARS говорит CLOSED. |
| Закрытие в TARS для аренды, уже возвращённой в CRM | `modules/rental/tars-actions.ts` (`closeTarsContract`) | Код готов, на проде выключено флагом (см. ниже). |
| Синхронизация TARS → CRM одной командой с Mac оператора | `scripts/run-tars-sync-from-operator.sh`, `scripts/tars-otp-maildir.py` | Проверено в dry-run и боевым прогоном 30.11. В расписание не поставлено. |
| TARS-импорт больше не падает на общем телефоне и на договорах подряд на одной машине | `platform/integrations/tars/sync.ts` | Работает. Импортированные аренды сразу получают `onboarding_stage='tars'`. |
| Parkin/Parkonic убраны из интерфейса и таймера; один счёт клиенту при возврате | `ChargesBoard.tsx`, `operations-service.ts`, `deploy/rma-rental-operations.service` | Работает. |
| Ночной бэкап базы 22:30 UTC, хранение 30 дней | `deploy/rma-db-backup.{service,timer}` | Работает, первый прогон успешен. Копия только на том же диске. |
| Почта OTP от RTA | контейнер `rma-mail` | Работает через обход (см. «Риски»). |
| TARS — юридический факт: импорт пишет факты возврата, сверка CRM ↔ TARS по машине | `platform/integrations/tars/sync.ts` (`mapTarsReturn`), `modules/rental/tars-cross-reference.ts` | Работает, раз в час и после импорта. |
| Повтор запроса при обрыве соединения с TARS (только чтение) | `platform/integrations/tars/client.ts` | Работает; TARS бывает очень медленным (экспорт ~10 минут). |

## Что выключено и почему

- `TARS_AUTO_SUBMIT_ENABLED`, `TARS_AUTO_CLOSE_ENABLED` на проде не заданы. Причина не в «осторожности»: **TARS недоступен с VDS** (сервер вне ОАЭ, `tars.rta.ae` рвёт соединения). Кнопки submit/close выполняют браузер на сервере, поэтому с VDS они работать не могут. Нужен исполнитель внутри ОАЭ (Mac оператора или отдельная машина/прокси в ОАЭ).
- `RMA_OPERATIONS_NOTIFICATIONS_ENABLED=false`: автоматические WhatsApp-уведомления клиентам (напоминание о возврате, счёт при возврате, уведомление о штрафе) не отправляются. Включение требует ещё и `RMA_OPERATIONS_NOTIFICATIONS_AFTER`.
- Блокировка двигателя за просроченный штраф: только вручную, флага `--block-overdue-fines` в таймере нет.
- Salik: `configured:false`. На сервере нет файла аккаунта Salik (`SALIK_ACCOUNTS_PATH` или `scripts/.salik-accounts.json`). Нужен логин портала Salik от RMA.

## Что осталось сделать (по приоритету)

1. **Открытие и закрытие договора TARS из CRM.** Владелец хочет работать с клиентом вживую, без dry-run. Блокер — исполнитель в ОАЭ (см. выше). Реальная заявка (submit) системой ещё ни разу не отправлялась; закрытие `2026-11-01-01` (K 86213) 30.11 сделано через форму TARS вручную.
2. **Сверка «аренда CRM ↔ договор TARS» — сделана кодом, осталось внести цены.** Правило владельца: TARS — юридический факт. `crossReferenceTarsRentals()` (`modules/rental/tars-cross-reference.ts`) раз в час и после каждого импорта вливает аренду, существующую только в CRM, в активный договор TARS по той же машине (оплаты, начисления, документы переносятся; клиент CRM становится фактическим арендатором, если он не держатель договора; строка CRM отменяется) и выравнивает статус машины `on_rent`/`available` по активным арендам. Если кандидатов больше одного с любой стороны — ничего не сливает, а пишет машину в `ambiguousVehicles` в журнале `rma-rental-operations`. Импорт TARS теперь пишет дату возврата, пробег и топливо из формы закрытия TARS. Осталось вручную: у активных аренд из TARS `total = 0` и `daily_rate = 0` (TARS не отдаёт деньги); DXB L 11911 — машина `sold`, а аренда от 09.10 без договора TARS всё ещё `active`.
3. **Второй водитель в договоре TARS.** В коде нет вообще (ни поля, ни шага в `scripts/tars-prepare.ts`). Нужны: данные второго водителя на аренде, проверенные документы, шаг добавления водителя в форме TARS.
4. **Поиск договора в TARS по номеру с дефисами.** `rentals/100?q=2026-11-01-01` возвращает пусто (по номеру машины находит), поэтому `findRental` в `scripts/tars-close.ts` для таких номеров падает. Искать по plate/VIN и фильтровать по `documentNumber`.
5. **12 штрафов RTA каждый час отклоняются** («No rental covers this vehicle…»). Не разобрано, какие машины и даты; вероятно, штрафы вне периодов аренд.
6. **PDF закрытого договора** `2026-11-01-01` в карточку аренды не подтянут. Дата возврата в CRM 27.11, в TARS 30.11 (момент закрытия) — оставлено как есть по аренде, владелец не просил менять.
7. Поставить `run-tars-sync-from-operator.sh` в расписание на машине в ОАЭ.
8. Удалённая в CRM машина, которая есть в TARS, возвращается следующим импортом (нет «надгробия»).

## Риски на проде

- **Почта RTA идёт без TLS.** С 27.11 13:26 UTC `mail2.rta.ae` рвал каждое STARTTLS-соединение с `mail.rma.network`, OTP не доходили (ящик при этом рабочий, Gmail доставляет). Обход в контейнере `rma-mail`: `smtpd_discard_ehlo_keyword_address_maps = cidr:/etc/postfix/rta_discard_ehlo.cidr` (`213.42.51.0/24 starttls`), копия конфига `/etc/postfix/main.cf.pre-rta-workaround-20261130`. Настройка постоянная: `/opt/rma-crm/mail/config/postfix-main.cf` + `rta_discard_ehlo.cidr` (docker-mailserver применяет их при старте). Решение владельца 30.11: TLS для RTA не чинить, оставить так. Причина разрыва не доказана (гипотеза — ECDSA-сертификат на новой цепочке Let's Encrypt YE2 → Root YE).
- Бэкап только на диске сервера, внешней копии нет.
- В рабочей копии на Mac оператора лежит незакоммиченный `backend/babel.config.js` — не относится к RMA, не трогать.

## Как проверить после любого изменения

```bash
cd rma && npx tsc --noEmit && npx vitest run && npm run build
ssh rma-vps 'systemctl is-active rma-crm; systemctl list-timers --no-pager | grep rma'
ssh rma-vps 'journalctl -u rma-rental-operations.service --no-pager -n 12'
curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' https://crm.rma.network/   # 307 → /login
```

## Доступы, которые не лежат в репозитории

- Логин/пароль TARS: `rma/.env.local` на Mac оператора (`TARS_USERNAME`, `TARS_PASSWORD`), в git не попадает.
- Секреты прода: в systemd-юните `rma-crm` и `/etc/rma-crm-notify.env` на сервере; запуск скриптов с ними — `python3 scripts/with-rma-service-env.py <команда>`.
- OTP TARS приходит на `ruslan@rma.network`; ящик лежит на этом же сервере, код читает `scripts/tars-otp-maildir.py`.
- TARS открывается только из ОАЭ: вход, экспорт, открытие и закрытие договоров — с машины в ОАЭ, не с VDS.
