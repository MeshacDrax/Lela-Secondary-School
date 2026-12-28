import bcrypt from "bcryptjs";
import { metrics, grade } from "../data/views";
import { read, write } from "../data/database";
import { Router } from "express";
import { nanoid } from "nanoid";
import { secondaryGrades, type Role } from "@lela/shared";
import {
  dashboardMetrics,
  moduleDefinitions,
  notifications,
  schoolProfile,
  type DemoModuleKey
} from "../data/demoData";
import { registerTeacherAccount, updateTeacherAccountName } from "./auth";
import { authorize, requireAuth, verifyToken } from "../middleware/auth";
import { ApiError } from "../middleware/error";

const router = Router();

const leadership: Role[] = ["ADMIN", "PRINCIPAL"];
const teachingStaff: Role[] = ["ADMIN", "PRINCIPAL", "TEACHER"];
const financeViewRoles: Role[] = ["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT"];
const expenseApprovers: Role[] = ["PRINCIPAL", "DEPUTY_PRINCIPAL"];

function textList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string" && Boolean(item.trim())).map((item) => item.trim());
  if (typeof value === "string") return value.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function canAccess(role: Role, moduleKey: DemoModuleKey) {
  const module = moduleDefinitions.find((item) => item.key === moduleKey);
  return Boolean(module?.roles.includes(role));
}

function visibleModules(role: Role) {
  return moduleDefinitions.filter((module) => module.roles.includes(role));
}

function filterRecords(records: unknown[], query: string | undefined) {
  if (!query) {
    return records;
  }

  const normalized = query.toLowerCase();
  return records.filter((record) => JSON.stringify(record).toLowerCase().includes(normalized));
}

