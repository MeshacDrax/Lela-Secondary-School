import type { AuthUser } from "@lela/shared";
import type { School } from "./database";

type Row = Record<string, unknown>;
export const grade = (score: number) =>
  ["A", "B", "C", "D", "E"][
    [80, 70, 60, 50, 0].findIndex((min) => score >= min)
  ];
export const today = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Nairobi" });

export function prepareView(school: School, user: AuthUser) {
  const family = ["PARENT", "STUDENT"].includes(user.role);
  const modules = school.moduleData;
  if (family) {
    const id = user.linkedStudentId;
    const own = (r: unknown) => !!id && (r as Row).studentId === id;
    school.students = school.students.filter((s) => s.id === id);
    modules.students = school.students;
    modules.finance = school.finance = school.finance.filter(own);
    modules.attendance = modules.attendance.filter(own);
    modules.academics = modules.academics.filter(own);
    school.paymentTransactions = school.paymentTransactions.filter(own);
    modules.communications = modules.communications.filter(
      (r) =>
        (r as Row).status === "Sent" &&
        ["All", user.role === "PARENT" ? "Parents" : "Students"].includes(
          String((r as Row).audience),
        ),
    );
  }
  const marks = (modules.academics as Row[]).filter(
    (r) => typeof r.score === "number",
  );
  for (const mark of marks) mark.grade = grade(Number(mark.score));
  const attendance = (modules.attendance as Row[]).filter((r) => r.studentId);
  modules.portal = school.students.map((s) => {
    const results = marks.filter((m) => m.studentId === s.id);
    const days = attendance.filter((d) => d.studentId === s.id);
    const fee =
      user.role === "TEACHER"
        ? undefined
        : school.finance.find((f) => f.studentId === s.id);
    const present = days.filter((d) =>
      ["Present", "Late"].includes(String(d.status)),
    ).length;
    const average = results.length
      ? Math.round(
          results.reduce((n, m) => n + Number(m.score), 0) / results.length,
        )
      : null;
    if (average !== null) s.averageScore = average;
    if (days.length)
      s.attendanceRate = Math.round((100 * present) / days.length);
    return {
      id: s.id,
      student: s.name,
      className: s.className,
      mean: average === null ? "Pending" : average + "%",
      attendance: days.length ? present + " / " + days.length : "Unmarked",
      feeBalance: fee?.balance ?? "Unbilled",
      notifications:
        [
          results.length &&
            "Latest result · " +
              results[0].subject +
              " " +
              results[0].score +
              "%",
          fee?.balance && "Outstanding · KES " + fee.balance.toLocaleString(),
          days.find((d) => d.status === "Absent") &&
            "Absence recorded · " +
              days
                .filter((d) => d.status === "Absent")
                .map((d) => String(d.date))
                .sort()
                .pop(),
        ]
          .filter(Boolean)
          .join(" | ") || "No updates",
    };
  });
  return school;
}

export function metrics(school: School, user: AuthUser) {
  const day = today();
  const days = (school.moduleData.attendance as Row[]).filter(
    (d) => d.studentId && d.date === day,
  );
  const present = days.filter((d) =>
    ["Present", "Late"].includes(String(d.status)),
  ).length;
  const marks = (school.moduleData.academics as Row[]).filter(
    (m) => typeof m.score === "number",
  );
  const paid = school.finance.reduce((n, f) => n + f.paid, 0);
  const family = ["PARENT", "STUDENT"].includes(user.role);
  return [
    {
      label: family ? "Linked student" : "Students",
      value: family
        ? (school.students[0]?.name ?? "Unlinked")
        : String(school.students.length),
      trend: family ? "Family portal" : "School register",
      tone: "green",
    },
    {
      label: "Attendance today",
      value: days.length ? present + " / " + days.length : "—",
      trend: "Present or late / marked",
      tone: "gold",
    },
    ["ADMIN", "PRINCIPAL", "DEPUTY_PRINCIPAL", "ACCOUNTANT"].includes(
      user.role,
    ) || family
      ? {
          label: family ? "Fee balance" : "Fees received",
          value:
            "KES " +
            (family
              ? (school.finance[0]?.balance ?? 0)
              : paid
            ).toLocaleString(),
          trend: "Current accounts",
          tone: "green",
        }
      : {
          label: "Teaching staff",
          value: String(school.teachers.length),
          trend: "Staff register",
          tone: "green",
        },
    {
      label: "Academic mean",
      value: marks.length
        ? (
            marks.reduce((n, m) => n + Number(m.score), 0) / marks.length
          ).toFixed(1) + "%"
        : "—",
      trend: marks.length + " results",
      tone: "blue",
    },
  ];
}
