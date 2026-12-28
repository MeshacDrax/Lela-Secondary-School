import Accounts from "./Accounts";
import {rolePermissions, type Permission} from "@lela/shared";
import SchoolTools from "./SchoolTools";
import { useEffect, useMemo, useState } from "react";
import type { AuthUser, Role } from "@lela/shared";
import {
  Menu, Home,
  BedDouble,
  Bell,
  BookOpenCheck,
  Boxes,
  Bus,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  GraduationCap,
  LibraryBig,
  LogOut,
  MessagesSquare,
  MonitorSmartphone,
  Moon,
  ReceiptText,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { apiRequest, downloadOfflineReport, downloadReport, login } from "./api/client";
import { fallbackDashboard, fallbackExpenseRecords, fallbackPaymentRecords, fallbackRecords } from "./data/fallback";

type ModuleItem = {
  key: string;
  label: string;
  icon: string;
  description?: string;
};

type DashboardData = typeof fallbackDashboard & {
  modules: ModuleItem[];
};

type RecordRow = Record<string, unknown>;
type Theme = "light" | "dark";
type WorkflowKind = "teacher" | "attendance" | "academics" | "payment" | "expense";
type WorkflowValues = Record<string, string>;
type StudentAdmission = {
  name: string;
  className: "Grade 10" | "Grade 11" | "Grade 12";
  stream: string;
  gender: string;
  guardian: string;
  guardianPhone: string;
};

const iconMap: Record<string, LucideIcon> = {
  GraduationCap,
  UsersRound,
  CalendarCheck,
  BookOpenCheck,
  CalendarDays,
  ReceiptText,
  MonitorSmartphone,
  MessagesSquare,
  LibraryBig,
  Boxes,
  Menu, Home,
  BedDouble,
  Bus,
  Sparkles,
  ShieldCheck,
  DatabaseBackup
};

const demoAccounts = [
  ["Admin", "admin@lela.sch.ke", "Admin@123"],
  ["Principal", "principal@lela.sch.ke", "Principal@123"],
  ["Deputy Principal", "deputy@lela.sch.ke", "Deputy@123"],
  ["Teacher", "teacher@lela.sch.ke", "Teacher@123"],
  ["Student", "student@lela.sch.ke", "Student@123"],
  ["Parent", "parent@lela.sch.ke", "Parent@123"],
  ["Accountant", "accounts@lela.sch.ke", "Accounts@123"],
  ["Librarian", "librarian@lela.sch.ke", "Library@123"]
];

const fallbackUsers: Record<string, { password: string; user: AuthUser }> = {
  "admin@lela.sch.ke": {
    password: "Admin@123",
    user: { id: "offline-admin", name: "Grace Achieng", email: "admin@lela.sch.ke", role: "ADMIN", avatarInitials: "GA" }
  },
  "principal@lela.sch.ke": {
    password: "Principal@123",
    user: { id: "offline-principal", name: "Daniel Otieno", email: "principal@lela.sch.ke", role: "PRINCIPAL", avatarInitials: "DO" }
  },
  "deputy@lela.sch.ke": {
    password: "Deputy@123",
    user: { id: "offline-deputy-principal", name: "Ruth Atieno", email: "deputy@lela.sch.ke", role: "DEPUTY_PRINCIPAL", avatarInitials: "RA" }
  },
  "teacher@lela.sch.ke": {
    password: "Teacher@123",
    user: { id: "offline-teacher", name: "Mary Wanjiku", email: "teacher@lela.sch.ke", role: "TEACHER", avatarInitials: "MW" }
  },
  "student@lela.sch.ke": {
    password: "Student@123",
    user: { id: "offline-student", name: "Amani Were", email: "student@lela.sch.ke", role: "STUDENT", avatarInitials: "AW" }
  },
  "parent@lela.sch.ke": {
    password: "Parent@123",
    user: { id: "offline-parent", name: "Joseph Were", email: "parent@lela.sch.ke", role: "PARENT", avatarInitials: "JW" }
  },
  "accounts@lela.sch.ke": {
    password: "Accounts@123",
    user: { id: "offline-accountant", name: "Susan Kilonzo", email: "accounts@lela.sch.ke", role: "ACCOUNTANT", avatarInitials: "SK" }
  },
  "librarian@lela.sch.ke": {
    password: "Library@123",
    user: { id: "offline-librarian", name: "Peter Mwangi", email: "librarian@lela.sch.ke", role: "LIBRARIAN", avatarInitials: "PM" }
  }
};

const offlineDemo = import.meta.env.VITE_OFFLINE_DEMO === "true" && !import.meta.env.VITE_API_BASE_URL;

function readStoredAuth() {
  const raw = localStorage.getItem("lela-auth");
  if (!raw) {
    return null;
  }

  try {
    const session = JSON.parse(raw) as { token: string; user: AuthUser };
    return !offlineDemo && session.token.startsWith("offline-") ? null : session;
  } catch {
    localStorage.removeItem("lela-auth");
    return null;
  }
}

function readOfflineAdmissions(): RecordRow[] {
  return readOfflineRecords("students");
}

function readOfflineRecords(key: string): RecordRow[] {
  try {
    const storageKey = key === "students" ? "lela-offline-admissions" : `lela-offline-${key}`;
    const records = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(records) ? records as RecordRow[] : [];
  } catch {
    return [];
  }
}

type OfflineTeacherAccount = { id: string; email: string; name: string; salt: string; passwordHash: string };

function readOfflineTeacherAccounts(): OfflineTeacherAccount[] {
  try {
    const accounts = JSON.parse(localStorage.getItem("lela-offline-teacher-accounts") ?? "[]");
    return Array.isArray(accounts) ? accounts as OfflineTeacherAccount[] : [];
  } catch {
    return [];
  }
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function deriveOfflinePassword(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: new Uint8Array(salt).buffer, iterations: 150_000, hash: "SHA-256" }, key, 256);
  return bytesToHex(new Uint8Array(bits));
}

async function verifyOfflineTeacher(email: string, password: string) {
  const account = readOfflineTeacherAccounts().find((item) => item.email.toLowerCase() === email.toLowerCase());
  if (!account) return null;
  const salt = Uint8Array.from(account.salt.match(/.{2}/g) ?? [], (byte) => Number.parseInt(byte, 16));
  return await deriveOfflinePassword(password, salt) === account.passwordHash ? account : null;
}