function reportValue(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(reportValue).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function xmlEscape(value: unknown) {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
  return reportValue(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").replace(/[&<>"']/g, (character) => entities[character] ?? character);
}

function toExcelXml(records: unknown[]) {
  const rows = records as Record<string, unknown>[];
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  if (!headers.length) headers.push("Message");
  const worksheetRows = [
    `<Row>${headers.map((header) => `<Cell><Data ss:Type="String">${xmlEscape(header)}</Data></Cell>`).join("")}</Row>`,
    ...(rows.length
      ? rows.map((row) => `<Row>${headers.map((header) => {
          const value = row[header];
          const type = typeof value === "number" && Number.isFinite(value) ? "Number" : "String";
          return `<Cell><Data ss:Type="${type}">${xmlEscape(value)}</Data></Cell>`;
        }).join("")}</Row>`)
      : [`<Row><Cell><Data ss:Type="String">No matching records</Data></Cell></Row>`])
  ].join("");
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>${worksheetRows}</Table></Worksheet></Workbook>`;
}

function createSimplePdf(title: string, records: unknown[]) {
  const ascii = (value: unknown) => reportValue(value).replace(/[^\x20-\x7E]/g, "?");
  const escapePdf = (value: string) => value.replace(/([\\()])/g, "\\$1");
  const lines = [
    "Lela Secondary School",
    title,
    `Generated: ${new Date().toISOString()}`,
    `Records: ${records.length}`,
    "",
    ...records.flatMap((record, index) => [
      `Record ${index + 1}`,
      ...Object.entries(record as Record<string, unknown>).map(([key, value]) => `  ${key}: ${ascii(value)}`),
      ""
    ])
  ].map((line) => ascii(line).slice(0, 115));
  const pageLines = Array.from({ length: Math.max(1, Math.ceil(lines.length / 48)) }, (_, index) => lines.slice(index * 48, (index + 1) * 48));
  const firstPageId = 3;
  const fontId = firstPageId + pageLines.length * 2;
  const pageIds = pageLines.map((_, index) => firstPageId + index * 2);
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`
  ];

  pageLines.forEach((page, index) => {
    const pageId = firstPageId + index * 2;
    const contentId = pageId + 1;
    const commands = page.map((line, lineIndex) => `${lineIndex === 0 ? "" : "T* "}(${escapePdf(line)}) Tj`).join("\n");
    const stream = `BT\n/F1 9 Tf\n13 TL\n48 756 Td\n${commands}\nET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`);
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    const objectId = index + 1;
    offsets[objectId] = Buffer.byteLength(pdf, "ascii");
    pdf += `${objectId} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "ascii");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let objectId = 1; objectId <= objects.length; objectId += 1) {
    pdf += `${String(offsets[objectId]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "ascii");
}

router.get("/school", (_req, res) => {
  res.json({ data: schoolProfile });
});

router.get("/dashboard", requireAuth, read((school, req, res) => {
  const { moduleData } = school;
  const modules = visibleModules(req.user!.role);

  res.json({
    data: {
      school: schoolProfile,
      metrics: metrics(school, req.user!),
      modules,
      quickActions: [
        "Register student",
        "Record attendance",
        "Generate report card",
        "Send announcement",
        "Export finance report",
        "Run backup check"
      ],
      charts: { attendance: [], performance: [] },
      notifications: [],
      aiHighlights: canAccess(req.user!.role,"aiInsights") ? moduleData.aiInsights : []
    }
  });
}));

router.get("/modules", requireAuth, (req, res) => {
  res.json({ data: visibleModules(req.user!.role) });
});

router.get("/search", requireAuth, read(({ moduleData }, req, res, next) => {
  try {
    const q = String(req.query.q ?? "").trim();
    const role = req.user!.role;
    const results = Object.entries(moduleData)
      .filter(([key]) => canAccess(role, key as DemoModuleKey))
      .flatMap(([moduleKey, records]) =>
        filterRecords(records, q).slice(0, 8).map((record) => ({
          module: moduleKey,
          record
        }))
      );

    res.json({ data: results, meta: { query: q, count: results.length } });
  } catch (error) {
    next(error);
  }
}));

router.get("/reports/:module", requireAuth, read(({ expenses, finance, moduleData, paymentTransactions }, req, res, next) => {
  try {
    const moduleKey = req.params.module as DemoModuleKey;
    const format = String(req.query.format ?? "json");

    if (!moduleData[moduleKey]) {
      throw new ApiError(404, "Unknown report module");
    }

    if (!canAccess(req.user!.role, moduleKey)) {
      throw new ApiError(403, "You do not have permission to export this report");
    }

    const sourceRecords = moduleKey === "finance" && financeViewRoles.includes(req.user!.role)
      ? [
          ...finance.map((record) => ({ reportSection: "Student fee account", ...record })),
          ...paymentTransactions.map((record) => ({ reportSection: "Fee payment", ...record })),
          ...expenses.map((record) => ({ reportSection: "Expense or purchase", ...record }))
        ]
      : moduleData[moduleKey];
    const records = filterRecords(sourceRecords, String(req.query.q ?? ""));
    const filename = `${moduleKey}-report`;

    if (format === "excel") {
      res.setHeader("Content-Type", "application/vnd.ms-excel; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.xls"`);
      return res.send(toExcelXml(records));
    }

    if (format === "pdf") {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}.pdf"`);
      return res.send(createSimplePdf(`${moduleKey.toUpperCase()} Report`, records));
    }

    return res.json({
      data: records,
      meta: {
        module: moduleKey,
        generatedAt: new Date().toISOString(),
        count: records.length
      }
    });
  } catch (error) {
    next(error);
  }
}));

router.get("/finance/expenses", requireAuth, authorize(financeViewRoles), read(({ expenses }, _req, res) => {
  res.json({ data: expenses });
}));

router.post("/finance/expenses", requireAuth, authorize(["ACCOUNTANT"]), write(201, ({ auditLogs, expenses }, req) => {
  const { recordType, category, description, amount, vendor } = req.body ?? {};
  const numericAmount = Number(amount);
  if (!(["Expense", "Purchase"].includes(recordType)) || typeof category !== "string" || !category.trim() || typeof description !== "string" || !description.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new ApiError(400, "Expense or purchase type, category, description, and a positive amount are required");
  }
  const record = {
    id: `exp-${nanoid(8)}`,
    recordType,
    category: category.trim(),
    description: description.trim(),
    vendor: typeof vendor === "string" ? vendor.trim() : "",
    amount: numericAmount,
    status: "Pending Approval",
    recordedBy: req.user!.name,
    submittedAt: new Date().toISOString()
  };
  expenses.unshift(record);
  auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user!.name, action: `Submitted ${record.recordType.toLowerCase()} for approval`, module: "Finance", timestamp: new Date().toISOString(), severity: "Info" });
  return record;
}));

router.put("/finance/expenses/:id", requireAuth, write(200, ({ auditLogs, expenses }, req) => {
  const record = expenses.find((item) => item.id === req.params.id);
  if (!record) throw new ApiError(404, "Expense or purchase record not found");

  if (req.user?.role === "ACCOUNTANT") {
    if (record.status !== "Pending Approval") throw new ApiError(409, "Only pending expense and purchase records can be edited");
    const { recordType, category, description, amount, vendor } = req.body ?? {};
    const numericAmount = Number(amount);
    if (!(["Expense", "Purchase"].includes(recordType)) || typeof category !== "string" || !category.trim() || typeof description !== "string" || !description.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      throw new ApiError(400, "Expense or purchase type, category, description, and a positive amount are required");
    }
    Object.assign(record, { recordType, category: category.trim(), description: description.trim(), amount: numericAmount, vendor: typeof vendor === "string" ? vendor.trim() : "", updatedAt: new Date().toISOString() });
    auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user!.name, action: `Edited pending ${String(record.recordType).toLowerCase()}`, module: "Finance", timestamp: new Date().toISOString(), severity: "Info" });
    return record;
  }

  if (!req.user || !expenseApprovers.includes(req.user.role)) {
    throw new ApiError(403, "Only the Principal or Deputy Principal can approve expenses and purchases");
  }
  if (record.status !== "Pending Approval") throw new ApiError(409, "This expense or purchase has already been reviewed");
  const { action, note } = req.body ?? {};
  if (action !== "approve" && action !== "reject") throw new ApiError(400, "Approval action must be approve or reject");
  Object.assign(record, {
    status: action === "approve" ? "Approved" : "Rejected",
    reviewedBy: req.user.name,
    reviewedAt: new Date().toISOString(),
    approvalNote: typeof note === "string" ? note.trim() : ""
  });
  auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user.name, action: `${action === "approve" ? "Approved" : "Rejected"} ${String(record.recordType).toLowerCase()}: ${String(record.description)}`, module: "Finance", timestamp: new Date().toISOString(), severity: action === "approve" ? "Info" : "Warning" });
  return record;
}));

