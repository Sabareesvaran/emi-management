/* Domain model. These shapes mirror what a future backend API would return,
   so the local store can be swapped for API calls when the backend is built. */

/** The three built-in kinds of user. A role "works like" one of them: the kind decides what data the
    user sees and how collection works (agents: own areas, field collection). Page access comes from the role's permissions. */
export type Role = "Admin" | "Office" | "Agent";
export const ROLE_LABEL: Record<Role, string> = { Admin: "Admin", Office: "Office User", Agent: "Collection Agent" };
export const KIND_LABEL: Record<Role, string> = { Admin: "Administrator", Office: "Office", Agent: "Collection agent" };

/** A role users are given. Built-in roles use the kind as their id ("Admin", "Office", "Agent"). */
export interface RoleDef {
  id: string;
  name: string;
  kind: Role;
  description: string;
  builtIn?: boolean;
  createdAt: string;
}

export type Status = "Active" | "Inactive";
export type Frequency = "Weekly" | "Monthly" | "Custom";
/** FIXED_AMOUNT: custom plan only – the interest is entered in rupees for that one account. */
export type InterestMethod = "FLAT_TOTAL" | "FLAT_ANNUAL" | "FLAT_PER_EMI" | "REDUCING" | "NONE" | "FIXED_AMOUNT";
export type PaymentMethod = "Cash" | "UPI" | "Bank Transfer" | "Other";
export type CollectionMode = "Office" | "Field";
/** Built-in categories plus any the users add (see productCategories in selectors). */
export type ProductCategory = string;
export const BASE_CATEGORIES = [
  "Refrigerator", "Washing Machine", "Television", "Air Conditioner", "Water Purifier", "Kitchen Appliances", "Other Electronics",
];

export interface User {
  id: string;
  name: string;
  username: string;
  role: Role; // the kind of user (from the role's "works like")
  roleId?: string; // the role (RoleDef id); built-in users may leave it empty = role
  mobile: string;
  email: string;
  status: Status;
  agentId?: string; // for collection agents
  createdAt: string;
  lastLogin?: string;
  password?: string; // kept locally until the backend handles authentication; seeded users use SEED_PASSWORD
  mustChangePassword?: boolean;
  photo?: string; // data URL, optional
  /** ID proofs (optional, up to 3) – images stored separately (lib/files.ts) */
  proofs?: CustomerProof[];
  /** set when the user is deleted: they cannot log in and are hidden from lists; their name stays on past records */
  deletedAt?: string;
}

export interface Agent {
  id: string;
  userId: string;
  name: string;
  mobile: string;
  address: string;
  joinDate: string;
  status: Status;
}

export interface Area {
  id: string;
  code: string;
  name: string;
  description: string;
  notes: string;
  agentId: string; // the area's collection agent – mandatory, every area always has exactly one
  status: Status;
  createdAt: string;
}

export interface AssignmentRecord {
  id: string;
  areaId: string;
  fromAgentId: string | null; // null only for the first assignment, when the area is created
  toAgentId: string;
  effectiveDate: string;
  changedBy: string; // userId
  changedAt: string;
  reason: string;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  altMobile: string;
  email: string;
  /* KYC – optional; Aadhaar is shown masked (last 4 digits) everywhere except the edit form */
  aadhaar: string; // 12 digits, no spaces
  pan: string; // 10 characters, upper case, e.g. ABCDE1234F
  /* address, entered as separate parts */
  doorNo: string;
  street: string;
  landmark: string;
  town: string; // village or town name
  taluk: string;
  district: string;
  pincode: string; // optional, 6 digits
  /** Full address on one line – always generated from the parts above (formatAddress); never edited directly. */
  address: string;
  areaId: string;
  photo?: string; // data URL
  /** ID / address proofs (up to 3). The image itself is stored separately (lib/files.ts) under fileId. */
  proofs?: CustomerProof[];
  status: Status;
  createdAt: string;
  createdBy: string;
}

export const PROOF_TYPES = ["Aadhaar card", "PAN card", "Voter ID", "Ration card", "Driving licence", "Bank passbook", "Other"] as const;
export interface CustomerProof {
  fileId: string;
  type: string; // one of PROOF_TYPES
  size: number; // bytes after compression
  uploadedAt: string;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  category: ProductCategory;
  brand: string;
  model: string;
  description: string;
  purchasePrice: number;
  sellingPrice: number;
  stock: number;
  status: Status;
  image?: string;
  createdAt: string;
}

export interface EmiPlan {
  id: string;
  name: string;
  rate: number;
  method: InterestMethod;
  frequency: Frequency;
  n: number; // number of instalments
  customDays: number; // interval for Custom frequency
  minDownPct: number;
  lateFeeType: "None" | "Fixed" | "Percent";
  lateFee: number;
  graceDays: number;
  isCustom: boolean; // rate/tenure editable at account creation
  status: Status;
  description: string;
  createdAt: string;
}

export interface Instalment {
  no: number;
  due: string;
  amount: number;
  principal: number;
  interest: number;
}

