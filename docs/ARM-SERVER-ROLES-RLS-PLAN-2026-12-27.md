# ARM: роли, RLS и шеринг — честный статус и безопасный план (27.12.2026)

Статус: **не применено** (нет доступа к живому Supabase-проекту и credentials в этой среде).
Документ фиксирует: что уже работает без серверных изменений, что именно является внешним
блокером и какой безопасный контур можно развернуть вручную, когда появится доступ к проекту.

## 1. Что уже есть в репозитории (работает без новой миграции)

- **Синхронизация ключей**: таблица `user_kv` (`supabase/migrations/20260818_user_kv.sql`,
  дельта-RPC `20261220_user_kv_delta_sync.sql`) + `src/core/cloud-kv.ts`. Все ключи `he_arm_*`
  синхронизируются как обычные ключи; health-ключи (39 ключей из `ARM_HEALTH_STORAGE_KEYS`)
  исключаются из облака без локального согласия `he_arm_consent_v1='1'`.
- **Пространства и роли (не ARM-специфичные)**: `src/core/space-tokens.ts` — токены пространств
  `tk_*` с ролями `coach | athlete`, инвайты `BBA1…`, хранение в `he_coach_space_tokens`
  (`docs/COACH-MULTIDEVICE-2026-11.md`). Это клиентская модель «одно пространство — один
  sync-токен»; серверных ролей и ARM-клубов она не добавляет.
- **Локальный контур ARM (сделано в волне 27.12.2026, вечер):**
  - `arm-sync-merge.engine.ts` — детерминированный entity-level merge (LWW по ISO-времени,
    tie-break по `deviceId`/payload, tombstone-семантика, health-consent гейт, proto-scrub, капы).
  - `arm-backup-merge.engine.ts` — практическое применение в локальном контуре: бэкап-файл
    `arm-backup` раскладывается на 6 видов сущностей (`plan`, `variant`, `annotation`, `checkin`,
    `pain_decision`, `force_profile`) и сливается с текущим Storage; по умолчанию предпросмотр,
    запись — только по явной команде с откатом при ошибке Storage. UI — карточка «Слияние с другим
    устройством по сущностям (LWW)» в `ArmBackupRestoreCard` (`arm-v3-tools.tsx`, proTab `backup`).
  - Шеринг файлами без сервера: бэкап JSON, отчёт тренера MD, воркспейс JSON, план JPEG/JSON/CSV/ICS/
    print/MD, календарь ICS, экспорт профиля силы CSV/JSON, коуч-воркспейс (локально, несколько
    атлетов). Всё офлайн, APK-safe через `src/core/apk-share.ts`.

## 2. Чего нет и почему это внешний блокер

- Нет ARM-клубов/составов/ролей на сервере (`owner / coach / athlete / viewer`), нет ARM-таблиц и
  edge-функций проверки ролей, нет приглашений в клуб с серверной валидацией.
- Нет доступа к Supabase-проекту из этой среды: `.env*` редактировать запрещено, `supabase db push`
  недоступен (в `docs/AGENTS-MEMORY.md` зафиксировано, что push с этой машины падает; миграции
  применяются вручную через SQL Editor или `npx supabase@2.117.0 db query --linked --project-ref …`).
- Любая «заглушка» ролей на клиенте (localStorage-флаг «я тренер») не является защитой: RLS должен
  проверяться на сервере. Поэтому клиентских заглушек ролей не добавляли.

## 3. Безопасный контур для ручного развёртывания (ЧЕРНОВИК, не применять без ревью)

> Внимание: SQL ниже **не проверен на живом проекте** (нет доступа). Он не добавлен в
> `supabase/migrations/`, чтобы не сработал автоматически при следующем `db push`. Перед
> применением: ревью безопасности, проверка на тестовом проекте, затем применение вручную.