router.post("/finance/payments/mpesa/initiate", requireAuth, authorize(["ADMIN", "ACCOUNTANT", "PARENT"]), write(202, ({ paymentRequests }, req) => {
  const { phone, amount, studentId } = req.body;
  if(req.user!.role==="PARENT" && (!studentId || studentId!==req.user!.linkedStudentId)) throw new ApiError(403,"Invalid student");

  const request = {
    checkoutRequestId: `demo-${nanoid(10)}`,
    studentId,
    phone,
    amount,
    provider: "M-Pesa",
    status: "Integration-ready demo request accepted"
  };
  paymentRequests.push(request);
  return request;
}));

router.get("/realtime", async (req, res, next) => {
  try {
    const token = String(req.query.token ?? "");
    if (!token) {
      throw new ApiError(401, "Realtime stream requires token query parameter");
    }

    await verifyToken(token);

    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });

    res.write(`event: notification\ndata: ${JSON.stringify(notifications[0])}\n\n`);
    const interval = setInterval(() => {
      res.write(`event: heartbeat\ndata: ${JSON.stringify({ at: new Date().toISOString() })}\n\n`);
    }, 15000);

    req.on("close", () => clearInterval(interval));
  } catch (error) {
    next(error);
  }
});

router.get("/:module", requireAuth, read(({ moduleData }, req, res, next) => {
  try {
    const moduleKey = req.params.module as DemoModuleKey;
    const records = moduleData[moduleKey];

    if (!records) {
      throw new ApiError(404, "Unknown module");
    }

    if (!canAccess(req.user!.role, moduleKey)) {
      throw new ApiError(403, "You do not have permission to access this module");
    }

    res.json({
      data: filterRecords(records, String(req.query.q ?? "")),
      meta: {
        module: moduleKey,
        count: records.length
      }
    });
  } catch (error) {
    next(error);
  }
}));

