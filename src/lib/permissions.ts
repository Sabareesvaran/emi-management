import type { ModuleKey, PermAction, PermissionMatrix, Role, RoleDef } from "./types";

export interface ModuleDef {
  key: ModuleKey;
  label: string;
  group: string;
  href: string;
  /** Data scope per role, shown on the permissions screen */
  scope: Partial<Record<Role, string>>;
  actions: PermAction[]; // which actions are meaningful for this module
}

export const MODULES: ModuleDef[] = [
  { key: "dashboard", label: "Dashboard", group: "Overview", href: "/dashboard", actions: ["view"], scope: { Admin: "All data", Office: "Office summary", Agent: "Assigned areas" } },
  { key: "customers", label: "Customers", group: "Customer Management", href: "/customers", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All", Office: "All", Agent: "Assigned areas only" } },
  { key: "products", label: "Products", group: "Customer Management", href: "/products", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All", Office: "All" } },
  { key: "areas", label: "Areas", group: "Customer Management", href: "/areas", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All", Office: "All", Agent: "Assigned areas only" } },
  { key: "plans", label: "EMI Plans", group: "EMI Management", href: "/plans", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All", Office: "All" } },
  { key: "accounts", label: "EMI Accounts", group: "EMI Management", href: "/accounts", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All", Office: "All", Agent: "Assigned areas only" } },
  { key: "collection", label: "Payment Collection", group: "Collection Management", href: "/collection", actions: ["view", "create"], scope: { Admin: "Office collection", Office: "Office collection", Agent: "Field – assigned areas" } },
  { key: "receipts", label: "Payment Receipts", group: "Collection Management", href: "/receipts", actions: ["view", "create", "delete"], scope: { Admin: "All", Office: "All", Agent: "Own collections" } },
  { key: "agents", label: "Collection Agents", group: "Collection Management", href: "/agents", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All" } },
  { key: "approvals", label: "Collection Approval", group: "Collection Management", href: "/approvals", actions: ["view", "edit", "delete"], scope: { Admin: "All collections" } },
  { key: "overdue", label: "Overdue Accounts", group: "Collection Management", href: "/overdue", actions: ["view"], scope: { Admin: "All", Office: "All", Agent: "Assigned areas only" } },
  { key: "mycollections", label: "My Collections", group: "Collection Management", href: "/my-collections", actions: ["view"], scope: { Agent: "Own collections" } },
  { key: "users", label: "Users", group: "Administration", href: "/users", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All" } },
  { key: "roles", label: "Roles & Permissions", group: "Administration", href: "/roles", actions: ["view", "create", "edit", "delete"], scope: { Admin: "All" } },
  { key: "reports", label: "Reports", group: "Administration", href: "/reports", actions: ["view"], scope: { Admin: "All reports", Office: "Collection & sales reports" } },
  { key: "notifications", label: "Notifications", group: "Administration", href: "/notifications", actions: ["view", "create"], scope: { Admin: "All" } },
  { key: "activity", label: "Activity History", group: "Administration", href: "/activity", actions: ["view"], scope: { Admin: "All" } },
  { key: "settings", label: "Settings", group: "Administration", href: "/settings", actions: ["view", "edit"], scope: { Admin: "All" } },
];

export const NAV_GROUPS = ["Overview", "Customer Management", "EMI Management", "Collection Management", "Administration"];

const ALL: PermAction[] = ["view", "create", "edit", "delete"];

/** The three built-in roles (their id is the kind). */
export const BUILTIN_ROLES: RoleDef[] = [
  { id: "Admin", name: "Admin", kind: "Admin", description: "Full access to every page. Permissions are locked to prevent lock-out.", builtIn: true, createdAt: "2025-03-01T10:00:00" },
  { id: "Office", name: "Office User", kind: "Office", description: "Office staff: customers, products, EMI accounts and payments taken at the office.", builtIn: true, createdAt: "2025-03-01T10:00:00" },
  { id: "Agent", name: "Collection Agent", kind: "Agent", description: "Field staff: collects payments from customers in their assigned areas.", builtIn: true, createdAt: "2025-03-01T10:00:00" },
];
/** Permission row with no access to anything. */
export const noAccess = () => Object.fromEntries(MODULES.map((m) => [m.key, [] as PermAction[]])) as Record<ModuleKey, PermAction[]>;

export function defaultPerms(): PermissionMatrix {
  const admin = Object.fromEntries(MODULES.map((m) => [m.key, m.key === "mycollections" ? [] : m.actions.filter((a) => ALL.includes(a))])) as PermissionMatrix["Admin"];
  const none = Object.fromEntries(MODULES.map((m) => [m.key, [] as PermAction[]])) as PermissionMatrix["Admin"];
  return {
    Admin: admin,
    Office: {
      ...none,
      dashboard: ["view"],
      customers: ["view", "create", "edit", "delete"],
      products: ["view", "create", "edit", "delete"],
      areas: ["view", "create", "edit", "delete"], // create, edit, activate/deactivate, change agent, delete
      plans: ["view", "create", "edit", "delete"],
      accounts: ["view", "create"],
      collection: ["view", "create"],
      receipts: ["view", "create"],
      overdue: ["view"],
      reports: ["view"],
    },
    Agent: {
      ...none,
      dashboard: ["view"],
      customers: ["view"],
      areas: ["view"],
      accounts: ["view"],
      collection: ["view", "create"],
      receipts: ["view", "create"],
      overdue: ["view"],
      mycollections: ["view"],
    },
  };
}

/** Reports visible to office users (others are admin only). */
export const OFFICE_REPORTS = ["daily", "weekly", "monthly", "custom", "product", "emi", "transactions", "outstanding", "overdue"];
