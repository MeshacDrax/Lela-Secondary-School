import { useState, useEffect } from "react";
import {
  roles,
  rolePermissions,
  permissionLabels,
  type Role,
  type AuthUser,
  type Permission,
} from "@lela/shared";
import { apiRequest } from "./api/client";
import "./accounts.css";

type Profile = Pick<AuthUser, "email" | "name" | "role" | "linkedStudentId"> & {
  disabled: boolean;
  permissions: Permission[];
};
type Account = Profile & { id: string; version: number };
const blank: Profile = {
  name: "",
  email: "",
  role: "TEACHER",
  disabled: false,
  permissions: rolePermissions("TEACHER"),
};
const label = (role: Role) => role.replaceAll("_", " ").toLowerCase();
export default function Accounts({
  token,
  me,
  students,
  logout,
}: {
  token: string;
  me: string;
  students: Record<string, unknown>[];
  logout: () => void;
}) {
  const [items, setItems] = useState<Account[]>([]);
  const [search, filter] = useState("");
  const [selected, select] = useState<Account>();
  const [mode, setMode] = useState<"list" | "edit" | "reset">("list");
  const [form, setForm] = useState<Profile>(blank);
  const [message, notify] = useState("");
  const [busy, wait] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    apiRequest<Account[]>("/api/accounts", token)
      .then((users) => {
        if (active) setItems(users);
      })
      .catch((e) => {
        if (active) notify(e.message);
      });
    return () => {
      active = false;
    };
  }, [revision, token]);
  function open(item?: Account, reset = false) {
    select(item);
    notify("");
    setMode(reset ? "reset" : "edit");
    if (!item) {
      setForm(blank);
      return;
    }
    const { name, email, role, permissions, disabled, linkedStudentId } = item;
    setForm({ name, email, role, permissions, disabled, linkedStudentId });
  }
  const own = selected?.id === me;
  const reset = mode === "reset";
  const family = ["STUDENT", "PARENT"].includes(form.role);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    const password = String(fields.get("password") ?? "");
    if ((reset || !selected) && password !== fields.get("confirm")) {
      notify("Passwords do not match.");
      return;
    }
    const data = reset
      ? {
          password,
          current: own ? fields.get("current") : undefined,
          version: selected?.version,
        }
      : selected
        ? { ...form, version: selected.version }
        : { ...form, password };
    wait(true);
    notify("");
    try {
      const saved = await apiRequest<Account>(
        "/api/accounts" +
          (selected ? "/" + selected.id : "") +
          (reset ? "/password" : ""),
        token,
        { method: selected ? "PUT" : "POST", body: JSON.stringify(data) },
      );
      if (own) {
        logout();
        return;
      }
      setItems((prev) =>
        selected
          ? prev.map((x) => (x.id === saved.id ? saved : x))
          : [saved, ...prev],
      );
      filter("");
      setMode("list");
      notify(
        (reset ? "Password reset for " : selected ? "Updated " : "Created ") +
          saved.email,
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "Could not save account");
    } finally {
      wait(false);
    }
  }
  const matches = items.filter((x) =>
    [x.name, x.email, label(x.role)]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <section className="panel accounts">
      <div className="account-bar">
        <div>
          <p className="eyebrow">Administration</p>
          <h2>
            {mode === "list"
              ? "User accounts"
              : reset
                ? "Reset password"
                : selected
                  ? "Edit account"
                  : "Create account"}
          </h2>
        </div>
        {mode === "list" ? (
          <button className="primary-button" onClick={() => open()}>
            Create account
          </button>
        ) : (
          <button
            disabled={busy}
            className="secondary-button"
            onClick={() => {
              setMode("list");
              notify("");
              refresh((n) => n + 1);
            }}
          >
            Back to accounts
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {mode === "list" ? (
        <>
          <div className="account-bar">
            <input
              type="search"
              aria-label="Search accounts"
              placeholder="Search name, email or role"
              value={search}
              onChange={(e) => filter(e.target.value)}
            />
            <span>
              {matches.length} of {items.length} accounts
            </span>
          </div>
          {matches.map((u) => (
            <article key={u.id}>
              <div>
                <strong>
                  {u.name}
                  {u.id === me ? " (you)" : ""}
                </strong>
                <small>{u.email}</small>
              </div>
              <span className="account-role">{label(u.role)}</span>
              <span
                className={
                  u.disabled ? "status status-red" : "status status-green"
                }
              >
                {u.disabled ? "Disabled" : "Active"}
              </span>
              <div className="account-actions">
                {u.id !== me && (
                  <button className="secondary-button" onClick={() => open(u)}>
                    Edit access
                  </button>
                )}
                <button
                  className="secondary-button"
                  onClick={() => open(u, true)}
                >
                  {u.id === me ? "Change password" : "Reset password"}
                </button>
              </div>
            </article>
          ))}
          {!matches.length && <p>No matching accounts.</p>}
        </>
      ) : (
        <form key={mode} onSubmit={submit}>
          {reset ? (
            <>
              <p>
                {selected?.name} · {selected?.email}
              </p>
              {own && (
                <label>
                  Current password
                  <input
                    required
                    name="current"
                    type="password"
                    autoComplete="current-password"
                  />
                </label>
              )}
            </>
          ) : (
            <>
              <label>
                Full name
                <input
                  required
                  maxLength={120}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </label>
              <label>
                Role
                <select
                  aria-label="Role"
                  value={form.role}
                  onChange={(e) => {
                    const role = e.target.value as Role;
                    setForm({
                      ...form,
                      role,
                      permissions: rolePermissions(role),
                      linkedStudentId: undefined,
                    });
                  }}
                >
                  {roles.map((r) => (
                    <option value={r} key={r}>
                      {label(r)}
                    </option>
                  ))}
                </select>
              </label>
              {family && (
                <label>
                  Linked student
                  <select
                    required
                    value={form.linkedStudentId ?? ""}
                    onChange={(e) =>
                      setForm({ ...form, linkedStudentId: e.target.value })
                    }
                  >
                    <option value="">Choose a student</option>
                    {students.map((s) => (
                      <option key={String(s.id)} value={String(s.id)}>
                        {String(s.name)} · {String(s.admissionNumber)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {form.role === "ADMIN" && (
                <p>
                  Administrators can manage accounts and reset other users’
                  passwords.
                </p>
              )}
              <fieldset>
                <legend>Permissions</legend>
                <small>
                  The role determines which records this user can view. Select
                  the actions they may perform.
                </small>
                {rolePermissions(form.role).map((key) => (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={form.permissions.includes(key)}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          permissions: e.target.checked
                            ? [...form.permissions, key]
                            : form.permissions.filter((p) => p !== key),
                        })
                      }
                    />
                    {permissionLabels[key]}
                  </label>
                ))}
              </fieldset>
              {selected && (
                <label className="account-enable">
                  <input
                    type="checkbox"
                    checked={!form.disabled}
                    onChange={(e) =>
                      setForm({ ...form, disabled: !e.target.checked })
                    }
                  />
                  Account enabled
                </label>
              )}
            </>
          )}
          {(!selected || reset) && (
            <>
              <label>
                New password
                <input
                  required
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                />
              </label>
              <small>
                Use at least 12 characters and up to 72 bytes. Share privately
                with the account holder.
              </small>
              <label>
                Confirm password
                <input
                  required
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                />
              </label>
            </>
          )}
          {selected && (
            <small>Saving signs this account out on every device.</small>
          )}
          <button className="primary-button" disabled={busy}>
            {busy
              ? "Saving…"
              : reset
                ? "Save new password"
                : selected
                  ? "Save changes"
                  : "Create account"}
          </button>
        </form>
      )}
    </section>
  );
}