router.post("/teachers", requireAuth, authorize(leadership), write(201, ({ auditLogs, teachers, users }, req) => {
  const { name, email, password } = req.body ?? {};
  const roleTitle = req.body?.roleTitle ?? req.body?.role;
  if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !/^\S+@\S+\.\S+$/.test(email) || typeof password !== "string" || password.length < 8 || typeof roleTitle !== "string" || !roleTitle.trim()) {
    throw new ApiError(400, "Name, valid email, a password of at least 8 characters, and staff title are required");
  }

  const account = registerTeacherAccount(users, name, email, password);
  if (!account) throw new ApiError(409, "A user with this email already exists");

  const teacher = {
    id: `tch-${nanoid(8)}`,
    userId: account.id,
    staffNumber: `LSS/T/${String(teachers.reduce((n,t)=>Math.max(n,Number(t.staffNumber.split("/").pop())||0),0) + 1).padStart(3, "0")}`,
    name: name.trim(),
    email: account.email,
    role: roleTitle.trim(),
    subjects: textList(req.body.subjects),
    classes: textList(req.body.classes),
    attendanceRate: 100,
    leaveDays: 0,
    payrollStatus: "Pending",
    performanceScore: 0
  };

  teachers.push(teacher);
  auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user!.name, action: `Onboarded teacher ${teacher.name}`, module: "Teachers", timestamp: new Date().toISOString(), severity: "Info" });
  return teacher;
}));

router.put("/teachers/:id", requireAuth, authorize(leadership), write(200, ({ auditLogs, teachers, users }, req) => {
  const teacher = teachers.find((record) => record.id === req.params.id);
  if (!teacher) throw new ApiError(404, "Teacher not found");
  const { name, role, subjects, classes } = req.body ?? {};
  if (typeof name !== "string" || !name.trim() || typeof role !== "string" || !role.trim()) {
    throw new ApiError(400, "Teacher name and staff title are required");
  }

  teacher.name = name.trim();
  updateTeacherAccountName(users, "userId" in teacher && typeof teacher.userId === "string" ? teacher.userId : undefined, teacher.name);
  teacher.role = role.trim();
  teacher.subjects = textList(subjects);
  teacher.classes = textList(classes);
  auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user!.name, action: `Updated teacher role or assignments for ${teacher.name}`, module: "Teachers", timestamp: new Date().toISOString(), severity: "Info" });
  return teacher;
}));

router.put("/students/:id", requireAuth, authorize(teachingStaff), write(200, ({students,finance,moduleData,auditLogs}, req) => {
  const s = students.find(row=>row.id===req.params.id);
  if (!s) throw new ApiError(404,"Student not found");
  const {name,className,stream,guardian,guardianPhone} = req.body;
  if (![name,stream,guardian,guardianPhone].every(v=>typeof v==="string") || !name.trim() || !secondaryGrades.includes(className))
    throw new ApiError(400,"Check student details");
  Object.assign(s,{name:name.trim(),className,stream,guardian,guardianPhone});
  for (const row of [...finance,...moduleData.academics,...moduleData.attendance] as Record<string,unknown>[])
    if (row.studentId===s.id) row.student=s.name;
  auditLogs.unshift({id:nanoid(),actor:req.user!.name,action:"Edited "+s.admissionNumber,module:"Students",timestamp:new Date().toISOString(),severity:"Info"});
  return s;
}));