function formatCell(key: string, value: unknown) {
  if (Array.isArray(value)) {
    return value.join(", ");
  }

  if (typeof value === "boolean") {
    return <span className={`status ${value ? "status-green" : "status-muted"}`}>{value ? "Yes" : "No"}</span>;
  }

  if (typeof value === "number") {
    const moneyKeys = ["amount", "paid", "billed", "balance", "fee", "fines", "gross", "net"];
    if (moneyKeys.some((item) => key.toLowerCase().includes(item))) {
      return new Intl.NumberFormat("en-KE", {
        style: "currency",
        currency: "KES",
        maximumFractionDigits: 0
      }).format(value);
    }

    if (key.toLowerCase().includes("rate") || key.toLowerCase().includes("collection")) {
      return `${value}%`;
    }
  }

  const text = value == null ? "" : String(value);
  const statusTone = text.toLowerCase();
  if (["active", "published", "sent", "live", "healthy", "complete", "approved", "processed", "success"].includes(statusTone)) {
    return <span className="status status-green">{text}</span>;
  }
  if (["pending", "pending approval", "marking", "scheduled", "needs service", "1 exception"].includes(statusTone)) {
    return <span className="status status-gold">{text}</span>;
  }
  if (["high", "failed"].includes(statusTone)) {
    return <span className="status status-red">{text}</span>;
  }

  return text;
}

function printPaymentReceipt(payment: RecordRow) {
  const receiptWindow = window.open("", "_blank", "width=720,height=800");
  if (!receiptWindow) {
    window.alert("Allow pop-ups to print the payment receipt.");
    return;
  }
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (character) => entities[character] ?? character);
  const amount = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 2 }).format(Number(payment.amount ?? 0));
  receiptWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Fee receipt ${escapeHtml(payment.reference)}</title><style>body{font:16px Arial,sans-serif;color:#183322;padding:40px;max-width:680px;margin:auto}header{text-align:center;border-bottom:2px solid #0f7a3a;padding-bottom:18px;margin-bottom:24px}h1{margin:0 0 8px;color:#0f7a3a}h2{margin:0 0 24px}dl{display:grid;grid-template-columns:180px 1fr;gap:14px}dt{font-weight:bold;color:#52665a}dd{margin:0}.amount{font-size:24px;font-weight:bold}.footer{margin-top:40px;border-top:1px solid #ccc;padding-top:16px;color:#52665a}@media print{body{padding:0}}</style></head><body><header><h1>Lela Secondary School</h1><div>Official Student Fee Receipt</div></header><h2>Receipt</h2><dl><dt>Receipt reference</dt><dd>${escapeHtml(payment.reference)}</dd><dt>Student</dt><dd>${escapeHtml(payment.student)}</dd><dt>Payment date</dt><dd>${escapeHtml(payment.paidAt)}</dd><dt>Payment method</dt><dd>${escapeHtml(payment.method)}</dd><dt>Amount received</dt><dd class="amount">${escapeHtml(amount)}</dd><dt>Recorded by</dt><dd>${escapeHtml(payment.recordedBy)}</dd><dt>Status</dt><dd>${escapeHtml(payment.status)}</dd></dl><div class="footer">Thank you. Keep this receipt for your records.</div></body></html>`);
  receiptWindow.document.close();
  receiptWindow.focus();
  receiptWindow.setTimeout(() => {
    receiptWindow.print();
    receiptWindow.close();
  }, 250);
}

function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem("lela-theme") as Theme) || "light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("lela-theme", theme);
  }, [theme]);

  return { theme, setTheme };
}

