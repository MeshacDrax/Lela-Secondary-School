export const fallbackDashboard = {
  school: {
    name: "Lela Secondary School",
    motto: "Discipline, Knowledge, Service",
    academicYear: "2026",
    currentTerm: "Term 2"
  },
  metrics: [
    { label: "Total Students", value: "1,284", trend: "+6.2% this year", tone: "green" },
    { label: "Attendance Today", value: "94.8%", trend: "+2.1% vs last week", tone: "gold" },
    { label: "Fee Collection", value: "KES 18.6M", trend: "82% of term target", tone: "green" },
    { label: "Academic Mean", value: "7.42", trend: "+0.38 from last CAT", tone: "blue" }
  ],
  quickActions: [
    "Register student",
    "Record attendance",
    "Generate report card",
    "Send announcement",
    "Export finance report",
    "Run backup check"
  ],
  charts: {
    attendance: [
      { label: "Mon", value: 93 },
      { label: "Tue", value: 95 },
      { label: "Wed", value: 91 },
      { label: "Thu", value: 96 },
      { label: "Fri", value: 94 }
    ],
    performance: [
      { label: "Grade 10", value: 64 },
      { label: "Grade 11", value: 71 },
      { label: "Grade 12", value: 76 }
    ]
  },
  modules: [
    { key: "students", label: "Students", icon: "GraduationCap" },
    { key: "teachers", label: "Teachers & Staff", icon: "UsersRound" },
    { key: "attendance", label: "Attendance", icon: "CalendarCheck" },
    { key: "academics", label: "Academics", icon: "BookOpenCheck" },
    { key: "finance", label: "Finance", icon: "ReceiptText" },
    { key: "communications", label: "Communication", icon: "MessagesSquare" }
  ],
  notifications: [
    { id: "not-001", title: "Exam moderation starts at 3:30 PM", tone: "gold", unread: true },
    { id: "not-002", title: "M-Pesa payment sync completed", tone: "green", unread: true }
  ],
  aiHighlights: [
    {
      id: "ai-001",
      student: "Brian Mutiso",
      risk: "High",
      prediction: "Likely to drop below 55 mean without literacy intervention",
      recommendation: "Assign reading mentor and weekly English formative check"
    }
  ]
};

export const fallbackRecords: Record<string, Array<Record<string, unknown>>> = {
  students: [
    {
      id: "std-1001",
      studentId: "LS-2026-0001",
      name: "Amani Were",
      className: "Grade 12",
      stream: "Green",
      guardian: "Joseph Were",
      attendanceRate: 96,
      averageScore: 82,
      feeBalance: 12800
    },
    {
      id: "std-1002",
      studentId: "LS-2026-0002",
      name: "Neema Akinyi",
      className: "Grade 11",
      stream: "Gold",
      guardian: "Rose Akinyi",
      attendanceRate: 98,
      averageScore: 88,
      feeBalance: 0
    },
    {
      id: "std-1003",
      studentId: "LS-2025-0119",
      name: "Brian Mutiso",
      className: "Grade 10",
      stream: "White",
      guardian: "Lydia Mutiso",
      attendanceRate: 89,
      averageScore: 61,
      feeBalance: 23600
    }
  ],
  finance: [
    { id: "fin-001", studentId: "std-1001", student: "Amani Were", billed: 52000, paid: 39200, balance: 12800, lastReceipt: "RCT-2026-2881" },
    { id: "fin-002", studentId: "std-1002", student: "Neema Akinyi", billed: 52000, paid: 52000, balance: 0, lastReceipt: "RCT-2026-2910" },
    { id: "fin-003", studentId: "std-1003", student: "Brian Mutiso", billed: 52000, paid: 28400, balance: 23600, lastReceipt: "RCT-2026-2733" }
  ]
};

export const fallbackExpenseRecords: Array<Record<string, unknown>> = [
  { id: "exp-001", recordType: "Expense", category: "Laboratory", description: "Physics practical materials", vendor: "Science Supplies Ltd", amount: 84000, status: "Approved", recordedBy: "Susan Kilonzo" },
  { id: "exp-002", recordType: "Purchase", category: "Transport", description: "Bus maintenance", vendor: "Lela Motors", amount: 126000, status: "Pending Approval", recordedBy: "Susan Kilonzo" },
  { id: "exp-003", recordType: "Expense", category: "Library", description: "Digital journal subscription", vendor: "Academic Journals KE", amount: 45000, status: "Approved", recordedBy: "Susan Kilonzo" }
];

export const fallbackPaymentRecords: Array<Record<string, unknown>> = [
  { id: "pay-001", studentId: "std-1001", student: "Amani Were", amount: 39200, method: "M-Pesa", reference: "RCT-2026-2881", paidAt: "2026-05-07T08:12:00.000Z", status: "Submitted", recordedBy: "Susan Kilonzo" },
  { id: "pay-002", studentId: "std-1002", student: "Neema Akinyi", amount: 52000, method: "Bank transfer", reference: "RCT-2026-2910", paidAt: "2026-05-07T09:40:00.000Z", status: "Submitted", recordedBy: "Susan Kilonzo" },
  { id: "pay-003", studentId: "std-1003", student: "Brian Mutiso", amount: 28400, method: "M-Pesa", reference: "RCT-2026-2733", paidAt: "2026-05-06T14:23:00.000Z", status: "Submitted", recordedBy: "Susan Kilonzo" }
];
