import { accounts } from "../data/database";
import { rolePermissions, type Permission } from "@lela/shared";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthUser, Role } from "@lela/shared";
import { env } from "../config/env";
import { ApiError } from "./error";

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser) {
  return jwt.sign(user, env.JWT_SECRET, { expiresIn: "8h" });
}

export async function verifyToken(token: string): Promise<AuthUser> {
  let claims: AuthUser;
  try {
    claims = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
    }) as AuthUser;
  } catch {
    throw new ApiError(401, "Please sign in again");
  }
  const user = (await accounts()).find((u) => u.id === claims.id);
  if (!user || user.disabled || (user.version ?? 0) !== (claims.version ?? 0))
    throw new ApiError(401, "Access changed. Sign in again.");
  const { id, name, email, role, linkedStudentId, avatarInitials, version } =
    user;
  return {
    id,
    name,
    email,
    role,
    linkedStudentId,
    avatarInitials,
    version,
    permissions: user.permissions ?? rolePermissions(role),
  };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return next(new ApiError(401, "Sign in required"));
  try {
    res.set("Cache-Control", "private, no-store");
    req.user = await verifyToken(token);
    const section = req.path.split("/")[1].toLowerCase() as Permission;
    if (
      req.baseUrl.toLowerCase() === "/api" &&
      (req.method !== "GET" || section === "reports") &&
      !req.user.permissions?.includes(section)
    )
      throw new ApiError(
        403,
        "You do not have permission to perform this action",
      );
    next();
  } catch (error) {
    next(error);
  }
}

export function authorize(allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication is required"));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(403, "You do not have permission to access this resource"),
      );
    }

    return next();
  };
}