router.post("/students/:id/parent", requireAuth, authorize(leadership), write(201, ({users,students},req)=>{
  const s = students.find(row=>row.id===req.params.id);
  const {email,password}=req.body;
  if (!s || !s.guardian || typeof email!=="string" || !/^\S+@\S+\.\S+$/.test(email) || typeof password!=="string" || password.length<12)
    throw new ApiError(400,"Provide a guardian, valid email and 12-character minimum password");
  if(users.some(u=>u.email.toLowerCase()===email.toLowerCase())) throw new ApiError(409,"Email already registered");
  users.push({id:nanoid(),email:email.toLowerCase(),name:s.guardian,role:"PARENT",avatarInitials:s.guardian.slice(0,2).toUpperCase(),linkedStudentId:s.id,passwordHash:bcrypt.hashSync(password,10)});
  return {email};
}));

router.put("/finance/fees/:id", requireAuth, authorize(["ADMIN","ACCOUNTANT"]), write(200, ({students,finance,auditLogs},req)=>{
  const f=finance.find(row=>row.id===req.params.id);
  const s=students.find(row=>row.id===f?.studentId);
  if(!f || !s) throw new ApiError(404,"Account unavailable");
  const {tuition,boarding,other}=req.body;
  if(![tuition,boarding,other].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=10000000)) throw new ApiError(400,"Use non-negative whole KES amounts");
  const billed=tuition+boarding+other;
  Object.assign(f,{tuition,boarding,other,billed,balance:Math.max(0,billed-f.paid),credit:Math.max(0,f.paid-billed)});
  s.feeBalance=f.balance;
  auditLogs.unshift({id:nanoid(),actor:req.user!.name,action:"Set fees for "+s.admissionNumber+" to KES "+billed,module:"Finance",timestamp:new Date().toISOString(),severity:"Info"});
  return f;
}));

router.post("/students", requireAuth, authorize([...leadership, "TEACHER"]), write(201, ({ auditLogs, finance, students }, req) => {
  if (
    typeof req.body?.name !== "string" ||
    !req.body.name.trim() ||
    !secondaryGrades.includes(req.body.className)
  ) {
    throw new ApiError(400, "Student name and a valid Grade 10, Grade 11, or Grade 12 class are required");
  }

  const id = `std-${nanoid(8)}`;
  let seq=students.length+1;
  while(students.some(s=>s.admissionNumber==="LELA/2026/"+seq || s.studentId==="LS-2026-"+String(seq).padStart(4,"0"))) seq++;
  const student = {
    id,
    admissionNumber: req.body.admissionNumber ?? `LELA/2026/${seq}`,
    studentId: req.body.studentId ?? `LS-2026-${String(seq).padStart(4, "0")}`,
    name: req.body.name.trim(),
    className: req.body.className,
    stream: req.body.stream ?? "",
    gender: req.body.gender ?? "",
    guardian: req.body.guardian ?? "",
    guardianPhone: req.body.guardianPhone ?? "",
    medicalInfo: req.body.medicalInfo ?? "",
    academicHistory: req.body.academicHistory ?? "",
    status: "Active",
    attendanceRate: 100,
    averageScore: 0,
    feeBalance: 0,
    disciplinePoints: 100,
  };

  if(students.some(s=>s.admissionNumber===student.admissionNumber || s.studentId===student.studentId)) throw new ApiError(409,"Student number already registered");
  students.push(student);
  finance.push({
    id: `fin-${nanoid(8)}`,
    studentId: student.id,
    student: student.name,
    term: schoolProfile.currentTerm,
    billed: 0,
    paid: 0,
    balance: 0,
    lastReceipt: "—",
    mpesaReady: true
  });
  auditLogs.unshift({
    id: `log-${nanoid(8)}`,
    actor: req.user!.name,
    action: `Registered student ${student.name}`,
    module: "Students",
    timestamp: new Date().toISOString(),
    severity: "Info"
  });

  return student;
}));

function validateDay(rows: unknown[], student: string, date: string, except?: unknown) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date)
    throw new ApiError(400,"Invalid attendance date");
  if ((rows as Record<string,unknown>[]).some(r=>r.studentId===student && r.date===date && r.id!==except))
    throw new ApiError(409,"Already marked for this date. Edit the existing entry.");
}

