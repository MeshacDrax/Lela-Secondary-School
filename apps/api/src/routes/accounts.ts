import { Router } from "express";
import { nanoid } from "nanoid";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  roles,
  rolePermissions,
  permissionLabels,
  type AuthUser,
} from "@lela/shared";
import { accounts, write, type Account, type School } from "../data/database";
import { authorize, requireAuth } from "../middleware/auth";
import { ApiError } from "../middleware/error";

const router = Router();
const password = z
  .string()
  .min(12)
  .refine(
    (v) => Buffer.byteLength(v) <= 72 && !!v.trim(),
    "Use 12 or more characters and at most 72 bytes",
  );
const profile = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.string().trim().toLowerCase().email(),
    role: z.enum(roles),
    linkedStudentId: z.string().optional(),
    permissions: z
      .array(
        z.enum(
          Object.keys(permissionLabels) as (keyof typeof permissionLabels)[],
        ),
      )
      .optional(),
    disabled: z.boolean().default(false),
  })
  .strict();

function summary(u: Account) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    disabled: !!u.disabled,
    linkedStudentId: u.linkedStudentId,
    permissions: u.permissions ?? rolePermissions(u.role),
    version: u.version ?? 0,
  };
}

function syncTeacher(s: School, u: Account) {
  if (u.role !== "TEACHER") return;
  const teacher = s.teachers.find((t) => "userId" in t && t.userId === u.id);
  if (teacher) {
    Object.assign(teacher, { name: u.name, email: u.email });
    return;
  }
  s.teachers.push({
    id: "tch-" + nanoid(),
    userId: u.id,
    name: u.name,
    email: u.email,
    staffNumber: "LSS/T/" + String(s.teachers.reduce((n,t)=>Math.max(n,Number(t.staffNumber.split("/").pop())||0),0) + 1).padStart(3, "0"),
    role: "Teacher",
    subjects: [],
    classes: [],
    attendanceRate: 0,
    leaveDays: 0,
    payrollStatus: "Pending",
    performanceScore: 0,
  });
}
function audit(s: School, actor: AuthUser, target: Account, action: string) {
  s.auditLogs.unshift({
    id: nanoid(),
    actor: actor.name,
    module: "Accounts",
    action: action + " · " + target.email + " · " + target.role,
    timestamp: new Date().toISOString(),
    severity: "Info",
  });
}
function fields(s: School, input: z.infer<typeof profile>, id?: string) {
  if (s.users.some((u) => u.id !== id && u.email.toLowerCase() === input.email))
    throw new ApiError(409, "Email already in use");
  const family = ["PARENT", "STUDENT"].includes(input.role);
  if (family && !s.students.some((r) => r.id === input.linkedStudentId))
    throw new ApiError(400, "Choose a linked student");
  const allowed = rolePermissions(input.role);
  if (input.permissions?.some((p) => !allowed.includes(p)))
    throw new ApiError(400, "Permission outside role");
  return {
    ...input,
    linkedStudentId: family ? input.linkedStudentId : undefined,
    permissions: input.permissions ?? allowed,
    avatarInitials: input.name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase(),
  };
}
router.use(requireAuth, authorize(["ADMIN"]));
router.get("/", async (_req, res, next) => {
  try {
    res
      .set("Cache-Control", "no-store")
      .json({ data: (await accounts()).map(summary) });
  } catch (error) {
    next(error);
  }
});
router.post(
  "/",
  write(201, (s, req) => {
    const { password: secret, ...input } = profile
      .extend({ password })
      .parse(req.body);
    const u = {
      ...fields(s, input),
      id: nanoid(),
      passwordHash: bcrypt.hashSync(secret, 12),
    };
    s.users.push(u);
    syncTeacher(s, u);
    audit(s, req.user!, u, "Created account");
    return summary(u);
  }),
);
function target(s: School, id: unknown, version: unknown) {
  const u = s.users.find((row) => row.id === id);
  if (!u) throw new ApiError(404, "Account not found");
  if ((u.version ?? 0) !== version)
    throw new ApiError(409, "Account changed. Reload the directory.");
  return u;
}
router.put(
  "/:id",
  write(200, (s, req) => {
    const { version, ...input } = profile
      .extend({ version: z.number().int() })
      .parse(req.body);
    const u = target(s, req.params.id, version);
    if (u.id === req.user!.id)
      throw new ApiError(
        403,
        "Ask another administrator to change your access",
      );
    const next = fields(s, input, u.id);
    if (
      u.role === "ADMIN" &&
      (input.disabled || input.role !== "ADMIN") &&
      !s.users.some(
        (other) =>
          other.id !== u.id && other.role === "ADMIN" && !other.disabled,
      )
    )
      throw new ApiError(409, "Keep at least one active administrator");
    Object.assign(u, next, { version: version + 1 });
    syncTeacher(s, u);
    audit(s, req.user!, u, u.disabled ? "Disabled account" : "Updated access");
    return summary(u);
  }),
);
router.put(
  "/:id/password",
  write(200, (s, req) => {
    const {
      password: secret,
      current,
      version,
    } = z
      .object({
        password,
        current: z.string().optional(),
        version: z.number().int(),
      })
      .parse(req.body);
    const u = target(s, req.params.id, version);
    if (
      u.id === req.user!.id &&
      (!current || !bcrypt.compareSync(current, u.passwordHash))
    )
      throw new ApiError(403, "Current password is incorrect");
    u.passwordHash = bcrypt.hashSync(secret, 12);
    u.version = version + 1;
    audit(s, req.user!, u, "Reset password");
    return summary(u);
  }),
);
export default router;