Модель: одна таблица членства `arm_club_members` (клуб + sync-токен участника + роль) и таблица
приглашений `arm_club_invites` (одноразовый код, TTL). Доступ к данным остаётся в `user_kv`:
участник читает только свои строки `user_kv`, а «клубный» обмен идёт через серверную функцию,
которая проверяет членство и роль (без прямого RLS-доступа к чужим `user_kv`).

```sql
-- ЧЕРНОВИК (не применён). Требует ревью и проверки на тестовом проекте.
create table if not exists arm_club_members (
  club_id text not null,
  member_token text not null,          -- sync-токен участника (tk_...), как id в user_kv
  role text not null check (role in ('owner', 'coach', 'athlete', 'viewer')),
  display_name text not null default '',
  joined_at timestamptz not null default now(),
  primary key (club_id, member_token)
);

create table if not exists arm_club_invites (
  code text primary key,               -- одноразовый инвайт-код (генерируется сервером)
  club_id text not null,
  role text not null check (role in ('coach', 'athlete', 'viewer')),
  created_by_token text not null,
  expires_at timestamptz not null,
  used_by_token text
);

alter table arm_club_members enable row level security;
alter table arm_club_invites enable row level security;

-- Участник видит только свои членства; запись — только через security definer RPC.
drop policy if exists "arm_club_members_self_read" on arm_club_members;
create policy "arm_club_members_self_read" on arm_club_members for select
  using (member_token = coalesce(current_setting('request.headers', true)::jsonb->>'x-user-token', ''));

-- Инвайты не читаются напрямую (только через RPC активации).
-- Ниже — пример RPC активации инвайта; проверка владельца клуба для создания инвайта опущена
-- до ревью (нужна отдельная функция create_arm_club_invite с проверкой role='owner').
create or replace function arm_club_accept_invite(p_token text, p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite arm_club_invites%rowtype;
begin
  if p_token is null or length(p_token) < 8 or p_token !~ '^tk_' then
    raise exception 'invalid token';
  end if;
  select * into v_invite from arm_club_invites where code = p_code for update;
  if not found or v_invite.used_by_token is not null or v_invite.expires_at < now() then
    raise exception 'invite is invalid or expired';
  end if;
  insert into arm_club_members(club_id, member_token, role)
  values (v_invite.club_id, p_token, v_invite.role)
  on conflict (club_id, member_token) do update set role = excluded.role;
  update arm_club_invites set used_by_token = p_token where code = p_code;
  return v_invite.club_id;
end;
$$;

revoke all on function arm_club_accept_invite(text, text) from public;
grant execute on function arm_club_accept_invite(text, text) to anon, authenticated;
```

### Порядок ручного развёртывания (когда появится доступ)

1. Ревью SQL (роли/инвайты/RPC), проверка на тестовом проекте; отдельно — функция создания
   инвайта с проверкой `role='owner'` и функция `arm_club_members_list` только для участников клуба.
2. Применить вручную: `npx supabase@2.117.0 db query --linked --project-ref <ref> --file <sql>` либо
   SQL Editor в дашборде.
3. Только после этого добавлять клиентский UI клубов/ролей (сейчас его нет, и он не может быть
   «включён» без сервера).
4. Проверить: чужой токен не читает `arm_club_members`; просроченный/использованный инвайт
   отклоняется; RLS не отдаёт чужие строки `user_kv` (существующий контур `kv_self_all`).

## 4. Что это значит для пользователя сейчас

- Локально: обмен планами/бэкапами/отчётами между устройствами и людьми работает через файлы
  (JSON-бэкап + entity-слияние, отчёт MD, CSV/ICS/print) и общий `cloud-kv` после входа в аккаунт.
- Клубы/роли на сервере и ARM-специфичные RLS-политики — **не реализованы** (внешний блокер, нет
  доступа к проекту). См. также `docs/ARM-PLANNER-TOP-TIER-ROADMAP-2026-12-26.md` §9 (P2-2).