router.post("/attendance", requireAuth, authorize(teachingStaff), write(201, ({ moduleData, students }, req) => {
  const { studentId, status, date, remarks } = req.body ?? {};
  const student = students.find((record) => record.id === studentId);
  if (!student || !["Present", "Absent", "Late", "Excused"].includes(status) || typeof date !== "string") {
    throw new ApiError(400, "A valid student, date, and attendance status are required");
  }
  validateDay(moduleData.attendance,student.id,date);
  const record = {
    id: `att-${nanoid(8)}`,
    date,
    studentId: student.id,
    student: student.name,
    className: student.className,
    group: `${student.className} ${student.stream}`.trim(),
    status,
    remarks: typeof remarks === "string" ? remarks.trim() : "",
    recordedBy: req.user!.name
  };
  (moduleData.attendance as unknown[]).unshift(record);
  return record;
}));

router.put("/attendance/:id", requireAuth, authorize(teachingStaff), write(200, ({ moduleData }, req) => {
  const record = (moduleData.attendance as Array<Record<string, unknown>>).find((item) => item.id === req.params.id);
  const { status, date, remarks } = req.body ?? {};
  if (!record) throw new ApiError(404, "Attendance record not found");
  if (!(["Present", "Absent", "Late", "Excused"].includes(status)) || typeof date !== "string") {
    throw new ApiError(400, "A valid date and attendance status are required");
  }
  validateDay(moduleData.attendance,String(record.studentId),date,record.id);
  Object.assign(record, { status, date, remarks: typeof remarks === "string" ? remarks.trim() : "", updatedBy: req.user!.name });
  return record;
}));

router.post("/academics", requireAuth, authorize(teachingStaff), write(201, ({ moduleData, students }, req) => {
  const { studentId, subject, assessment, score, remarks } = req.body ?? {};
  const student = students.find((record) => record.id === studentId);
  const numericScore = Number(score);
  if (!student || typeof subject !== "string" || !subject.trim() || typeof assessment !== "string" || !assessment.trim() || String(score ?? "").trim()==="" || !Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100) {
    throw new ApiError(400, "Student, subject, assessment, and a score between 0 and 100 are required");
  }
  const record = {
    id: `aca-${nanoid(8)}`,
    studentId: student.id,
    student: student.name,
    className: student.className,
    subject: subject.trim(),
    item: assessment.trim(),
    score: numericScore, grade: grade(numericScore),
    remarks: typeof remarks === "string" ? remarks.trim() : "",
    status: "Submitted",
    recordedBy: req.user!.name
  };
  (moduleData.academics as unknown[]).unshift(record);
  return record;
}));

router.put("/academics/:id", requireAuth, authorize(teachingStaff), write(200, ({ moduleData }, req) => {
  const record = (moduleData.academics as Array<Record<string, unknown>>).find((item) => item.id === req.params.id);
  const { subject, assessment, score, remarks } = req.body ?? {};
  const numericScore = Number(score);
  if (!record) throw new ApiError(404, "Academic record not found");
  if (typeof subject !== "string" || !subject.trim() || typeof assessment !== "string" || !assessment.trim() || String(score ?? "").trim()==="" || !Number.isFinite(numericScore) || numericScore < 0 || numericScore > 100) {
    throw new ApiError(400, "Subject, assessment, and a score between 0 and 100 are required");
  }
  Object.assign(record, { subject: subject.trim(), item: assessment.trim(), score: numericScore, grade: grade(numericScore), remarks: typeof remarks === "string" ? remarks.trim() : "", updatedBy: req.user!.name });
  return record;
}));

router.get("/finance/payments", requireAuth, authorize(financeViewRoles), read(({ paymentTransactions }, _req, res) => {
  res.json({ data: paymentTransactions });
}));

function validateReceipt(rows: Record<string,unknown>[], method:string, ref:string, supplied:unknown, except?:unknown) {
  if (method.trim().toLowerCase()==="m-pesa" && (typeof supplied!=="string" || !/^[a-z0-9]{10}$/i.test(supplied.trim())))
    throw new ApiError(400,"Enter the 10-character M-Pesa confirmation code");
  if (rows.some(p=>p.id!==except && String(p.reference).toUpperCase()===ref.toUpperCase()))
    throw new ApiError(409,"Payment reference already recorded");
}

