# Home Appliance EMI Management System

An ERP for a home-appliance business that sells on EMI and collects instalments at the office and through
field collection agents: customers, areas, agents, products, EMI plans and accounts, payment collection,
receipts, overdue tracking, reports, notifications, users and role-based access.

Built with **Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Zustand · Recharts · lucide-react**.

**Development status:** the frontend is built first and runs on seed data stored in the browser
(`localStorage`). The backend (database, authentication, SMS / WhatsApp / email delivery) comes next and
replaces the local store – see [Backend integration](#backend-integration).

## Run it

```bash
npm install
npm run dev        # http://localhost:3000 – includes the developer tools below
# production build (developer tools are not included)
npm run build && npm start
```

## Seed users (password `demo123`)

| Role | Username | Scope |
|---|---|---|
| Admin | `admin` (Arun Prakash) | Everything |
| Office User | `office` (Lakshmi Narayanan), `deepa` | Customers, products, EMI accounts, office collection, receipts, permitted reports |
| Collection Agent | `kumar` (Areas A, B), `ravi` (Areas C, D), `murugan` (Areas E, F, G, H), `vignesh` (no areas – on leave) | Own areas, customers, field collection, own receipts |

Users created in the app get a generated temporary password, shown once to the administrator.
Passwords can be changed from the profile menu → Change password.

## Developer tools (`npm run dev` only)

Controlled by `DEV_TOOLS` in `src/lib/env.ts` (`NODE_ENV === "development"`). None of these appear in a production build.

- **Login page → Dev: quick login** – one-click login as a seed user.
- **Header → Dev: switch user** – log in as another user to check role-based access.
- **Profile menu → Dev: reset to seed data** and **Settings → Dev: seed data** – discard local changes and regenerate the seed data.

## Seed data

| Area | Primary agent |
|---|---|
| Area A – Anna Nagar, Area B – Kolathur | Kumar Selvam |
| Area C – Adyar, Area D – Thiruvanmiyur | Ravi Shankar (Area D was transferred from Murugan 60 days ago) |
| Area E – Tambaram, Area F – Chromepet | Murugan Pandian |
| Area G – Porur | Murugan Pandian (taken over from Vignesh 10 days ago) |
| Area H – Valasaravakkam | Murugan Pandian (inactive, planned area) |

Customers include Ramesh Kumar (A), Suresh Babu (B), Priya Dharshini (C) and Karthik Raja (D).
Dates are generated relative to today, so instalments are always due "today", overdue and so on.
Bump `DB_VERSION` in `src/lib/seed.ts` whenever the data shape or seed data changes; locally stored data is then regenerated.

## Key business rules

- Every customer belongs to an area; every area always has exactly one primary collection agent. The agent is
  chosen when the area is created and changed only through **Change agent** on the area page (recorded in the
  assignment history). An agent who still has areas cannot be deactivated.
- Agents see and collect only inside their own areas.
- Payments are immutable; only an Admin can reverse one, with a reason. Each payment stores the actual collector,
  mode and area at the time of collection, so history stays correct after an area changes agent.

## Main workflows

1. **New customer and EMI account:** Customers → Register customer → choose an area (the assigned agent appears
   automatically) → Save → *Create EMI account* → 5-step wizard → confirm.
2. **New area:** Areas → Create area → choose its collection agent. New customers in that area inherit the agent.
3. **Field collection (agent):** dashboard shows only the agent's areas → pick an area → due customers → collect → receipt.
4. **Office collection:** Payment Collection → search a customer → record payment → print receipt.
5. **Change an area's agent:** Areas → open an area → Change agent.
6. **Reports:** Reports → choose a report and filters → Generate → Export to Excel / Print.
7. **Access control:** Users & Roles → Roles & Permissions; the sidebar and page access update immediately.

## Project structure

```
src/
  app/                    Routes (thin client pages)
    login/                Login screen
    (app)/                Authenticated area – AppShell layout + one folder per module
  components/
    layout/AppShell.tsx   Sidebar, header, notifications, profile menu, route guard
    ui/                   UI components (Button, Card, Badge, Modal, DataTable, MultiSelect, SearchSelect, …)
    charts.tsx            Recharts wrappers
    common.tsx            Domain widgets (date filter, customer/agent cells, export buttons)
  features/<module>/      Screen components per module
  lib/
    types.ts              Domain model – the API contract
    seed.ts               Seed data (until the backend is connected)
    store.ts              Zustand store – every mutation maps to a backend endpoint
    selectors.ts          Derived business figures (outstanding, overdue, targets, stats)
    emi.ts                Configurable EMI calculation engine
    permissions.ts        Modules, navigation, default role permissions
    env.ts                DEV_TOOLS flag
    utils.ts              Dates, ₹ formatting, CSV export
```

## Backend integration

- `lib/types.ts` defines the API contract.
- Replace each mutation in `lib/store.ts` (`login`, `changePassword`, `saveCustomer`, `createAccount`, `recordPayment`,
  `changeAreaAgent`, …) with an API call. Validation messages and audit-log entries show what the server must enforce.
- Authentication: passwords are currently kept in the local store; the backend must store only password hashes and
  issue sessions/tokens.
- `lib/selectors.ts` holds the business rules (FIFO allocation of payments to instalments, overdue ageing,
  agent targets). Move these to the server or to reporting views.
- Notifications (SMS / WhatsApp / email) are recorded in the notification log; the backend sends them through the
  providers enabled in Settings.
- Backup: **Settings → Backup now** downloads a JSON export of all data (without passwords); the backend replaces this
  with scheduled server-side backups.
- Server-side rules: area mandatory for every customer; exactly one primary agent per area (never none); no deactivating
  an agent who owns areas; agents collect only inside their own areas; payments immutable, Admin-only reversal with a
  reason; idempotency token on payment submission.
