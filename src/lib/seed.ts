/* Seed data used until the backend is connected. Deterministic; all dates are generated
   relative to "today" so the data always looks current. Relationships:
     Area A, B → Kumar     Area C, D → Ravi
     Area E, F → Murugan  Area G, H → Murugan (G taken over from Vignesh)
   Every area always has a collection agent. */
import { calcEMI } from "./emi";
import { BUILTIN_ROLES, defaultPerms } from "./permissions";
import type {
  Activity, Agent, Area, AssignmentRecord, Customer, DB, EmiAccount, EmiPlan, LoginRecord,
  Notification, Payment, PaymentMethod, Product, User,
} from "./types";
import { aadhaarCheckDigit, addDays, addMonths, dtISO, formatAddress, money, nowISO, pad, rng, today } from "./utils";

export const DB_VERSION = 11; // bump whenever the data shape or seed data changes – locally stored data is regenerated

export function createSeed(): DB {
  const T = today();
  const R = rng(20261214);
  const now = new Date();

  /* ---------------- Users & agents ---------------- */
  const users: User[] = [
    { id: "U001", name: "Arun Prakash", username: "admin", role: "Admin", mobile: "9840012345", email: "arun.prakash@wincarehome.example", status: "Active", createdAt: "2025-03-01T10:00:00" },
    { id: "U002", name: "Lakshmi Narayanan", username: "office", role: "Office", mobile: "9841023456", email: "lakshmi.n@wincarehome.example", status: "Active", createdAt: "2025-03-05T10:00:00" },
    { id: "U003", name: "Deepa Venkatesh", username: "deepa", role: "Office", mobile: "9841034567", email: "deepa.v@wincarehome.example", status: "Active", createdAt: "2025-07-12T10:00:00" },
    { id: "U004", name: "Kumar Selvam", username: "kumar", role: "Agent", agentId: "AG001", mobile: "9884045678", email: "", status: "Active", createdAt: "2025-03-20T10:00:00" },
    { id: "U005", name: "Ravi Shankar", username: "ravi", role: "Agent", agentId: "AG002", mobile: "9884056789", email: "", status: "Active", createdAt: "2025-05-10T10:00:00" },
    { id: "U006", name: "Murugan Pandian", username: "murugan", role: "Agent", agentId: "AG003", mobile: "9884067890", email: "", status: "Active", createdAt: "2025-06-01T10:00:00" },
    { id: "U007", name: "Vignesh Babu", username: "vignesh", role: "Agent", agentId: "AG004", mobile: "9884078901", email: "", status: "Active", createdAt: "2026-01-05T10:00:00" },
    { id: "U008", name: "Meena Kumari", username: "meena", role: "Office", mobile: "9841089012", email: "meena.k@wincarehome.example", status: "Inactive", createdAt: "2025-04-02T10:00:00" },
  ];
  const agents: Agent[] = [
    { id: "AG001", userId: "U004", name: "Kumar Selvam", mobile: "9884045678", address: "12, Adivaram Main Road, Palani, Dindigul – 624601", joinDate: "2025-03-20", status: "Active" },
    { id: "AG002", userId: "U005", name: "Ravi Shankar", mobile: "9884056789", address: "45, Dharapuram Road, Palani, Dindigul – 624601", joinDate: "2025-05-10", status: "Active" },
    { id: "AG003", userId: "U006", name: "Murugan Pandian", mobile: "9884067890", address: "8, Kalpana Road, Udumalaipettai, Tiruppur – 642126", joinDate: "2025-06-01", status: "Active" },
    { id: "AG004", userId: "U007", name: "Vignesh Babu", mobile: "9884078901", address: "21, Palani Road, Udumalaipettai, Tiruppur – 642126", joinDate: "2026-01-05", status: "Active" },
  ];

  /* ---------------- Areas & assignment history ---------------- */
  const areas: Area[] = [
    { id: "AR001", code: "A-PLN", name: "Area A – Palani Town", description: "Adivaram, Giri Veedhi, Thiru Avinankudi, Gandhi Road", notes: "", agentId: "AG001", status: "Active", createdAt: "2025-04-01T09:00:00" },
    { id: "AR002", code: "B-AYK", name: "Area B – Ayakudi", description: "Ayakudi, Pappampatti, Kalikkanaickenpatti", notes: "", agentId: "AG001", status: "Active", createdAt: "2025-04-01T09:05:00" },
    { id: "AR003", code: "C-NKP", name: "Area C – Neikkarapatti", description: "Neikkarapatti, Balasamudram, Periyanayakipuram", notes: "", agentId: "AG002", status: "Active", createdAt: "2025-05-15T09:00:00" },
    { id: "AR004", code: "D-ODC", name: "Area D – Oddanchatram", description: "Oddanchatram, Virupatchi, Chatrapatti", notes: "Transferred from Murugan to Ravi", agentId: "AG002", status: "Active", createdAt: "2025-06-10T09:00:00" },
    { id: "AR005", code: "E-UDT", name: "Area E – Udumalpet Town", description: "Udumalaipettai town, Gandhinagar, Dharapuram Road", notes: "", agentId: "AG003", status: "Active", createdAt: "2025-06-10T09:10:00" },
    { id: "AR006", code: "F-MDK", name: "Area F – Madathukulam", description: "Madathukulam, Kaniyur, Kaduthur", notes: "", agentId: "AG003", status: "Active", createdAt: "2025-08-01T09:00:00" },
    { id: "AR007", code: "G-DLI", name: "Area G – Dhali", description: "Dhali, Kurichikottai, Thirumoorthy Nagar", notes: "Taken over by Murugan while Vignesh is on leave", agentId: "AG003", status: "Active", createdAt: addDays(T, -50) + "T11:00:00" },
    { id: "AR008", code: "H-GDM", name: "Area H – Gudimangalam", description: "Gudimangalam, Pethappampatti", notes: "Planned area – not yet operational", agentId: "AG003", status: "Inactive", createdAt: addDays(T, -12) + "T15:30:00" },
  ];
  const assignments: AssignmentRecord[] = [
    { id: "AS001", areaId: "AR001", fromAgentId: null, toAgentId: "AG001", effectiveDate: "2025-04-01", changedBy: "U001", changedAt: "2025-04-01T09:30:00", reason: "Initial assignment" },
    { id: "AS002", areaId: "AR002", fromAgentId: null, toAgentId: "AG001", effectiveDate: "2025-04-01", changedBy: "U001", changedAt: "2025-04-01T09:31:00", reason: "Initial assignment" },
    { id: "AS003", areaId: "AR003", fromAgentId: null, toAgentId: "AG002", effectiveDate: "2025-05-15", changedBy: "U001", changedAt: "2025-05-15T10:00:00", reason: "Initial assignment" },
    { id: "AS004", areaId: "AR004", fromAgentId: null, toAgentId: "AG003", effectiveDate: "2025-06-10", changedBy: "U001", changedAt: "2025-06-10T10:00:00", reason: "Initial assignment" },
    { id: "AS005", areaId: "AR005", fromAgentId: null, toAgentId: "AG003", effectiveDate: "2025-06-10", changedBy: "U001", changedAt: "2025-06-10T10:02:00", reason: "Initial assignment" },
    { id: "AS006", areaId: "AR006", fromAgentId: null, toAgentId: "AG003", effectiveDate: "2025-08-01", changedBy: "U001", changedAt: "2025-08-01T10:00:00", reason: "Initial assignment" },
    { id: "AS007", areaId: "AR007", fromAgentId: null, toAgentId: "AG004", effectiveDate: addDays(T, -45), changedBy: "U001", changedAt: addDays(T, -46) + "T17:20:00", reason: "New area launched" },
    { id: "AS008", areaId: "AR004", fromAgentId: "AG003", toAgentId: "AG002", effectiveDate: addDays(T, -60), changedBy: "U001", changedAt: addDays(T, -61) + "T16:45:00", reason: "Workload balancing – Murugan to focus on the Udumalpet side" },
    { id: "AS009", areaId: "AR007", fromAgentId: "AG004", toAgentId: "AG003", effectiveDate: addDays(T, -10), changedBy: "U001", changedAt: addDays(T, -10) + "T09:15:00", reason: "Vignesh on long leave – Murugan takes over Dhali" },
    { id: "AS010", areaId: "AR008", fromAgentId: null, toAgentId: "AG003", effectiveDate: addDays(T, -12), changedBy: "U001", changedAt: addDays(T, -12) + "T15:35:00", reason: "Assigned at area creation" },
  ];
  const agentAt = (areaId: string, date: string): string | null => {
    const recs = assignments.filter((a) => a.areaId === areaId && a.effectiveDate <= date).sort((a, b) => (a.effectiveDate < b.effectiveDate ? -1 : 1));
    return recs.length ? recs[recs.length - 1].toAgentId : null;
  };

  /* ---------------- Products ---------------- */
  const P = (id: string, name: string, code: string, category: Product["category"], brand: string, model: string, pp: number, sp: number, stock: number, description: string, status: Product["status"] = "Active"): Product =>
    ({ id, name, code, category, brand, model, purchasePrice: pp, sellingPrice: sp, stock, description, status, createdAt: "2025-03-10T11:00:00" });
  const products: Product[] = [
    P("P001", "LG 260L Frost Free Double Door Refrigerator", "REF-LG-260", "Refrigerator", "LG", "GL-S292RPZX", 24500, 28990, 12, "Smart inverter compressor, 3 star energy rating."),
    P("P002", "Samsung 192L Direct Cool Single Door Refrigerator", "REF-SS-192", "Refrigerator", "Samsung", "RR20C1723", 13200, 15490, 18, "Digital inverter, base stand drawer."),
    P("P003", "Whirlpool 7kg Fully Automatic Top Load Washing Machine", "WM-WP-7TL", "Washing Machine", "Whirlpool", "WHITEMAGIC 7.0", 14800, 17990, 9, "6th Sense technology, hard water wash."),
    P("P004", "IFB 8kg Front Load Washing Machine", "WM-IFB-8FL", "Washing Machine", "IFB", "Senator WXS 8014", 27500, 32990, 5, "Steam wash, inbuilt heater, 1400 RPM."),
    P("P005", "Sony Bravia 43\" 4K Ultra HD Smart LED TV", "TV-SNY-43", "Television", "Sony", "KD-43X64L", 38900, 45990, 7, "Google TV, Dolby Audio, X1 4K processor."),
    P("P006", "Samsung 32\" HD Ready Smart LED TV", "TV-SS-32", "Television", "Samsung", "UA32T4380", 11800, 13990, 20, "Tizen OS, PurColor, HDR."),
    P("P007", "Voltas 1.5 Ton 3 Star Inverter Split AC", "AC-VOL-15", "Air Conditioner", "Voltas", "183V Vectra", 29500, 34990, 6, "Copper condenser, 4-in-1 adjustable mode."),
    P("P008", "Daikin 1 Ton 5 Star Inverter Split AC", "AC-DAI-10", "Air Conditioner", "Daikin", "FTKF35", 33500, 38990, 4, "PM 2.5 filter, coanda airflow."),
    P("P009", "Kent Grand Plus RO + UV + UF Water Purifier", "WP-KNT-GP", "Water Purifier", "Kent", "Grand Plus 9L", 13900, 16990, 15, "Mineral RO technology, 9 litre storage."),
    P("P010", "Prestige Iris 750W Mixer Grinder", "KA-PRS-750", "Kitchen Appliances", "Prestige", "Iris 750", 3200, 4290, 30, "3 jars + juicer jar."),
    P("P011", "Butterfly Smart 3-Burner Glass Top Gas Stove", "KA-BTF-3B", "Kitchen Appliances", "Butterfly", "Smart 3B", 5400, 6990, 14, "Toughened glass, brass burners."),
    P("P012", "Bajaj Frore 1200mm Ceiling Fan", "OE-BJ-CF", "Other Electronics", "Bajaj", "Frore 1200", 1900, 2690, 40, "High air delivery, 5 year warranty."),
    P("P013", "Godrej 30L Convection Microwave Oven", "KA-GDJ-30", "Kitchen Appliances", "Godrej", "GME 730", 11200, 13490, 0, "Discontinued model.", "Inactive"),
  ];

  /* ---------------- EMI plans ---------------- */
  const plan = (p: Omit<EmiPlan, "createdAt" | "lateFeeType" | "lateFee" | "graceDays" | "status" | "isCustom" | "customDays"> & Partial<EmiPlan>): EmiPlan =>
    ({ lateFeeType: "None", lateFee: 0, graceDays: 3, status: "Active", isCustom: false, customDays: 15, createdAt: "2025-03-15T10:00:00", ...p });
  // every plan is collected once in 14 days (same weekday each time); interest is a flat % of the financed amount per EMI
  const every14 = { frequency: "Custom" as const, customDays: 14, method: "FLAT_PER_EMI" as const, minDownPct: 10 };
  const plans: EmiPlan[] = [
    ...[10, 11, 12, 13, 14, 15].map((n, i) => plan({ id: `PL${pad(i + 1, 2)}`, name: `2.5% · ${n} EMIs`, rate: 2.5, n, ...every14, description: `2.5% of the financed amount per EMI · ${n} EMIs, every 14 days.` })),
    ...[5, 6, 7, 8, 9, 10, 11, 12].map((n, i) => plan({ id: `PL${pad(i + 7, 2)}`, name: `3% · ${n} EMIs`, rate: 3, n, ...every14, description: `3% of the financed amount per EMI · ${n} EMIs, every 14 days.` })),
    plan({ id: "PL15", name: "Custom Plan", rate: 0, n: 10, ...every14, method: "FIXED_AMOUNT", isCustom: true, description: "Interest amount and tenure set per customer." }),
  ];

  /* ---------------- Customers ---------------- */
  // taluk / district of each area (used for the seeded customer addresses)
  const LOC: Record<string, [taluk: string, district: string]> = {
    AR001: ["Palani", "Dindigul"], AR002: ["Palani", "Dindigul"], AR003: ["Palani", "Dindigul"], AR004: ["Oddanchatram", "Dindigul"],
    AR005: ["Udumalaipettai", "Tiruppur"], AR006: ["Madathukulam", "Tiruppur"], AR007: ["Udumalaipettai", "Tiruppur"], AR008: ["Udumalaipettai", "Tiruppur"],
  };
  // seed Aadhaar numbers: deterministic, valid check digit, unique per customer
  const seedAadhaar = (id: string) => {
    const n = +id.replace(/\D/g, "");
    const first11 = String(2 + (n % 8)) + String(37000000 + n * 7919).padStart(10, "0");
    return first11 + aadhaarCheckDigit(first11);
  };
  const C = (id: string, name: string, areaId: string, doorNo: string, street: string, landmark: string, town: string, pincode: string): Customer => {
    const [taluk, district] = LOC[areaId];
    return {
      id, name, areaId, doorNo, street, landmark, town, taluk, district, pincode,
      address: formatAddress({ doorNo, street, town, taluk, district, pincode }),
      mobile: "9" + String(R.int(100000000, 999999999)).padStart(9, "0").replace(/^(\d)/, (d) => String(Math.max(4, +d))),
      altMobile: R() < 0.5 ? "9" + String(R.int(100000000, 999999999)) : "",
      email: "", aadhaar: seedAadhaar(id), pan: "", status: "Active", createdAt: "", createdBy: "U002",
    };
  };
  const customers: Customer[] = [
    C("C001", "Ramesh Kumar", "AR001", "14", "Adivaram Main Road", "Near Palani bus stand", "Palani", "624601"),
    C("C002", "Anitha Rajendran", "AR001", "7/3", "Giri Veedhi", "Opp. winch station", "Palani", "624601"),
    C("C003", "Senthil Nathan", "AR001", "22", "Thiru Avinankudi Road", "Near Thiru Avinankudi temple", "Palani", "624601"),
    C("C004", "Kavitha Mohan", "AR001", "3", "RF Road", "Near Palani railway station", "Palani", "624601"),
    C("C005", "Suresh Babu", "AR002", "56", "Ayakudi Main Road", "Near Ayakudi bus stop", "Ayakudi", "624613"),
    C("C006", "Mahalakshmi Sekar", "AR002", "9", "Pappampatti Road", "Next to ration shop", "Pappampatti", "624613"),
    C("C007", "Prakash Raj", "AR002", "101", "Kalikkanaickenpatti Road", "Near panchayat office", "Ayakudi", "624613"),
    C("C008", "Divya Bharathi", "AR002", "18", "Kovil Street", "Opp. government school", "Ayakudi", "624613"),
    C("C009", "Priya Dharshini", "AR003", "4", "Dharapuram Road", "Near Neikkarapatti bus stop", "Neikkarapatti", "624615"),
    C("C010", "Ganesh Moorthy", "AR003", "27", "Pillaiyar Kovil Street", "Near Balasamudram lake", "Balasamudram", "624615"),
    C("C011", "Revathi Sundar", "AR003", "11", "Main Road", "Behind milk society", "Periyanayakipuram", "624615"),
    C("C012", "Arjun Krishnan", "AR003", "62", "Udumalpet Road", "Above Anand stores", "Neikkarapatti", "624615"),
    C("C013", "Karthik Raja", "AR004", "5", "Dindigul Road", "Near Oddanchatram vegetable market", "Oddanchatram", "624619"),
    C("C014", "Lavanya Iyer", "AR004", "33", "Kamarajar Nagar", "Opp. Oddanchatram bus stand", "Oddanchatram", "624619"),
    C("C015", "Balaji Srinivasan", "AR004", "8", "Virupatchi Main Road", "Near Virupatchi temple", "Virupatchi", "624619"),
    C("C016", "Nithya Ramesh", "AR004", "19", "Thiruvalluvar Nagar", "Near Chatrapatti school", "Chatrapatti", "624619"),
    C("C017", "Muthu Kumar", "AR005", "44", "Palani Road", "Near Udumalpet bus stand", "Udumalaipettai", "642126"),
    C("C018", "Shanthi Devi", "AR005", "2", "Kalpana Road", "Behind Udumalpet market", "Udumalaipettai", "642126"),
    C("C019", "Rajesh Khanna", "AR005", "71", "Dharapuram Road", "Near Gandhinagar police station", "Gandhinagar", "642126"),
    C("C020", "Sangeetha Ravi", "AR005", "15", "Thali Road", "Opp. Kalpana theatre", "Udumalaipettai", "642126"),
    C("C021", "Vijay Anand", "AR006", "9", "Madathukulam Main Road", "Near Madathukulam bus stand", "Madathukulam", "642113"),
    C("C022", "Bhuvana Shankar", "AR006", "36", "Kaniyur Road", "Near Kaniyur market", "Kaniyur", "642113"),
    C("C023", "Manoj Kumar", "AR006", "12", "Kaduthur Road", "Behind rice mill", "Kaduthur", "642113"),
    C("C024", "Selvi Arumugam", "AR007", "28", "Thirumoorthy Hills Road", "Near Dhali junction", "Dhali", "642112"),
    C("C025", "Dinesh Babu", "AR007", "6", "Kurichikottai Main Road", "Near Saravana stores", "Kurichikottai", "642112"),
    C("C026", "Saravanan Pillai", "AR001", "45", "Bus Stand Road", "Near Palani Murugan temple foothills", "Palani", "624601"),
    C("C027", "Jayanthi Rajan", "AR001", "12/2", "Shanmuga Nadhi Road", "Opp. Shanmuga river bridge", "Palani", "624601"),
    C("C028", "Kannan Subramani", "AR002", "88", "Ayakudi Bypass Road", "Near Ayakudi weekly shandy", "Ayakudi", "624613"),
    C("C029", "Usha Rani", "AR002", "3", "Mill Road", "Behind cotton mill", "Pappampatti", "624613"),
    C("C030", "Ashok Kumar", "AR003", "17", "Pethanaickenpatti Road", "Near Neikkarapatti signal", "Neikkarapatti", "624615"),
    C("C031", "Meenakshi Sundaram", "AR003", "40", "Mariamman Kovil Street", "Near Mariamman temple", "Balasamudram", "624615"),
    C("C032", "Rahul Venkat", "AR004", "21", "Palani Road", "Opp. Chatrapatti bus stop", "Chatrapatti", "624619"),
    C("C033", "Padma Gopal", "AR005", "52", "Pollachi Road", "Near Udumalpet government hospital", "Udumalaipettai", "642126"),
    C("C034", "Hari Haran", "AR005", "7", "Amaravathi Road", "Near Gandhinagar lake", "Gandhinagar", "642126"),
    C("C035", "Fathima Beevi", "AR006", "30", "Market Road", "Near Madathukulam police station", "Madathukulam", "642113"),
    C("C036", "Gopinath Raman", "AR006", "14", "Kaniyur Main Road", "Near Kaniyur flyover", "Kaniyur", "642113"),
    C("C037", "Kalaiselvi Murugan", "AR007", "9", "Thirumoorthy Dam Road", "Near Dhali lake", "Dhali", "642112"),
  ];
  customers[2].email = "senthil.n@example.com";
  customers[8].email = "priya.d@example.com";
  customers[12].email = "karthik.raja@example.com";

  /* ---------------- EMI accounts + payments ---------------- */
  // due = instalment due today, still unpaid. No seeded payment is dated today: the day starts with nothing collected.
  type Beh = "good" | "due" | "late" | "partial" | "done" | "new" | "cancel";
  // [customer, product, plan, periodsAgo, behaviour, missed]
  const specs: [string, string, string, number, Beh, number?][] = [
    ["C001", "P001", "PL02", 10, "good"], ["C001", "P010", "PL01", 18, "due"], ["C002", "P006", "PL01", 12, "late", 5],
    ["C003", "P009", "PL03", 5, "good"], ["C004", "P003", "PL02", 8, "due"], ["C005", "P005", "PL04", 7, "good"],
    ["C005", "P011", "PL01", 24, "done"], ["C006", "P002", "PL02", 14, "late", 4], ["C007", "P007", "PL03", 4, "late", 1],
    ["C008", "P012", "PL01", 6, "good"], ["C009", "P004", "PL04", 9, "good"], ["C009", "P010", "PL06", 8, "good"],
    ["C010", "P006", "PL02", 20, "late", 10], ["C011", "P003", "PL01", 9, "due"], ["C012", "P009", "PL02", 5, "partial"],
    ["C013", "P008", "PL03", 3, "good"], ["C013", "P011", "PL01", 15, "late", 1], ["C014", "P001", "PL02", 16, "due"],
    ["C015", "P005", "PL04", 10, "late", 2], ["C016", "P012", "PL01", 3, "good"], ["C017", "P002", "PL02", 11, "good"],
    ["C017", "P009", "PL05", 4, "good"], ["C018", "P006", "PL01", 7, "late", 3], ["C019", "P007", "PL04", 6, "due"],
    ["C020", "P010", "PL01", 22, "done"], ["C021", "P003", "PL02", 13, "good"], ["C022", "P004", "PL03", 8, "late", 1],
    ["C023", "P011", "PL01", 9, "cancel"], ["C024", "P006", "PL02", 9, "late", 1], ["C025", "P009", "PL01", 2, "good"],
    ["C014", "P009", "PL05", 8, "done"], ["C021", "P010", "PL06", 3, "good"], ["C008", "P001", "PL02", 19, "late", 1],
    ["C004", "P012", "PL01", 1, "due"], ["C011", "P012", "PL01", 0, "new"], ["C003", "P005", "PL03", 0, "new"],
    // more customers with an instalment due today (office due list / agents' daily route)
    ["C026", "P002", "PL02", 9, "due"], ["C027", "P006", "PL01", 6, "due"], ["C028", "P003", "PL03", 4, "due"],
    ["C029", "P010", "PL01", 11, "due"], ["C030", "P009", "PL02", 7, "due"], ["C031", "P001", "PL04", 5, "due"],
    ["C032", "P012", "PL01", 3, "due"], ["C033", "P011", "PL02", 13, "due"], ["C034", "P006", "PL01", 8, "due"],
    ["C035", "P002", "PL03", 6, "due"], ["C036", "P009", "PL01", 10, "due"], ["C037", "P003", "PL02", 5, "due"],
  ];

  const accounts: EmiAccount[] = [];
  const rawPayments: Omit<Payment, "id" | "receiptNo">[] = [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  let todaySlot = 0;
  const todayTime = () => {
    // a time earlier today, between 08:00 and "now" (used for EMI accounts created today)
    const end = Math.max(nowMin - 5, 9 * 60);
    const start = Math.min(8 * 60, end - 30);
    const m = Math.round(start + ((end - start) * (todaySlot * 0.137 % 1)));
    todaySlot++;
    return dtISO(T, Math.floor(m / 60), m % 60, R.int(0, 59));
  };

  const standard = plans.filter((p) => !p.isCustom);
  specs.forEach(([cid, pid, oldPlan, ago0, beh, missed0 = 0], idx) => {
    const pl = oldPlan === "PL06" ? plans.find((p) => p.isCustom)! : standard[(idx * 5) % standard.length];
    const plid = pl.id;
    // fit the account's age to the plan length: running accounts still have EMIs left, finished ones are fully past
    const ago = beh === "done" ? Math.max(ago0, pl.n + 1) : beh === "new" ? 0 : Math.min(ago0, pl.n - 1);
    const missed = Math.min(missed0, ago);
    const pr = products.find((p) => p.id === pid)!;
    const cust = customers.find((c) => c.id === cid)!;
    // Spread due dates across the week/month; "due" accounts and every third account have an instalment due today.
    const shift = beh === "due" || beh === "new" || idx % 3 === 0 ? 0 : (idx % 6) + 1;
    const base = pl.frequency === "Weekly" ? addDays(T, -7 * ago) : pl.frequency === "Monthly" ? addMonths(T, -ago) : addDays(T, -pl.customDays * ago);
    const start = addDays(base, -shift);
    const price = idx % 5 === 3 ? pr.sellingPrice - 500 : pr.sellingPrice; // occasional negotiated price
    const down = Math.max(Math.round((price * Math.max(pl.minDownPct, 15)) / 100 / 100) * 100, 500);
    // custom plan: an agreed interest amount (about 15% of the price); every instalment rounded to ₹50 like new accounts
    const emi = calcEMI({ price, down, rate: pl.rate, method: pl.method, frequency: pl.frequency, n: pl.n, customDays: pl.customDays, startDate: start, roundTo: 50,
      interestAmount: pl.isCustom ? Math.round((price * 0.15) / 100) * 100 : undefined });
    const id = `EMI-${start.slice(0, 4)}-${pad(idx + 1, 4)}`;
    const createdBy = idx % 4 === 0 ? "U003" : idx % 7 === 0 ? "U001" : "U002";
    const acc: EmiAccount = {
      id, customerId: cid, productId: pid, planId: plid, price, down, principal: emi.principal, rate: emi.rate,
      method: emi.method, frequency: emi.frequency, customDays: emi.customDays, n: emi.n, inst: emi.inst,
      interest: emi.interest, total: emi.total, startDate: start, schedule: emi.schedule, status: "Active",
      createdAt: dtISO(start, 10 + (idx % 7), (idx * 7) % 60), createdBy,
    };
    if (beh === "new") acc.createdAt = todayTime();
    accounts.push(acc);

    // which instalments get paid
    const dueBefore = emi.schedule.filter((s) => s.due < T);
    let toPay = [...dueBefore];
    if (beh === "late") toPay = dueBefore.slice(0, Math.max(0, dueBefore.length - missed));
    if (beh === "cancel") toPay = dueBefore.slice(0, 3);
    if (beh === "new") toPay = [];

    toPay.forEach((s, k) => {
      const isToday = s.due === T;
      let date = isToday ? T : addDays(s.due, R.int(-2, 2));
      if (!isToday && date >= T) date = addDays(T, -1);
      if (date <= start) date = addDays(start, 1);
      let amount = s.amount;
      if (beh === "partial" && k === toPay.length - 1) amount = Math.round(s.amount / 2);
      const fieldAgent = agentAt(cust.areaId, date);
      const office = !fieldAgent || R() < 0.3;
      const agentUser = agents.find((a) => a.id === fieldAgent)?.userId;
      const method: PaymentMethod = office
        ? R.pick<PaymentMethod>(["Cash", "Cash", "UPI", "UPI", "Bank Transfer", "Other"])
        : R.pick<PaymentMethod>(["Cash", "Cash", "Cash", "UPI"]);
      const at = isToday ? todayTime() : dtISO(date, R.int(9, 18), R.int(0, 59), R.int(0, 59));
      rawPayments.push({
        accountId: id, amount, method,
        reference: method === "UPI" ? "UPI" + R.int(100000, 999999) + R.int(100000, 999999) : method === "Bank Transfer" ? "NEFT" + R.int(10000000, 99999999) : method === "Other" ? "CHQ-" + R.int(100000, 999999) : "",
        remarks: "", collectorId: office ? (R() < 0.6 ? "U002" : "U003") : agentUser!, mode: office ? "Office" : "Field",
        areaId: cust.areaId, at, status: "Completed",
      });
    });
    if (beh === "cancel") { acc.status = "Cancelled"; acc.cancelReason = "Product returned – customer relocated outside service area"; }
  });

  rawPayments.sort((a, b) => (a.at < b.at ? -1 : 1));
  const payments: Payment[] = rawPayments.map((p, i) => ({ ...p, id: `PAY-${pad(i + 1, 6)}`, receiptNo: `RCP-${p.at.slice(0, 4)}-${pad(i + 1, 6)}` }));
  // one historic reversal, so the reversal / audit-trail screens have data
  const rev = payments.find((p) => p.at < addDays(T, -20) && p.method === "Cash" && p.mode === "Office");
  if (rev) {
    rev.status = "Reversed";
    rev.reversal = { by: "U001", at: rev.at.slice(0, 10) + "T19:10:00", reason: "Duplicate entry – same cash recorded twice" };
    // the genuine replacement payment
    payments.push({ ...rev, id: `PAY-${pad(payments.length + 1, 6)}`, receiptNo: `RCP-${rev.at.slice(0, 4)}-${pad(payments.length + 1, 6)}`, status: "Completed", reversal: undefined, at: rev.at.slice(0, 10) + "T19:12:00", remarks: "Re-entered after reversal" });
  }

  // customer registration date = before first purchase
  customers.forEach((c, i) => {
    const first = accounts.filter((a) => a.customerId === c.id).map((a) => a.startDate).sort()[0] || addDays(T, -30);
    c.createdAt = dtISO(addDays(first, -(i % 3)), 10 + (i % 6), (i * 11) % 60);
    c.createdBy = i % 3 === 0 ? "U003" : "U002";
  });

  /* ---------------- Activity log ---------------- */
  const activities: Activity[] = [];
  const act = (a: Omit<Activity, "id">) => activities.push({ ...a, id: "" });
  customers.forEach((c) => act({ at: c.createdAt, userId: c.createdBy, action: "Registered new customer", category: "Customer", record: `${c.id} · ${c.name}`, link: `/customers/view?id=${encodeURIComponent(c.id)}`, next: areas.find((a) => a.id === c.areaId)!.name }));
  accounts.forEach((a) => act({ at: a.createdAt, userId: a.createdBy, action: "Created EMI account", category: "EMI", record: `${a.id} · ${customers.find((c) => c.id === a.customerId)!.name}`, link: `/accounts/view?id=${encodeURIComponent(a.id)}`, next: `${products.find((p) => p.id === a.productId)!.code} · ${money(a.total)}` }));
  payments.forEach((p) => act({ at: p.at, userId: p.collectorId, action: `Collected payment (${p.mode})`, category: "Payment", record: `${p.receiptNo} · ${p.accountId}`, link: `/receipts/view?id=${encodeURIComponent(p.id)}`, next: `${money(p.amount)} · ${p.method}` }));
  if (rev) act({ at: rev.reversal!.at, userId: "U001", action: "Reversed payment", category: "Payment", record: `${rev.receiptNo} · ${rev.accountId}`, link: `/receipts/view?id=${encodeURIComponent(rev.id)}`, prev: `Completed · ${money(rev.amount)}`, next: `Reversed – ${rev.reversal!.reason}` });
  assignments.forEach((a) => act({ at: a.changedAt, userId: a.changedBy, action: a.fromAgentId ? "Transferred area to another agent" : "Assigned agent to area", category: "Assignment", record: areas.find((x) => x.id === a.areaId)!.name, link: `/areas/view?id=${encodeURIComponent(a.areaId)}`, prev: agents.find((g) => g.id === a.fromAgentId)?.name, next: agents.find((g) => g.id === a.toAgentId)?.name }));
  areas.forEach((a) => act({ at: a.createdAt, userId: "U001", action: "Created area", category: "Area", record: `${a.code} · ${a.name}`, link: `/areas/view?id=${encodeURIComponent(a.id)}` }));
  products.slice(0, 13).forEach((p, i) => act({ at: addDays("2025-03-10", i) + "T11:00:00", userId: i % 2 ? "U002" : "U001", action: "Created product", category: "Product", record: `${p.code} · ${p.name}`, link: `/products?view=${p.id}`, next: money(p.sellingPrice) }));
  users.forEach((u) => act({ at: u.createdAt, userId: "U001", action: "Created user", category: "User", record: `${u.username} · ${u.name}`, next: u.role }));
  act({ at: addDays(T, -15) + "T18:05:00", userId: "U001", action: "Updated settings", category: "Settings", record: "Receipt configuration", prev: "Footer: Thank you", next: "Footer: Thank you for your payment!" });
  act({ at: addDays(T, -8) + "T12:40:00", userId: "U001", action: "Deactivated user", category: "User", record: "meena · Meena Kumari", prev: "Active", next: "Inactive" });
  act({ at: addDays(T, -20) + "T15:10:00", userId: "U002", action: "Changed customer area", category: "Customer", record: "C016 · Nithya Ramesh", link: "/customers/view?id=C016", prev: "Area C – Neikkarapatti", next: "Area D – Oddanchatram" });
  act({ at: addDays(T, -90) + "T11:30:00", userId: "U001", action: "Updated EMI plan", category: "Plan", record: "PL03 · 2.5% · 12 EMIs", prev: "Grace period 2 days", next: "Grace period 3 days" });

  /* ---------------- Login history ---------------- */
  const logins: LoginRecord[] = [];
  const devices = ["Chrome · Windows 11", "Chrome · Android 14", "Edge · Windows 11", "Safari · iPhone"];
  users.filter((u) => u.status === "Active").forEach((u, i) => {
    for (let d = 6; d >= 0; d--) {
      if ((d + i) % 3 === 2 && d !== 0) continue;
      const date = addDays(T, -d);
      const dev = u.role === "Agent" ? devices[1] : devices[i % 2 === 0 ? 0 : 2];
      logins.push({ id: "", userId: u.id, at: dtISO(date, 8 + (i % 2), (i * 9) % 60), event: "Login", device: dev, ip: `192.168.1.${20 + i}` });
      if (d > 0) logins.push({ id: "", userId: u.id, at: dtISO(date, 18, (i * 7) % 60), event: "Logout", device: dev, ip: `192.168.1.${20 + i}` });
    }
  });
  logins.push({ id: "", userId: "U008", at: addDays(T, -3) + "T09:12:00", event: "Failed login", device: devices[0], ip: "192.168.1.77" });
  logins.sort((a, b) => (a.at < b.at ? 1 : -1)).forEach((l, i) => (l.id = `LG${pad(logins.length - i, 5)}`));
  users.forEach((u) => (u.lastLogin = logins.find((l) => l.userId === u.id && l.event === "Login")?.at));

  /* ---------------- Notifications ---------------- */
  const notifications: Notification[] = [];
  const N = (n: Omit<Notification, "id">) => notifications.push({ ...n, id: "" });
  N({ at: dtISO(T, 7, 0), type: "Target Reminder", channel: "In-app", recipient: "Kumar Selvam", recipientUserId: "U004", message: "Good morning! Your collection schedule for today is ready.", status: "Unread", link: "/dashboard" });
  N({ at: dtISO(T, 7, 0), type: "Target Reminder", channel: "In-app", recipient: "Ravi Shankar", recipientUserId: "U005", message: "Good morning! Your collection schedule for today is ready.", status: "Unread", link: "/dashboard" });
  N({ at: dtISO(T, 7, 0), type: "Target Reminder", channel: "In-app", recipient: "Murugan Pandian", recipientUserId: "U006", message: "Good morning! Your collection schedule for today is ready.", status: "Read", link: "/dashboard" });
  N({ at: addDays(T, -61) + "T16:46:00", type: "Assignment Updated", channel: "In-app", recipient: "Ravi Shankar", recipientUserId: "U005", message: "Area D – Oddanchatram has been assigned to you (effective " + addDays(T, -60) + ").", status: "Read", link: "/areas/view?id=AR004" });
  N({ at: addDays(T, -10) + "T09:16:00", type: "Assignment Updated", channel: "In-app", recipient: "Murugan Pandian", recipientUserId: "U006", message: "Area G – Dhali has been assigned to you (effective " + addDays(T, -10) + ").", status: "Unread", link: "/areas/view?id=AR007" });
  N({ at: addDays(T, -10) + "T09:16:00", type: "Assignment Updated", channel: "In-app", recipient: "Vignesh Babu", recipientUserId: "U007", message: "Area G – Dhali has been reassigned to Murugan Pandian (effective " + addDays(T, -10) + "). Your past collections are retained.", status: "Read", link: "/dashboard" });
  N({ at: dtISO(T, 7, 45), type: "EMI Overdue", channel: "In-app", recipient: "Arun Prakash", recipientUserId: "U001", message: "Overdue accounts need attention – see Overdue Accounts.", status: "Unread", link: "/overdue" });
  N({ at: addDays(T, -1) + "T17:30:00", type: "New Customer", channel: "In-app", recipient: "Arun Prakash", recipientUserId: "U001", message: "Daily summary: new registrations and EMI accounts are available in Activity History.", status: "Read", link: "/activity" });
  notifications.sort((a, b) => (a.at < b.at ? 1 : -1)).forEach((n, i) => (n.id = `NT${pad(notifications.length - i, 5)}`));

  activities.sort((a, b) => (a.at < b.at ? 1 : -1)).forEach((a, i) => (a.id = `ACT${pad(activities.length - i, 6)}`));

  return {
    version: DB_VERSION,
    seededOn: nowISO(),
    settings: {
      company: {
        name: "Wincarehome Appliances", tagline: "Home appliances on easy EMI", logoText: "WA", phone: "04545 241 678",
        email: "accounts@wincarehome.example", website: "www.wincarehome.example",
        address: "No. 42, Gandhi Road, Palani, Dindigul – 624601", gstin: "33ABCDE1234F1Z5",
      },
      receipt: { prefix: "RCP", footer: "Thank you for your payment! Please keep this receipt for your records.", showOutstanding: true, showCollector: true, copies: 1 },
      emi: { defaultPlanId: "PL03", graceDays: 3, minDownPct: 10, roundTo: 50 },
      paymentMethods: { Cash: true, UPI: true, "Bank Transfer": true, Other: true },
      assignment: { allowMultipleAreas: true, notifyAgentOnChange: true },
      security: { minPasswordLength: 8, sessionTimeoutMin: 30, lockAfterFailed: 5, twoFactor: false },
      notifications: { channelEmail: false, agentDailyTarget: true },
      backup: { auto: true, frequency: "Daily", lastBackup: addDays(T, -1) + "T23:30:00", retainDays: 30 },
    },
    users, agents, areas, assignments, customers,
    products, plans, accounts, payments, activities, notifications, logins, roles: BUILTIN_ROLES.map((r) => ({ ...r })), perms: defaultPerms(),
    counters: {
      customer: customers.length, product: products.length, area: areas.length, plan: plans.length,
      account: accounts.length, payment: payments.length, assignment: assignments.length, user: users.length,
      agent: agents.length, activity: activities.length, notification: notifications.length, login: logins.length,
    },
  };
}