router.post("/finance/payments", requireAuth, authorize(["ACCOUNTANT"]), write(201, ({ auditLogs, finance, paymentTransactions, students }, req) => {
  const { studentId, amount, method, reference } = req.body ?? {};
  const student = students.find((record) => record.id === studentId);
  const account = finance.find((record) => record.studentId === studentId);
  const numericAmount = Number(amount);
  if (!student || !account || !Number.isFinite(numericAmount) || numericAmount <= 0 || typeof method !== "string" || !method.trim()) {
    throw new ApiError(400, "Student, positive payment amount, and payment method are required");
  }
  const payment = {
    id: `pay-${nanoid(8)}`,
    studentId: student.id,
    student: student.name,
    amount: numericAmount,
    method: method.trim(),
    reference: typeof reference === "string" && reference.trim() ? reference.trim() : `RCT-${Date.now()}`,
    paidAt: new Date().toISOString(),
    status: "Submitted",
    recordedBy: req.user!.name
  };
  validateReceipt(paymentTransactions,payment.method,payment.reference,reference);
  paymentTransactions.unshift(payment);
  account.paid += numericAmount;
  account.balance = Math.max(account.billed - account.paid, 0);
  account.lastReceipt = payment.reference;
  Object.assign(account,{credit:Math.max(0,account.paid-account.billed)});
  student.feeBalance = account.balance;
  auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user!.name, action: `Recorded fee payment ${payment.reference} for ${student.name}`, module: "Finance", timestamp: new Date().toISOString(), severity: "Info" });
  return payment;
}));

router.put("/finance/payments/:id", requireAuth, authorize(["ACCOUNTANT"]), write(200, ({ auditLogs, finance, paymentTransactions, students }, req) => {
  const payment = paymentTransactions.find((record) => record.id === req.params.id);
  const { amount, method, reference } = req.body ?? {};
  const numericAmount = Number(amount);
  if (!payment) throw new ApiError(404, "Payment record not found");
  if (!Number.isFinite(numericAmount) || numericAmount <= 0 || typeof method !== "string" || !method.trim()) {
    throw new ApiError(400, "Positive payment amount and payment method are required");
  }
  const account = finance.find((record) => record.studentId === payment.studentId);
  const student = students.find((record) => record.id === payment.studentId);
  if (!account || !student) throw new ApiError(404, "Student finance account not found");
  const previousAmount = Number(payment.amount);
  const nextReference = typeof reference === "string" && reference.trim() ? reference.trim() : String(payment.reference);
  validateReceipt(paymentTransactions,method,nextReference,reference,payment.id);
  Object.assign(payment, { amount: numericAmount, method: method.trim(), reference: nextReference, updatedBy: req.user!.name });
  account.paid += numericAmount - previousAmount;
  account.balance = Math.max(account.billed - account.paid, 0);
  account.lastReceipt = String(paymentTransactions.find(p=>p.studentId===payment.studentId)?.reference ?? nextReference);
  Object.assign(account,{credit:Math.max(0,account.paid-account.billed)});
  student.feeBalance = account.balance;
  auditLogs.unshift({ id: `log-${nanoid(8)}`, actor: req.user!.name, action: `Edited fee payment ${nextReference} for ${student.name}`, module: "Finance", timestamp: new Date().toISOString(), severity: "Info" });
  return payment;
}));

router.get("/finance/summary/balances", requireAuth, authorize(financeViewRoles), read(({ finance }, _req, res) => {
  const totalOutstanding = finance.reduce((sum, item) => sum + item.balance, 0);
  const totalBilled = finance.reduce((sum, item) => sum + item.billed, 0);
  const totalPaid = finance.reduce((sum, item) => sum + item.paid, 0);

  res.json({
    data: {
      totalOutstanding,
      totalBilled,
      totalPaid,
      collectionRate: totalBilled ? Math.round((totalPaid / totalBilled) * 100) : 0
    }
  });
}));

export { router as modulesRouter };

