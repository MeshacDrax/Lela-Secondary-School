export const roles = [
  "ADMIN",
  "PRINCIPAL",
  "DEPUTY_PRINCIPAL",
  "TEACHER",
  "STUDENT",
  "PARENT",
  "ACCOUNTANT",
  "LIBRARIAN",
] as const;

export type Role = (typeof roles)[number];

export type ThemeMode = "light" | "dark";

export const secondaryGrades = ["Grade 10", "Grade 11", "Grade 12"] as const;
export type SecondaryGrade = (typeof secondaryGrades)[number];

export interface AuthUser {
  permissions?: Permission[];
  version?: number;
  linkedStudentId?: string;
  id: string;
  name: string;
  email: string;
  role: Role;
  avatarInitials: string;
}

export interface StudentProfile {
  id: string;
  admissionNumber: string;
  studentId: string;
  name: string;
  className: SecondaryGrade | "Alumni";
  stream: string;
  gender: "Female" | "Male";
  guardian: string;
  guardianPhone: string;
  medicalInfo: string;
  status: "Active" | "Transferred" | "Alumni";
  attendanceRate: number;
  averageScore: number;
  feeBalance: number;
}

export interface DashboardMetric {
  label: string;
  value: string;
  trend: string;
  tone: "green" | "gold" | "red" | "blue";
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export const permissionLabels = {
  students: "Manage student profiles and admissions",
  timetable: "Manage timetable lessons",
  teachers: "Manage teachers and staff assignments",
  attendance: "Mark and edit attendance",
  academics: "Enter and edit marks",
  finance: "Perform role-authorized finance actions",
  reports: "Download reports",
};
export type Permission = keyof typeof permissionLabels;
export function rolePermissions(role: Role): Permission[] {
  const permissions: Permission[] = ["reports"];
  if (["ADMIN", "PRINCIPAL", "TEACHER"].includes(role))
    permissions.push("students", "attendance", "academics");
  if (role === "ADMIN" || role === "PRINCIPAL") permissions.push("teachers", "timetable");
  if (
    ["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT", "PARENT"].includes(
      role,
    )
  )
    permissions.push("finance");
  return permissions;
}