export interface EmiAccount {
  id: string;
  customerId: string;
  productId: string;
  planId: string;
  price: number;
  down: number;
  principal: number;
  rate: number;
  method: InterestMethod;
  frequency: Frequency;
  customDays: number;
  n: number;
  inst: number;
  interest: number;
  total: number;
  startDate: string;
  schedule: Instalment[];
  status: "Active" | "Cancelled";
  cancelReason?: string;
  /** set when the EMI is closed early: pre-closed by a full settlement, or cancelled (return / other reason) */
  closure?: AccountClosure;
  createdAt: string;
  createdBy: string;
}

export interface AccountClosure {
  type: "Preclosed" | "Cancelled";
  at: string;
  by: string; // userId
  reason: string; // discount reason (pre-closure) or cancellation reason
  discount: number; // pre-closure discount, 0 otherwise
  writtenOff?: number; // balance left unpaid when cancelled
  paymentId?: string; // the settlement payment (pre-closure)
}

export interface Payment {
  id: string;
  receiptNo: string;
  accountId: string;
  amount: number;
  method: PaymentMethod;
  reference: string;
  remarks: string;
  collectorId: string; // userId of the actual collector
  mode: CollectionMode;
  areaId: string; // area at the time of collection (history safe)
  at: string; // datetime
  status: "Completed" | "Reversed";
  /** Reversed = no longer counted. kind: reversed by the admin, rejected at approval, or cancelled after a report. */
  reversal?: { by: string; at: string; reason: string; kind?: "Reversed" | "Rejected" | "Cancelled" };
  /** Every new collection waits for approval (end-of-day tally). Older records without it count as approved. */
  approval?: { status: "Pending" | "Approved" | "Rejected"; by?: string; at?: string; reason?: string };
  /** A wrong entry flagged by the collector or the office; the approver cancels it, deletes it or dismisses the report. */
  report?: { by: string; at: string; reason: string; outcome?: "Cancelled" | "Dismissed"; outcomeBy?: string; outcomeAt?: string; note?: string };
}

export interface Activity {
  id: string;
  at: string;
  userId: string;
  action: string;
  category: "Customer" | "Product" | "Area" | "Assignment" | "EMI" | "Payment" | "User" | "Auth" | "Settings" | "Plan";
  record: string;
  link?: string;
  prev?: string;
  next?: string;
}

export interface Notification {
  id: string;
  at: string;
  type:
    | "Upcoming EMI" | "EMI Overdue" | "New Customer" | "New EMI Account"
    | "Payment Received" | "Assignment Updated" | "Target Reminder" | "Password Reset Request"
    | "Message" | "Overdue Reminder" | "Daily Summary"
    | "Collection Rejected" | "Collection Reported" | "Collection Cancelled" | "Report Dismissed";
  channel: "Email" | "In-app"; // SMS / WhatsApp to customers are not part of the app for now
  recipient: string;
  recipientUserId?: string; // for in-app notifications
  /** who sent it (admin-initiated messages and reminders); empty = sent by the app automatically */
  sentBy?: string;
  message: string;
  status: "Sent" | "Delivered" | "Failed" | "Pending" | "Read" | "Unread";
  link?: string;
}

export interface LoginRecord {
  id: string;
  userId: string;
  at: string;
  event: "Login" | "Logout" | "Failed login";
  device: string;
  ip: string;
}

export type ModuleKey =
  | "dashboard" | "customers" | "products" | "areas" | "plans" | "accounts"
  | "collection" | "receipts" | "agents" | "overdue" | "users" | "reports" | "notifications"
  | "activity" | "settings" | "mycollections" | "roles" | "approvals";
export type PermAction = "view" | "create" | "edit" | "delete";
/** Permissions per role id (built-in: "Admin" | "Office" | "Agent", custom: "R001" …). */
export type PermissionMatrix = Record<string, Record<ModuleKey, PermAction[]>>;

export interface Settings {
  company: {
    name: string; tagline: string; logoText: string; logo?: string; phone: string; email: string;
    website: string; address: string; gstin: string;
  };
  receipt: { prefix: string; footer: string; showOutstanding: boolean; showCollector: boolean; copies: number };
  emi: { defaultPlanId: string; graceDays: number; minDownPct: number; roundTo: number };
  paymentMethods: Record<PaymentMethod, boolean>;
  assignment: { allowMultipleAreas: boolean; notifyAgentOnChange: boolean };
  security: { minPasswordLength: number; sessionTimeoutMin: number; lockAfterFailed: number; twoFactor: boolean };
  notifications: { channelEmail: boolean; agentDailyTarget: boolean };
  backup: { auto: boolean; frequency: "Daily" | "Weekly"; lastBackup: string; retainDays: number };
}

export interface DB {
  version: number;
  /** small in-place upgrades applied to saved data without resetting it (see DATA_PATCHES in store.ts) */
  patch?: number;
  seededOn: string;
  settings: Settings;
  users: User[];
  agents: Agent[];
  areas: Area[];
  assignments: AssignmentRecord[];
  customers: Customer[];
  products: Product[];
  /** product categories added by users ("Other" in the product form) */
  productCategories?: string[];
  plans: EmiPlan[];
  accounts: EmiAccount[];
  payments: Payment[];
  activities: Activity[];
  notifications: Notification[];
  logins: LoginRecord[];
  roles: RoleDef[];
  perms: PermissionMatrix;
  counters: Record<string, number>;
}