function lesson(edit: boolean) {
  return write(edit ? 200 : 201, ({ timetable }, req) => {
    const { day, start, end, subject, className, teacher, room } = req.body ?? {};
    const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if (![day,start,end,subject,className,teacher,room].every(x => typeof x==="string" && x.trim() && x.length<=100)
      || !["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].includes(day)
      || !time.test(start) || !time.test(end) || start>=end)
      throw new ApiError(400,"Enter lesson details and a valid time range");
    const id = edit ? String(req.params.id) : "tt-"+nanoid();
    const index = timetable.findIndex(t=>t.id===id);
    if (edit && index<0) throw new ApiError(404,"Lesson not found");
    const entry = {id, day, period:start+" - "+end, subject:subject.trim(), className:className.trim(), teacher:teacher.trim(), room:room.trim(), conflict:false};
    for (const t of timetable) {
      const [from,to] = t.period.split(" - ");
      if (t.id!==id && t.day===day && from<end && start<to &&
        (["teacher","room","className"] as const).some(k=>t[k].toLowerCase()===entry[k].toLowerCase()))
        throw new ApiError(409,"Teacher, class or room already booked");
    }
    if (edit) timetable[index]=entry;
    else timetable.push(entry);
    return entry;
  });
}
router.post("/timetable", requireAuth, authorize(leadership), lesson(false));
router.put("/timetable/:id", requireAuth, authorize(leadership), lesson(true));

const deletions = {
  students:"students", teachers:"teachers", attendance:"attendance", academics:"academics",
  timetable:"timetable", "finance/expenses":"expenses", "finance/payments":"paymentTransactions"
} as const;
for (const [path,key] of Object.entries(deletions)) {
  router.delete("/"+path+"/:id", requireAuth, authorize(path.startsWith("finance/") ? ["ACCOUNTANT"] : ["ADMIN"]),
    write(200,(s,req)=>{
      const rows = s[key] as unknown as Record<string,unknown>[];
      const index = rows.findIndex(r=>r.id===req.params.id);
      if(index<0) throw new ApiError(404,"Record not found");
      const row = rows[index];
      const id = row.id;
      if(key==="students"){
        const linked = [...s.attendance,...s.academics,...s.paymentTransactions,...s.paymentRequests] as Record<string,unknown>[];
        if(linked.some(r=>r.studentId===id) || s.users.some(u=>u.linkedStudentId===id)
          || s.finance.some(f=>f.studentId===id && (f.billed || f.paid)))
          throw new ApiError(409,"Student has linked records, accounts or fees");
        const i=s.finance.findIndex(f=>f.studentId===id);
        if(i>=0) s.finance.splice(i,1);
      }
      if(key==="teachers"){
        const i=s.users.findIndex(u=>u.id===row.userId);
        if(s.timetable.some(t=>t.teacher===row.name) || (i>=0 && s.users[i].role!=="TEACHER"))
          throw new ApiError(409,"Check the linked account and timetable before deleting");
        if(i>=0) s.users.splice(i,1);
      }
      if(key==="expenses" && row.status!=="Pending Approval")
        throw new ApiError(409,"Reviewed expenses cannot be deleted");
      if(key==="paymentTransactions"){
        const f=s.finance.find(a=>a.studentId===row.studentId);
        const student=s.students.find(a=>a.id===row.studentId);
        if(!f || !student || f.paid<Number(row.amount)) throw new ApiError(409,"Check the student balance");
        f.paid-=Number(row.amount);
        f.balance=Math.max(0,f.billed-f.paid);
        Object.assign(f,{credit:Math.max(0,f.paid-f.billed)});
        student.feeBalance=f.balance;
        f.lastReceipt=String(s.paymentTransactions.find(p=>p.studentId===row.studentId && p.id!==id)?.reference ?? "—");
      }
      rows.splice(index,1);
      s.auditLogs.unshift({id:nanoid(),actor:req.user!.name,module:key,action:"Deleted "+id+
        (row.amount ? " KES "+row.amount+" "+(row.reference??"") : ""),timestamp:new Date().toISOString(),severity:"Info"});
      return {id};
    }));
}
