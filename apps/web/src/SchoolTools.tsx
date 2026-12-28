import { useState } from "react";
import type { Role } from "@lela/shared";
import { apiRequest } from "./api/client";
import "./school.css";

type Row = Record<string, unknown>;
const str = (v: unknown) => String(v ?? "");
const money = (v: unknown) => "KES " + Number(v ?? 0).toLocaleString("en-KE");
const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
const day = () =>
  new Date().toLocaleDateString("sv-SE", { timeZone: "Africa/Nairobi" });
const statuses = ["Present", "Late", "Absent", "Excused"];

export default function SchoolTools({
  canEdit,
  area,
  rows,
  students,
  role,
  token,
  reload,
}: {
  canEdit:boolean;
  area: string;
  rows: Row[];
  students: Row[];
  role: Role;
  token: string;
  reload: () => void;
}) {
  const [choice, choose] = useState("");
  const [date, setDate] = useState(day);
  const [group, setGroup] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const leadership = ["ADMIN", "PRINCIPAL"].includes(role);
  const teach = leadership || role === "TEACHER";
  const online = canEdit && !token.startsWith("offline-");
  async function save(path: string, body: Row, method = "PUT") {
    setBusy(true);
    setFeedback("");
    try {
      await apiRequest(path, token, { method, body: JSON.stringify(body) });
      setFeedback("Saved to school records");
      reload();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }
  const message = <p role="status">{busy ? "Saving…" : feedback}</p>;
  if(area==="timetable" && online && leadership) {
    const current=rows.find(row=>row.id===choice);
    const [start,end]=str(current?.period).split(" - ");
    return <section className="school-tools">
      <h3>Timetable</h3>
      <label>Lesson<select value={choice} onChange={e=>choose(e.target.value)}>
        <option value="">New lesson</option>
        {rows.map(r=><option key={str(r.id)} value={str(r.id)}>{[r.day,r.period,r.className,r.subject].join(" · ")}</option>)}
      </select></label>
      <form key={str(current?.id)} onSubmit={e=>{
        e.preventDefault();
        const body=Object.fromEntries(new FormData(e.currentTarget));
        void save("/api/timetable"+(current?"/"+current.id:""),body,current?"PUT":"POST");
      }}>
        <label>Day<select name="day" defaultValue={str(current?.day)||"Monday"}>
          {["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"].map(d=><option key={d}>{d}</option>)}
        </select></label>
        <label>Start<input required name="start" type="time" defaultValue={start}/></label>
        <label>End<input required name="end" type="time" defaultValue={end}/></label>
        {["className","subject","teacher","room"].map(k=><label key={k}>{k==="className"?"Class":k[0].toUpperCase()+k.slice(1)}
          <input required maxLength={100} name={k} defaultValue={str(current?.[k])}/></label>)}
        <button className="primary-button" disabled={busy}>{current?"Update":"Add"} lesson</button>
      </form>{message}
    </section>;
  }
  const print = (
    <button className="secondary-button" onClick={() => window.print()}>
      Print / Save PDF
    </button>
  );
  const heading = (
    <div className="school-heading">
      <img
        width="48"
        src={import.meta.env.BASE_URL + "lela-school-logo.webp"}
        alt=""
      />
      <strong>Lela Secondary School</strong>
    </div>
  );
  function picker(options: Row[], key: string, label: string) {
    return (
      <label>
        {label}
        <select
          value={choice}
          onChange={(e) => {
            choose(e.target.value);
            setFeedback("");
          }}
        >
          <option value="">Select {label.toLowerCase()}</option>
          {options.map((r) => (
            <option key={str(r[key])} value={str(r[key])}>
              {str(r.name || r.student)} · {str(r.admissionNumber || r[key])}
            </option>
          ))}
        </select>
      </label>
    );
  }
  const r = rows.find((item) => item.id === choice);
  if (area === "students" && teach)
    return (
      <section className="panel school-tools">
        <h3>Student profile</h3>
        {picker(rows, "id", "Student")}
        {r && (
          <div key={choice} className="school-split">
            <article className="school-print student-id">
              {heading}
              <small>STUDENT IDENTITY CARD</small>
              <h2>{str(r.name)}</h2>
              {str(r.className)} · {str(r.stream)}
              <p>
                {str(r.admissionNumber)} · {str(r.studentId)}
              </p>
            </article>
            <div>
              {print}
              {online && (
                <details>
                  <summary>Edit profile</summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void save(
                        "/api/students/" + choice,
                        Object.fromEntries(new FormData(e.currentTarget)),
                      );
                    }}
                  >
                    {Object.entries({
                      name: "Full name",
                      stream: "Stream",
                      guardian: "Guardian",
                      guardianPhone: "Guardian phone",
                    }).map(([k, label]) => (
                      <label key={k}>
                        {label}
                        <input
                          name={k}
                          required={k === "name"}
                          defaultValue={str(r[k])}
                        />
                      </label>
                    ))}
                    <label>
                      Class
                      <select name="className" defaultValue={str(r.className)}>
                        {[10, 11, 12].map((n) => (
                          <option key={n}>Grade {n}</option>
                        ))}
                      </select>
                    </label>
                    <button disabled={busy} className="primary-button">
                      Save profile
                    </button>
                  </form>
                </details>
              )}
              {online && leadership && (
                <details>
                  <summary>Create linked parent login</summary>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      void save(
                        "/api/students/" + choice + "/parent",
                        Object.fromEntries(new FormData(form)),
                        "POST",
                      );
                      form.reset();
                    }}
                  >
                    <label>
                      Parent email
                      <input required type="email" name="email" />
                    </label>
                    <label>
                      Private password
                      <input
                        autoComplete="new-password"
                        type="password"
                        minLength={12}
                        required
                        name="password"
                      />
                    </label>
                    <button className="primary-button" disabled={busy}>
                      Link to {str(r.name)}
                    </button>
                  </form>
                </details>
              )}
              {message}
            </div>
          </div>
        )}
      </section>
    );

  if (area === "academics") {
    const marks = rows.filter((m) => m.studentId && m.score != null);
    const options = [...new Map(marks.map((m) => [m.studentId, m])).values()];
    const results = marks.filter((m) => m.studentId === choice);
    const mean =
      results.reduce((n, m) => n + Number(m.score), 0) / results.length;
    return (
      <section className="panel school-tools">
        <h3>Report cards</h3>
        {options.length ? (
          picker(options, "studentId", "Student")
        ) : (
          <p>No individual results yet.</p>
        )}
        {!!results.length && (
          <>
            <article className="school-print">
              {heading}
              <h2>
                {str(results[0].student)} · {str(results[0].className)}
              </h2>
              <p>Results shown · Mean {mean.toFixed(1)}%</p>
              {results.map((m) => (
                <div className="school-line" key={str(m.id)}>
                  <span>
                    {str(m.subject)} · {str(m.item)}
                    <small>{str(m.remarks)}</small>
                  </span>
                  <b>
                    {str(m.score)}% · {str(m.grade)}
                  </b>
                </div>
              ))}
              <small>
                Provisional grading · A ≥ 80 · B ≥ 70 · C ≥ 60 · D ≥ 50 · E
                below 50
              </small>
            </article>
            {print}
          </>
        )}
      </section>
    );
  }

  if (area === "attendance" && teach) {
    const roster = students.filter((s) => !group || s.className === group);
    const entries = roster.map((s) => ({
      s,
      mark: rows.find((m) => m.studentId === s.id && m.date === date),
    }));
    return (
      <section className="panel school-tools">
        <div className="school-line">
          <label>
            Register date
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Class
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">All classes</option>
              {[10, 11, 12].map((n) => (
                <option key={n}>Grade {n}</option>
              ))}
            </select>
          </label>
          {print}
        </div>
        <article className="school-print">
          <h3>
            Daily register · {date} · {group || "All classes"}
          </h3>
          <p>
            {statuses
              .map(
                (t) =>
                  t + " " + entries.filter((e) => e.mark?.status === t).length,
              )
              .join(" · ")}{" "}
            · Unmarked {entries.filter((e) => !e.mark).length}
          </p>
          {entries.map(({ s, mark }) => (
            <div className="school-line" key={str(s.id)}>
              <span>
                {str(s.name)} · {str(s.className)} {str(s.stream)}
              </span>
              <strong>{str(mark?.status) || "Unmarked"}</strong>
              {online && (
                <select
                  disabled={busy || !date}
                  aria-label={"Attendance for " + s.name}
                  value={str(mark?.status)}
                  onChange={(e) =>
                    void save(
                      "/api/attendance" + (mark ? "/" + mark.id : ""),
                      {
                        studentId: s.id,
                        date,
                        status: e.target.value,
                        remarks: mark?.remarks ?? "",
                      },
                      mark ? "PUT" : "POST",
                    )
                  }
                >
                  <option disabled value="">
                    Mark
                  </option>
                  {statuses.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </article>
        {message}
      </section>
    );
  }

  if (area === "teachers") {
    const subjects = [...new Set(rows.flatMap((t) => list(t.subjects)))].sort();
    return (
      <section className="panel school-tools">
        <h3>Subject allocations</h3>
        <label>
          Subject
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {rows
          .filter((t) => !group || list(t.subjects).includes(group))
          .map((t) => (
            <div className="school-line" key={str(t.id)}>
              <b>{str(t.name)}</b>
              <span>{list(t.subjects).join(", ") || "No subjects"}</span>
              <span>{list(t.classes).join(", ") || "Unassigned"}</span>
            </div>
          ))}
        {canEdit && leadership && (
          <small>
            Open a teacher in the directory below to edit assignments.
          </small>
        )}
      </section>
    );
  }
  if (area === "finance") {
    return (
      <section className="panel school-tools">
        <h3>Fee structure</h3>
        {picker(rows, "id", "Account")}
        {r && (
          <article key={choice}>
            <div className="school-line">
              <b>{str(r.term)}</b>
              <span>Billed {money(r.billed)}</span>
              <span>Paid {money(r.paid)}</span>
              <b>Due {money(r.balance)}</b>
              <span>Credit {money(r.credit)}</span>
            </div>
            {online && ["ACCOUNTANT", "ADMIN"].includes(role) ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  void save(
                    "/api/finance/fees/" + choice,
                    Object.fromEntries(
                      [...data].map(([k, v]) => [k, Number(v)]),
                    ),
                  );
                }}
              >
                {["tuition", "boarding", "other"].map((k) => (
                  <label key={k}>
                    {k} (KES)
                    <input
                      type="number"
                      name={k}
                      min={0}
                      required
                      defaultValue={Number(
                        r[k] ?? (k === "tuition" ? r.billed : 0),
                      )}
                    />
                  </label>
                ))}
                <button className="primary-button" disabled={busy}>
                  Save fees
                </button>
              </form>
            ) : (
              <p>
                Tuition {money(r.tuition ?? r.billed)} · Boarding{" "}
                {money(r.boarding)} · Other {money(r.other)}
              </p>
            )}
            {message}
          </article>
        )}
        {role === "ACCOUNTANT" && (
          <small>
            For M-Pesa, record the confirmed 10-character transaction code after
            verifying payment. No automatic collection.
          </small>
        )}
      </section>
    );
  }
  if (area === "portal" && !token.startsWith("offline-"))
    return (
      <section className="panel school-tools">
        <h3>Family updates</h3>
        {rows.map((s) => (
          <article key={str(s.id)}>
            <h3>
              {str(s.student)} · {str(s.className)}
            </h3>
            <div className="school-line">
              <span>Results {str(s.mean)}</span>
              <span>Attendance {str(s.attendance)}</span>
              <b>
                Balance{" "}
                {typeof s.feeBalance === "number"
                  ? money(s.feeBalance)
                  : str(s.feeBalance)}
              </b>
            </div>
            <p>{str(s.notifications)}</p>
          </article>
        ))}
      </section>
    );
  return null;
}
