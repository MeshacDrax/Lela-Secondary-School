import { rolePermissions } from "@lela/shared";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { Router } from "express";
import { z } from "zod";
import type { AuthUser } from "@lela/shared";
import { accounts, type Account } from "../data/database";
import { requireAuth, signToken } from "../middleware/auth";
import { ApiError } from "../middleware/error";

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

function toAuthUser(user: Account): AuthUser {
  return {
    id: user.id,
    version:user.version??0,permissions:user.permissions??rolePermissions(user.role),
    linkedStudentId: user.linkedStudentId,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarInitials: user.avatarInitials
  };
}

export function registerTeacherAccount(users: Account[], name: string, email: string, password: string): AuthUser | null {
  const normalizedEmail = email.trim().toLowerCase();
  if (users.some((user) => user.email.toLowerCase() === normalizedEmail)) return null;

  const user = {
    id: `usr-${nanoid(8)}`,
    name: name.trim(),
    email: normalizedEmail,
    role: "TEACHER" as const,
    avatarInitials: name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("")
  };
  const account = { ...user, passwordHash: bcrypt.hashSync(password, 10) };
  users.push(account);
  return toAuthUser(account);
}

export function updateTeacherAccountName(users: Account[], userId: string | undefined, name: string) {
  if (!userId) return;
  const user = users.find((candidate) => candidate.id === userId);
  if (!user || user.role !== "TEACHER") return;
  user.name = name.trim();
  user.avatarInitials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("");
}

router.post("/login", async (req, res, next) => {
  try {
    const credentials = loginSchema.parse(req.body);
    const user = (await accounts()).find((candidate) => candidate.email.toLowerCase() === credentials.email.toLowerCase());

    if (!user || user.disabled || !(await bcrypt.compare(credentials.password, user.passwordHash))) {
      throw new ApiError(401, "Invalid email or password");
    }

    const authUser = toAuthUser(user);

    res.json({
      data: {
        user: authUser,
        token: signToken(authUser)
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, (req, res) => {
  res.json({ data: req.user });
});

export { router as authRouter };