export default function App() {
  const stored = readStoredAuth();
  const [token, setToken] = useState(stored?.token ?? "");
  const [user, setUser] = useState<AuthUser | null>(stored?.user ?? null);
  const [dashboard, setDashboard] = useState<DashboardData>(offlineDemo ? fallbackDashboard : {...fallbackDashboard, metrics: [], modules: []});
  const [revision,refresh] = useState(0);
  const [menuOpen,setMenuOpen]=useState(false);
  useEffect(()=>{
    if(!menuOpen) return;
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape") setMenuOpen(false)};
    document.addEventListener("keydown",escape);
    return ()=>document.removeEventListener("keydown",escape);
  },[menuOpen]);
  const [activeModule, setActiveModule] = useState("dashboard");
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [studentDirectory, setStudentDirectory] = useState<RecordRow[]>([]);
  const [paymentHistory, setPaymentHistory] = useState<RecordRow[]>([]);
  const [expenseRecords, setExpenseRecords] = useState<RecordRow[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("System ready");
  const [loginError, setLoginError] = useState("");
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (!token || token.startsWith("offline-")) {
      return;
    }

    let current=true;
    apiRequest<DashboardData>("/api/dashboard", token)
      .then((data) => current && setDashboard(data))
      .catch(() => setNotice("Dashboard unavailable"));
    return ()=>{current=false};
  }, [token, activeModule, revision]);

  useEffect(() => {
    if (!token || activeModule === "dashboard" || activeModule === "accounts") {
      return;
    }

    setLoading(true);
    if (token.startsWith("offline-")) {
      const fallback = fallbackRecords[activeModule] ?? [];
      const storedRecords = readOfflineRecords(activeModule);
      const sourceRecords = activeModule === "students"
        ? [...readOfflineAdmissions(), ...fallback]
        : storedRecords.length ? storedRecords : fallback;
      const normalizedQuery = query.trim().toLowerCase();
      setRecords(normalizedQuery ? sourceRecords.filter((record) => JSON.stringify(record).toLowerCase().includes(normalizedQuery)) : sourceRecords);
      setLoading(false);
      return;
    }

    let current=true;
    apiRequest<RecordRow[]>(`/api/${activeModule}?q=${encodeURIComponent(query)}`, token)
      .then((data) => current && setRecords(data))
      .catch(() => { if(!current)return; setRecords([]); setNotice("Could not load school records"); })
      .finally(() => current && setLoading(false));
    return ()=>{current=false};
  }, [activeModule, query, token, revision]);

  useEffect(() => {
    if (!token || !user || !["ADMIN", "PRINCIPAL", "TEACHER", "ACCOUNTANT"].includes(user.role)) return;
    if (token.startsWith("offline-")) {
      setStudentDirectory([...readOfflineRecords("students"), ...fallbackRecords.students]);
      return;
    }
    const controller=new AbortController();
    apiRequest<RecordRow[]>("/api/students", token,{signal:controller.signal}).then(setStudentDirectory).catch(() => { if (!controller.signal.aborted) setStudentDirectory([]); });
    return ()=>controller.abort();
  }, [token, user, revision]);

  useEffect(() => {
    if (activeModule !== "finance" || !token || !user || !["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT"].includes(user.role)) return;
    if (token.startsWith("offline-")) {
      const storedPayments = readOfflineRecords("payments");
      setPaymentHistory(storedPayments.length ? storedPayments : fallbackPaymentRecords);
      setExpenseRecords(readOfflineRecords("expenses").length ? readOfflineRecords("expenses") : fallbackExpenseRecords);
      return;
    }
    const controller=new AbortController();
    const options={signal:controller.signal};
    apiRequest<RecordRow[]>("/api/finance/payments", token, options).then(setPaymentHistory).catch(() => {if (!controller.signal.aborted) setPaymentHistory([]);});
    apiRequest<RecordRow[]>("/api/finance/expenses", token, options).then(setExpenseRecords).catch(() => {if (!controller.signal.aborted) setExpenseRecords([]);});
    return ()=>controller.abort();
  }, [activeModule, token, user, revision]);

  useEffect(() => {
    if (!token || token.startsWith("offline-")) {
      return;
    }

    const reload = () => refresh(value => value + 1);
    window.addEventListener("focus", reload);
    const timer = ["dashboard","portal"].includes(activeModule)
      ? window.setInterval(() => { if (!document.hidden) reload(); }, 60000) : undefined;
    return () => {
      window.removeEventListener("focus", reload);
      window.clearInterval(timer);
    };
  }, [token,activeModule]);

  useEffect(()=>{
    function expired(event:Event){
      if(token && (event as CustomEvent).detail===token){
        handleLogout();
        setLoginError("Your session has expired or access has changed. Sign in again.");
      }
    }
    window.addEventListener("lela-session-ended",expired);
    return ()=>window.removeEventListener("lela-session-ended",expired);
  },[token]);

  const selectedModule = useMemo(
    () => dashboard.modules.find((module) => module.key === activeModule),
    [activeModule, dashboard.modules]
  );

  async function handleLogin(email: string, password: string) {
    setLoginError("");
    try {
      const session = await login(email, password);
      localStorage.setItem("lela-auth", JSON.stringify(session));
      setToken(session.token);
      setUser(session.user);
      setActiveModule("dashboard");
    } catch (error) {
      if (!offlineDemo) {
        setLoginError(error instanceof Error ? error.message : "Could not connect to the school API");
        return;
      }
      const fallback = fallbackUsers[email.toLowerCase()];
      if (fallback?.password === password) {
        const session = { token: `offline-${fallback.user.role.toLowerCase()}`, user: fallback.user };
        localStorage.setItem("lela-auth", JSON.stringify(session));
        setDashboard(fallbackDashboard);
        setToken(session.token);
        setUser(session.user);
        setActiveModule("dashboard");
        setNotice("Demo mode active");
        return;
      }

      try {
        const offlineTeacher = await verifyOfflineTeacher(email, password);
        if (offlineTeacher) {
          const avatarInitials = offlineTeacher.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
          const session = {
            token: `offline-teacher-${offlineTeacher.id}`,
            user: { id: offlineTeacher.id, name: offlineTeacher.name, email: offlineTeacher.email, role: "TEACHER" as const, avatarInitials }
          };
          localStorage.setItem("lela-auth", JSON.stringify(session));
          setDashboard(fallbackDashboard);
          setToken(session.token);
          setUser(session.user);
          setActiveModule("dashboard");
          setNotice("Offline teacher demo mode active");
          return;
        }
      } catch {
        setLoginError("Could not verify this offline teacher account in this browser");
        return;
      }

      setLoginError(error instanceof Error ? error.message : "Login failed");
    }
  }

  function handleLogout() {
    localStorage.removeItem("lela-auth");
    setDashboard({...fallbackDashboard, metrics: [], modules: []}); setStudentDirectory([]); setPaymentHistory([]); setExpenseRecords([]);setQuery("");
    setToken("");
    setUser(null);
    setRecords([]);
    setActiveModule("dashboard");
  }

  async function handleExport(format: "pdf" | "excel"): Promise<boolean> {
    if (activeModule === "dashboard") {
      return false;
    }

    try {
      if (token.startsWith("offline-")) {
        const includeFinanceDetails = activeModule === "finance" && ["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT"].includes(user?.role ?? "");
        const relatedRows = includeFinanceDetails
          ? [
              ...paymentHistory.filter((record) => !query || JSON.stringify(record).toLowerCase().includes(query.toLowerCase())).map((record) => ({ reportSection: "Fee payment", ...record })),
              ...expenseRecords.filter((record) => !query || JSON.stringify(record).toLowerCase().includes(query.toLowerCase())).map((record) => ({ reportSection: "Expense or purchase", ...record }))
            ]
          : [];
        const reportRows = includeFinanceDetails
          ? [...records.map((record) => ({ reportSection: "Student fee account", ...record })), ...relatedRows]
          : records;
        await downloadOfflineReport(activeModule, reportRows, format);
        setNotice(`${format === "pdf" ? "PDF" : "Excel"} report downloaded`);
        return true;
      }
      await downloadReport(activeModule, token, format, query);
      setNotice(`${format === "pdf" ? "PDF" : "Excel"} report downloaded`);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Report export failed");
      return false;
    }
  }

  async function handleStudentAdmission(admission: StudentAdmission): Promise<RecordRow> {
    if (token.startsWith("offline-")) {
      const storedAdmissions = readOfflineAdmissions();
      const sequence = storedAdmissions.length + fallbackRecords.students.length + 1;
      const student: RecordRow = {
        id: `offline-student-${Date.now()}`,
        admissionNumber: `LELA/2026/${String(sequence).padStart(3, "0")}`,
        studentId: `LS-2026-${String(sequence).padStart(4, "0")}`,
        ...admission,
        status: "Active",
        attendanceRate: 100,
        averageScore: 0,
        feeBalance: 0
      };
      const updatedAdmissions = [student, ...storedAdmissions];
      localStorage.setItem("lela-offline-admissions", JSON.stringify(updatedAdmissions));
      const financeAccounts = readOfflineRecords("finance");
      localStorage.setItem("lela-offline-finance", JSON.stringify([
        { id: `offline-fin-${Date.now()}`, studentId: student.id, student: student.name, billed: 0, paid: 0, balance: 0, lastReceipt: "—" },
        ...(financeAccounts.length ? financeAccounts : fallbackRecords.finance)
      ]));
      setRecords((current) => [student, ...current]);
      setStudentDirectory((current) => [student, ...current]);
      setNotice("Student admitted in offline demo mode");
      return student;
    }

    const student = await apiRequest<RecordRow>("/api/students", token, {
      method: "POST",
      body: JSON.stringify(admission)
    });
    setRecords((current) => [student, ...current]);
    setStudentDirectory((current) => [student, ...current]);
    refresh(n=>n+1);
    setNotice(`${String(student.name)} admitted successfully`);
    return student;
  }

  async function handleWorkflow(kind: WorkflowKind, values: WorkflowValues, existing?: RecordRow): Promise<RecordRow> {
    const paths: Record<WorkflowKind, string> = {
      teacher: "/api/teachers",
      attendance: "/api/attendance",
      academics: "/api/academics",
      payment: "/api/finance/payments",
      expense: "/api/finance/expenses"
    };
    if (token.startsWith("offline-")) {
      if (kind === "teacher" && !existing) {
        const email = values.email.trim().toLowerCase();
        if (fallbackUsers[email] || readOfflineTeacherAccounts().some((account) => account.email.toLowerCase() === email)) {
          throw new Error("A teacher account with this email already exists in offline mode");
        }
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const account: OfflineTeacherAccount = {
          id: `offline-teacher-${Date.now()}`,
          email,
          name: values.name.trim(),
          salt: bytesToHex(salt),
          passwordHash: await deriveOfflinePassword(values.password, salt)
        };
        localStorage.setItem("lela-offline-teacher-accounts", JSON.stringify([...readOfflineTeacherAccounts(), account]));
      }
      const key = kind === "payment" ? "payments" : kind === "expense" ? "expenses" : activeModule;
      const storedRecords = kind === "payment" ? readOfflineRecords("payments") : kind === "expense" ? readOfflineRecords("expenses") : readOfflineRecords(activeModule);
      const current = storedRecords.length ? storedRecords : kind === "payment" ? paymentHistory : kind === "expense" ? expenseRecords : records;
      const student = studentDirectory.find((item) => item.id === values.studentId);
      const profileValues = { ...values };
      delete profileValues.password;
      const record: RecordRow = {
        ...existing,
        ...profileValues,
        id: String(existing?.id ?? `offline-${kind}-${Date.now()}`),
        ...(student ? { student: student.name, className: student.className } : {}),
        ...(kind === "teacher" ? {
          staffNumber: existing?.staffNumber ?? `LSS/T/${String(current.length + 1).padStart(3, "0")}`,
          subjects: values.subjects.split(",").map((item) => item.trim()).filter(Boolean),
          classes: values.classes.split(",").map((item) => item.trim()).filter(Boolean),
          attendanceRate: existing?.attendanceRate ?? 100,
          leaveDays: existing?.leaveDays ?? 0,
          payrollStatus: existing?.payrollStatus ?? "Pending",
          performanceScore: existing?.performanceScore ?? 0
        } : {}),
        ...(kind === "academics" ? { item: values.assessment, score: Number(values.score), status: "Submitted" } : {}),
        ...(kind === "payment" ? { amount: Number(values.amount), paidAt: new Date().toISOString(), status: "Submitted", recordedBy: user?.name } : {}),
        ...(kind === "expense" ? { amount: Number(values.amount), status: existing?.status ?? "Pending Approval", recordedBy: existing?.recordedBy ?? user?.name } : {}),
        ...(kind === "attendance" ? { status: values.status, recordedBy: user?.name } : {})
      };
      const updated = existing ? current.map((item) => item.id === existing.id ? record : item) : [record, ...current];
      localStorage.setItem(`lela-offline-${key}`, JSON.stringify(updated));
      if (kind === "payment") {
        setPaymentHistory(updated);
        const delta = Number(values.amount) - Number(existing?.amount ?? 0);
        setRecords((currentAccounts) => {
          const nextAccounts = currentAccounts.map((account) => account.studentId === values.studentId || account.studentId === existing?.studentId
            ? { ...account, paid: Number(account.paid ?? 0) + delta, balance: Math.max(Number(account.billed ?? 0) - (Number(account.paid ?? 0) + delta), 0), lastReceipt: values.reference }
            : account);
          localStorage.setItem("lela-offline-finance", JSON.stringify(nextAccounts));
          return nextAccounts;
        });
      } else if (kind === "expense") setExpenseRecords(updated);
      else setRecords(updated);
      setNotice(kind === "teacher" && !existing ? "Teacher added with an offline login account" : "Saved in offline demo mode");
      return record;
    }

    const path = existing ? `${paths[kind]}/${encodeURIComponent(String(existing.id))}` : paths[kind];
    const saved = await apiRequest<RecordRow>(path, token, {
      method: existing ? "PUT" : "POST",
      body: JSON.stringify(values)
    });
    if (kind === "payment") {
      setPaymentHistory((current) => existing ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
      const delta = Number(saved.amount) - Number(existing?.amount ?? 0);
      setRecords((current) => current.map((account) => account.studentId === saved.studentId
        ? { ...account, paid: Number(account.paid ?? 0) + delta, balance: Math.max(Number(account.billed ?? 0) - (Number(account.paid ?? 0) + delta), 0), lastReceipt: saved.reference }
        : account));
    } else if (kind === "expense") {
      setExpenseRecords((current) => existing ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
    } else setRecords((current) => existing ? current.map((item) => item.id === saved.id ? saved : item) : [saved, ...current]);
    refresh(n=>n+1);
    setNotice(existing ? "Record updated" : "Record submitted");
    return saved;
  }

  async function handleExpenseDecision(record: RecordRow, action: "approve" | "reject") {
    try {
      if (token.startsWith("offline-")) {
        const updated = expenseRecords.map((item) => item.id === record.id
          ? { ...item, status: action === "approve" ? "Approved" : "Rejected", reviewedBy: user?.name, reviewedAt: new Date().toISOString() }
          : item);
        localStorage.setItem("lela-offline-expenses", JSON.stringify(updated));
        setExpenseRecords(updated);
      } else {
        const saved = await apiRequest<RecordRow>(`/api/finance/expenses/${encodeURIComponent(String(record.id))}`, token, {
          method: "PUT",
          body: JSON.stringify({ action })
        });
        setExpenseRecords((current) => current.map((item) => item.id === saved.id ? saved : item));
      }
      setNotice(action === "approve" ? "Expense or purchase approved" : "Expense or purchase rejected");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not review this expense or purchase");
    }
  }

  if (!user || !token) {
    return <LoginScreen error={loginError} onLogin={handleLogin} theme={theme} setTheme={setTheme} />;
  }

  const permissions=user.permissions??rolePermissions(user.role);
  const canEdit=permissions.includes(activeModule as Permission);
  const admin=user.role==="ADMIN"&&!token.startsWith("offline-");
  return (
    <div className="app-shell">
      {menuOpen && <button className="menu-shade" aria-label="Close menu" onClick={()=>setMenuOpen(false)}/>}
      <aside id="sidebar" className={menuOpen?"sidebar sidebar-open":"sidebar"}>
        <div className="brand-block">
          <img className="crest" src={`${import.meta.env.BASE_URL}lela-school-logo.webp`} alt="Lela Secondary School logo" />
          <div>
            <strong>Lela Secondary School</strong>

          </div>
        </div>

        <nav onClick={()=>setMenuOpen(false)} className="module-nav" aria-label="Main navigation">
          <button
            className={activeModule === "dashboard" ? "nav-item active" : "nav-item"}
            onClick={() => {
              setActiveModule("dashboard");
            }}
          >
            <Home size={18}/> Home
          </button>
          {admin&&<button className={activeModule==="accounts"?"nav-item active":"nav-item"} onClick={()=>{setQuery("");setActiveModule("accounts")}}><ShieldCheck size={18}/>User accounts</button>}
          {dashboard.modules.map((module) => {
            const Icon = iconMap[module.icon] ?? Boxes;
            return (
              <button
                key={module.key}
                className={activeModule === module.key ? "nav-item active" : "nav-item"}
                onClick={() => {
                  setQuery(""); if (module.key !== activeModule) setRecords([]); setActiveModule(module.key);
                }}
              >
                <Icon size={18} />
                {module.label}
              </button>
            );
          })}
        </nav>
      </aside>
      <div className="workspace">
        <header className="site-header">
        <div className="topbar">
          <button className="icon-button mobile-only" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="sidebar" onClick={()=>setMenuOpen(true)}><Menu size={20}/></button>
          <div className="page-heading">
            <p className="eyebrow">Lela Secondary School</p>
            <h1>{activeModule === "dashboard" ? "Home" : activeModule==="accounts"?"User accounts":selectedModule?.label}</h1>
          </div>
          <div className="topbar-actions">
            <div className="notice-pill">
              <Bell size={16} />
              <span>{notice}</span>
            </div>
            <button className="icon-button" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle theme">
              {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
            </button>
            <div className="user-chip">
              <span>{user.avatarInitials}</span>
              <div>
                <strong>{user.name}</strong>
                <small>{user.role.replaceAll("_", " ")}</small>
              </div>
            </div>
            <button className="icon-button" onClick={handleLogout} aria-label="Log out">
              <LogOut size={18} />
            </button>
          </div>
        </div>
        </header>

        <main>
          {token.startsWith("offline-") && <p role="status">Offline demo · Changes stay in this browser only.</p>}
          {admin && activeModule==="accounts"? <Accounts me={user.id} token={token} students={studentDirectory} logout={handleLogout}/> : activeModule === "dashboard" ? (
            <DashboardView data={dashboard} navigate={key=>{setRecords([]);setQuery("");setActiveModule(key)}} />
          ) : (
            <ModuleView key={activeModule} remove={token.startsWith("offline-")?undefined:async path=>{
              await apiRequest("/api/"+path,token,{method:"DELETE"});
              refresh(n=>n+1);
            }} canEdit={canEdit} canExport={permissions.includes("reports")}
              tools={(!query || activeModule!=="attendance") && <SchoolTools canEdit={canEdit} area={activeModule} rows={records} students={studentDirectory} role={user.role} token={token} reload={()=>refresh(n=>n+1)}/>}
              module={selectedModule}
              records={records}
              query={query}
              loading={loading}
              onQuery={setQuery}
              onExport={handleExport}
              canAdmitStudents={canEdit && activeModule === "students" && ["ADMIN", "PRINCIPAL", "TEACHER"].includes(user.role)}
              onAdmitStudent={handleStudentAdmission}
              userRole={user.role}
              students={studentDirectory}
              paymentHistory={paymentHistory}
              expenseRecords={expenseRecords}
              onWorkflow={handleWorkflow}
              onExpenseDecision={handleExpenseDecision}
            />
          )}
        </main>
      </div>
    </div>
  );
}

function LoginScreen({
  error,
  onLogin,
  theme,
  setTheme
}: {
  error: string;
  onLogin: (email: string, password: string) => Promise<void>;
  theme: Theme;
  setTheme: (theme: Theme) => void;
}) {
  const [email, setEmail] = useState(offlineDemo || import.meta.env.DEV ? "admin@lela.sch.ke" : "");
  const [password, setPassword] = useState(offlineDemo || import.meta.env.DEV ? "Admin@123" : "");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    await onLogin(email, password);
    setSubmitting(false);
  }

  return (
    <div className="login-shell">
      <button className="theme-float" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-label="Toggle theme">
        {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
      </button>
      <section className="login-panel">
        <div className="login-identity">
          <img className="large-crest" src={`${import.meta.env.BASE_URL}lela-school-logo.webp`} alt="Lela Secondary School logo" />
          <p className="eyebrow">Secure School Management</p>
          <h1>Lela Secondary School</h1>
        </div>

        <form className="login-card" onSubmit={submit}>
          <div>
            <p className="eyebrow">Welcome</p>
            <h2>Sign in</h2>
          </div>
          <label>
            Email
            <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" autoComplete="email" />
          </label>
          <label>
            Password
            <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" autoComplete="current-password" />
          </label>
          {error ? <div className="form-error">{error}</div> : null}
          <button className="primary-button" type="submit" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
            <ChevronRight size={18} />
          </button>
          {(offlineDemo || import.meta.env.DEV) && <div className="demo-grid">
            {demoAccounts.map(([role, demoEmail, demoPassword]) => (
              <button
                key={role}
                type="button"
                onClick={() => {
                  setEmail(demoEmail);
                  setPassword(demoPassword);
                }}
              >
                {role}
              </button>
            ))}
          </div>}
        </form>
      </section>
    </div>
  );
}

function DashboardView({ data, navigate }: { data: DashboardData; navigate:(key:string)=>void }) {
  return (
    <div className="dashboard-grid">
      <section className="school-hero" aria-label="Lela Secondary School">
        <img src={`${import.meta.env.BASE_URL}school-gate.webp`} alt="The entrance gate of Lela Secondary School" />
        <div className="school-hero-copy">
          <p className="eyebrow">Welcome to</p>
          <h2>{data.school.name}</h2>
          <p>{data.school.motto}</p>
        </div>
      </section>

      <nav className="school-shortcuts" aria-label="Quick access">
        {data.modules.filter(m=>["students","teachers","academics","attendance","finance","portal"].includes(m.key)).map(m=>
          <button key={m.key} onClick={()=>navigate(m.key)}>{m.label}<ChevronRight size={16}/></button>)}
      </nav>
      <section className="metric-grid">
        {data.metrics.map((metric) => (
          <article className={`metric-card metric-${metric.tone}`} key={metric.label}>
            <span>{metric.label}</span>
            <strong>{metric.value}</strong>
            <small>{metric.trend}</small>
          </article>
        ))}
      </section>
    </div>
  );
}

function ModuleView({
  remove,
  canEdit,canExport,
  tools,
  module,
  records,
  query,
  loading,
  onQuery,
  onExport,
  canAdmitStudents,
  onAdmitStudent,
  userRole,
  students,
  paymentHistory,
  expenseRecords,
  onWorkflow,
  onExpenseDecision
}: {
  remove?:(path:string)=>Promise<void>;
  canEdit:boolean; canExport:boolean;
  tools: React.ReactNode;
  module?: ModuleItem;
  records: RecordRow[];
  query: string;
  loading: boolean;
  onQuery: (query: string) => void;
  onExport: (format: "pdf" | "excel") => Promise<boolean>;
  canAdmitStudents: boolean;
  onAdmitStudent: (admission: StudentAdmission) => Promise<RecordRow>;
  userRole: Role;
  students: RecordRow[];
  paymentHistory: RecordRow[];
  expenseRecords: RecordRow[];
  onWorkflow: (kind: WorkflowKind, values: WorkflowValues, existing?: RecordRow) => Promise<RecordRow>;
  onExpenseDecision: (record: RecordRow, action: "approve" | "reject") => Promise<void>;
}) {
  const [selectedRecord, setSelectedRecord] = useState<RecordRow | null>(null);
  const [exportStatus, setExportStatus] = useState("Ready");
  const [admissionOpen, setAdmissionOpen] = useState(false);
  const [workflow, setWorkflow] = useState<{ kind: WorkflowKind; record?: RecordRow } | null>(null);

  useEffect(() => {
    if (!selectedRecord) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setSelectedRecord(null);
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [selectedRecord]);

  async function exportRecords(format: "pdf" | "excel") {
    setExportStatus("Preparing...");
    const downloaded = await onExport(format);
    setExportStatus(downloaded ? "Downloaded" : "Unavailable");
  }

  const columns = useMemo(() => {
    const first = records[0] ?? {};
    return Object.keys(first).filter((key) => key !== "id").slice(0, 8);
  }, [records]);
  const Icon = module ? iconMap[module.icon] ?? Boxes : Boxes;
  const canManageTeachers = canEdit && ["ADMIN","PRINCIPAL"].includes(userRole);
  const canTeach = canEdit && (canManageTeachers || userRole === "TEACHER");
  const canManagePayments = canEdit && userRole === "ACCOUNTANT";
  const canViewFinance = ["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT"].includes(userRole);
  const canApproveExpenses = canEdit && ["PRINCIPAL","DEPUTY_PRINCIPAL"].includes(userRole);
  function deletion(path:string,row:RecordRow) {
    if(!remove || !canEdit || !(path.startsWith("finance/") ? canManagePayments :
      userRole==="ADMIN" && ["students","teachers","attendance","academics","timetable"].includes(path))) return null;
    const label=[row.name,row.student,row.subject,row.date,row.reference,row.description,row.amount].filter(Boolean).join(" · ");
    return <button className="row-action delete-action" onClick={async()=>{
      const detail=path==="teachers"?" This also removes the linked teacher login.":path==="finance/payments"?" This reverses the payment.":"";
      if(!window.confirm("Permanently delete "+label+"?"+detail)) return;
      try { await remove(path+"/"+encodeURIComponent(String(row.id))); setSelectedRecord(null); }
      catch(e){window.alert(e instanceof Error?e.message:"Unable to delete record")}
    }}>Delete</button>
  }
  const workflowAction = module?.key === "teachers" && canManageTeachers
    ? { kind: "teacher" as const, label: "Add Teacher" }
    : module?.key === "attendance" && canTeach
      ? { kind: "attendance" as const, label: "Record Attendance" }
      : module?.key === "academics" && canTeach
        ? { kind: "academics" as const, label: "Record Academic Result" }
        : module?.key === "finance" && canManagePayments
          ? { kind: "payment" as const, label: "Record Fee Payment" }
          : null;

  return (
    <div className="module-workspace">
      <section className="module-toolbar">
        <div className="module-title">
          <span className="module-icon">
            <Icon size={20} />
          </span>
          <div>
            <p className="eyebrow">Module</p>
            <h2>{module?.label}</h2>
          </div>
        </div>
        <div className="search-box">
          <Search size={18} />
          <input value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Search records" />
        </div>
        {canExport&&<><button className="secondary-button" type="button" onClick={() => void exportRecords("excel")}>
          <FileSpreadsheet size={17} />
          Excel
        </button>
        <button className="secondary-button" type="button" onClick={() => void exportRecords("pdf")}>
          <Download size={17} />
          PDF
        </button>
        </>}
        {canAdmitStudents ? (
          <button className="primary-button admission-button" type="button" onClick={() => setAdmissionOpen(true)}>
            Admit Student
          </button>
        ) : null}
        {workflowAction ? (
          <button className="primary-button workflow-button" type="button" onClick={() => setWorkflow({ kind: workflowAction.kind })}>
            {workflowAction.label}
          </button>
        ) : null}
        {module?.key === "finance" && canManagePayments ? (
          <button className="secondary-button workflow-button" type="button" onClick={() => setWorkflow({ kind: "expense" })}>Record Expense / Purchase</button>
        ) : null}
      </section>

      {tools}
      <section className="record-summary">
        <article>
          <span>Total Records</span>
          <strong>{records.length}</strong>
        </article>
        <article>
          <span>Filtered View</span>
          <strong>{query ? "On" : "All"}</strong>
        </article>
        <article>
          <span>Export Status</span>
          <strong>{exportStatus}</strong>
        </article>
      </section>

      <section className="table-panel">
        {loading ? (
          <div className="empty-state">Loading records...</div>
        ) : records.length === 0 ? (
          <div className="empty-state">No records found</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {columns.map((column) => (
                    <th key={column}>{column.replace(/([A-Z])/g, " $1")}</th>
                  ))}
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={String(record.id ?? JSON.stringify(record))}>
                    {columns.map((column) => (
                      <td key={column}>{formatCell(column, record[column])}</td>
                    ))}
                    <td>
                      <button className="row-action" type="button" onClick={() => setSelectedRecord(record)}>
                        Open
                      </button>
                      {deletion(module?.key??"",record)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {module?.key === "finance" && canViewFinance ? (
        <section className="table-panel payment-history-panel">
          <div className="table-section-heading">
            <h3>Student fee payments</h3>
            <span>{paymentHistory.length} records</span>
          </div>
          {paymentHistory.length ? (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Student</th><th>Amount</th><th>Method</th><th>Reference</th><th>Date</th><th>Status</th><th>Action</th></tr></thead>
                <tbody>{paymentHistory.map((payment) => (
                  <tr key={String(payment.id)}>
                    <td>{String(payment.student ?? "")}</td>
                    <td>{formatCell("amount", payment.amount)}</td>
                    <td>{String(payment.method ?? "")}</td>
                    <td>{String(payment.reference ?? "")}</td>
                    <td>{String(payment.paidAt ?? "")}</td>
                    <td>{formatCell("status", payment.status)}</td>
                    <td className="row-actions-cell">
                      <button className="row-action" type="button" onClick={() => printPaymentReceipt(payment)}>Print receipt</button>
                      {deletion("finance/payments",payment)}
                      {canManagePayments ? <button className="row-action" type="button" onClick={() => setWorkflow({ kind: "payment", record: payment })}>Edit</button> : null}
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <div className="empty-state compact-empty">No student payments submitted yet</div>}
        </section>
      ) : null}
      {module?.key === "finance" && canViewFinance ? (
        <section className="table-panel expense-panel">
          <div className="table-section-heading">
            <h3>Expenses and purchases</h3>
            <span>{expenseRecords.length} records</span>
          </div>
          {expenseRecords.length ? (
            <div className="table-scroll">
              <table>
                <thead><tr><th>Type</th><th>Category</th><th>Description</th><th>Vendor</th><th>Amount</th><th>Recorded by</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{expenseRecords.map((expense) => {
                  const pending = expense.status === "Pending Approval";
                  return <tr key={String(expense.id)}>
                    <td>{String(expense.recordType ?? "Expense")}</td>
                    <td>{String(expense.category ?? "")}</td>
                    <td>{String(expense.description ?? "")}</td>
                    <td>{String(expense.vendor ?? "")}</td>
                    <td>{formatCell("amount", expense.amount)}</td>
                    <td>{String(expense.recordedBy ?? "")}</td>
                    <td>{formatCell("status", expense.status)}</td>
                    <td className="row-actions-cell">
                      {pending && deletion("finance/expenses",expense)}
                      {canManagePayments && pending ? <button className="row-action" type="button" onClick={() => setWorkflow({ kind: "expense", record: expense })}>Edit</button> : null}
                      {canApproveExpenses && pending ? <>
                        <button className="row-action approve-action" type="button" onClick={() => void onExpenseDecision(expense, "approve")}>Approve</button>
                        <button className="row-action reject-action" type="button" onClick={() => void onExpenseDecision(expense, "reject")}>Reject</button>
                      </> : null}
                      {!canManagePayments && !canApproveExpenses ? <span>—</span> : null}
                      {(canManagePayments || canApproveExpenses) && !pending ? <span>Reviewed</span> : null}
                    </td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          ) : <div className="empty-state compact-empty">No expenses or purchases recorded</div>}
        </section>
      ) : null}
      {selectedRecord ? (
        <div className="modal-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setSelectedRecord(null);
        }}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="record-detail-title">
            <header className="modal-header">
              <div>
                <p className="eyebrow">{module?.label} record</p>
                <h2 id="record-detail-title">Record details</h2>
              </div>
              <button className="icon-button" type="button" onClick={() => setSelectedRecord(null)} aria-label="Close record details">
                <X size={18} />
              </button>
            </header>
            <dl className="record-details">
              {Object.entries(selectedRecord).filter(([key]) => key !== "id").map(([key, value]) => (
                <div key={key}>
                  <dt>{key.replace(/([A-Z])/g, " $1")}</dt>
                  <dd>{formatCell(key, value)}</dd>
                </div>
              ))}
            </dl>
            {((module?.key === "teachers" && canManageTeachers) || ((module?.key === "attendance" || module?.key === "academics") && canTeach && Boolean(selectedRecord.studentId))) ? (
              <footer className="modal-actions detail-actions">
                <button className="primary-button" type="button" onClick={() => {
                  const kind = module?.key === "teachers" ? "teacher" : module?.key === "attendance" ? "attendance" : "academics";
                  setSelectedRecord(null);
                  setWorkflow({ kind, record: selectedRecord });
                }}>Edit record</button>
              </footer>
            ) : null}
          </section>
        </div>
      ) : null}
      {admissionOpen ? (
        <StudentAdmissionModal onClose={() => setAdmissionOpen(false)} onSubmit={onAdmitStudent} />
      ) : null}
      {workflow ? (
        <WorkflowModal
          kind={workflow.kind}
          record={workflow.record}
          students={students}
          onClose={() => setWorkflow(null)}
          onSubmit={(values) => onWorkflow(workflow.kind, values, workflow.record)}
        />
      ) : null}
    </div>
  );
}

function StudentAdmissionModal({
  onClose,
  onSubmit
}: {
  onClose: () => void;
  onSubmit: (admission: StudentAdmission) => Promise<RecordRow>;
}) {
  const [name, setName] = useState("");
  const [className, setClassName] = useState<StudentAdmission["className"]>("Grade 10");
  const [stream, setStream] = useState("");
  const [gender, setGender] = useState("Female");
  const [guardian, setGuardian] = useState("");
  const [guardianPhone, setGuardianPhone] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await onSubmit({ name: name.trim(), className, stream: stream.trim(), gender, guardian: guardian.trim(), guardianPhone: guardianPhone.trim() });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not admit student");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <form className="modal admission-modal" role="dialog" aria-modal="true" aria-labelledby="admission-title" onSubmit={submit}>
        <header className="modal-header">
          <div>
            <p className="eyebrow">Student records</p>
            <h2 id="admission-title">Admit a student</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} disabled={submitting} aria-label="Close admission form">
            <X size={18} />
          </button>
        </header>
        <div className="admission-fields">
          <label>Student name<input required autoFocus value={name} onChange={(event) => setName(event.target.value)} /></label>
          <label>Grade<select value={className} onChange={(event) => setClassName(event.target.value as StudentAdmission["className"])}>
            <option>Grade 10</option><option>Grade 11</option><option>Grade 12</option>
          </select></label>
          <label>Stream<input required value={stream} onChange={(event) => setStream(event.target.value)} placeholder="e.g. Green" /></label>
          <label>Gender<select value={gender} onChange={(event) => setGender(event.target.value)}><option>Female</option><option>Male</option></select></label>
          <label>Guardian name<input value={guardian} onChange={(event) => setGuardian(event.target.value)} /></label>
          <label>Guardian phone<input type="tel" value={guardianPhone} onChange={(event) => setGuardianPhone(event.target.value)} /></label>
        </div>
        {error ? <div className="form-error">{error}</div> : null}
        <footer className="modal-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={submitting}>Cancel</button>
          <button className="primary-button" type="submit" disabled={submitting}>{submitting ? "Saving..." : "Complete admission"}</button>
        </footer>
      </form>
    </div>
  );
}

function WorkflowModal({
  kind,
  record,
  students,
  onClose,
  onSubmit
}: {
  kind: WorkflowKind;
  record?: RecordRow;
  students: RecordRow[];
  onClose: () => void;
  onSubmit: (values: WorkflowValues) => Promise<RecordRow>;
}) {
  const editing = Boolean(record);
  const linkedStudent = students.find((student) => student.name === record?.student);
  const [values, setValues] = useState<WorkflowValues>(() => ({
    name: String(record?.name ?? ""),
    email: String(record?.email ?? ""),
    password: "",
    role: String(record?.role ?? "Class Teacher"),
    subjects: Array.isArray(record?.subjects) ? record.subjects.join(", ") : "",
    classes: Array.isArray(record?.classes) ? record.classes.join(", ") : "",
    studentId: String(record?.studentId ?? linkedStudent?.id ?? ""),
    date: String(record?.date ?? new Date().toLocaleDateString("sv-SE",{timeZone:"Africa/Nairobi"})),
    status: String(record?.status ?? "Present"),
    remarks: String(record?.remarks ?? ""),
    subject: String(record?.subject ?? ""),
    assessment: String(record?.item ?? ""),
    score: String(record?.score ?? ""),
    amount: String(record?.amount ?? ""),
    method: String(record?.method ?? "M-Pesa"),
    reference: String(record?.reference ?? ""),
    recordType: String(record?.recordType ?? "Expense"),
    category: String(record?.category ?? ""),
    description: String(record?.description ?? ""),
    vendor: String(record?.vendor ?? "")
  }));
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const titles: Record<WorkflowKind, string> = {
    teacher: editing ? "Edit teacher assignments" : "Onboard a teacher",
    attendance: editing ? "Edit attendance" : "Record student attendance",
    academics: editing ? "Edit academic result" : "Record academic result",
    payment: editing ? "Edit payment" : "Submit student payment",
    expense: editing ? "Edit pending expense or purchase" : "Record an expense or purchase"
  };

  const fields: Array<{ key: string; label: string; type?: string; required?: boolean; options?: string[]; studentOptions?: boolean }> = kind === "teacher"
    ? [
        { key: "name", label: "Teacher name", required: true },
        ...(!editing ? [{ key: "email", label: "Login email", type: "email", required: true }] : []),
        ...(!editing ? [{ key: "password", label: "Temporary password", type: "password", required: true }] : []),
        { key: "role", label: "Staff title", required: true },
        { key: "subjects", label: "Subjects (comma separated)" },
        { key: "classes", label: "Grade and stream assignments (comma separated)" }
      ]
    : kind === "attendance"
      ? [
          ...(!editing ? [{ key: "studentId", label: "Student", required: true, studentOptions: true }] : []),
          { key: "date", label: "Date", type: "date", required: true },
          { key: "status", label: "Attendance", options: ["Present", "Absent", "Late", "Excused"], required: true },
          { key: "remarks", label: "Remarks" }
        ]
      : kind === "academics"
        ? [
            ...(!editing ? [{ key: "studentId", label: "Student", required: true, studentOptions: true }] : []),
            { key: "subject", label: "Subject", required: true },
            { key: "assessment", label: "Assessment", required: true },
            { key: "score", label: "Score (0–100)", type: "number", required: true },
            { key: "remarks", label: "Remarks" }
          ]
        : kind === "payment" ? [
            ...(!editing ? [{ key: "studentId", label: "Student", required: true, studentOptions: true }] : []),
            { key: "amount", label: "Amount (KES)", type: "number", required: true },
            { key: "method", label: "Payment method", options: ["M-Pesa", "Cash", "Bank transfer", "Cheque"], required: true },
            { key: "reference", label: "Receipt or transaction reference" }
          ] : [
            { key: "recordType", label: "Record type", options: ["Expense", "Purchase"], required: true },
            { key: "category", label: "Category", required: true },
            { key: "description", label: "Description", required: true },
            { key: "vendor", label: "Supplier / payee" },
            { key: "amount", label: "Amount (KES)", type: "number", required: true }
          ];

  function updateField(key: string, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not save this record");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <form className="modal workflow-modal" role="dialog" aria-modal="true" aria-labelledby="workflow-title" onSubmit={submit}>
        <header className="modal-header">
          <div><p className="eyebrow">School management</p><h2 id="workflow-title">{titles[kind]}</h2></div>
          <button className="icon-button" type="button" onClick={onClose} disabled={submitting} aria-label="Close form"><X size={18} /></button>
        </header>
        <div className="workflow-fields">
          {fields.map((field) => (
            <label key={field.key}>
              {field.label}
              {field.studentOptions ? (
                <select required value={values[field.key] ?? ""} onChange={(event) => updateField(field.key, event.target.value)}>
                  <option value="">Choose a student</option>
                  {students.filter((student) => student.status !== "Alumni").map((student) => <option key={String(student.id)} value={String(student.id)}>{String(student.name)} · {String(student.className ?? "")}</option>)}
                </select>
              ) : field.options ? (
                <select required={field.required} value={values[field.key] ?? ""} onChange={(event) => updateField(field.key, event.target.value)}>
                  {field.options.map((option) => <option key={option}>{option}</option>)}
                </select>
              ) : (
                <input required={field.required} minLength={field.key === "password" ? 8 : undefined} type={field.type ?? "text"} min={field.key === "amount" ? "0.01" : field.key === "score" ? "0" : undefined} max={field.key === "score" ? "100" : undefined} step={field.key === "amount" || field.key === "score" ? "0.01" : undefined} value={values[field.key] ?? ""} onChange={(event) => updateField(field.key, event.target.value)} />
              )}
            </label>
          ))}
        </div>
        {error ? <div className="form-error">{error}</div> : null}
        <footer className="modal-actions">
          <button className="secondary-button" type="button" disabled={submitting} onClick={onClose}>Cancel</button>
          <button className="primary-button" type="submit" disabled={submitting}>{submitting ? "Saving..." : editing ? "Save changes" : "Submit"}</button>
        </footer>
      </form>
    </div>
  );
}

function BarSeries({ data, suffix = "" }: { data: Array<{ label: string; value: number }>; suffix?: string }) {
  const max = Math.max(...data.map((item) => item.value), 100);

  return (
    <div className="bar-series">
      {data.map((item) => (
        <div className="bar-row" key={item.label}>
          <span>{item.label}</span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(item.value / max) * 100}%` }} />
          </div>
          <strong>{item.value}{suffix}</strong>
        </div>
      ))}
    </div>
  );
}
