import type { AuthUser } from "@lela/shared";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export interface LoginResponse {
  user: AuthUser;
  token: string;
}

export async function apiRequest<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers
    }
  });

  if (response.status===401 && token) window.dispatchEvent(new CustomEvent("lela-session-ended",{detail:token}));
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error?.message ?? `Request failed with status ${response.status}`);
  }

  const envelope = await response.json();
  return envelope.data as T;
}

export async function login(email: string, password: string) {
  return apiRequest<LoginResponse>("/api/auth/login", undefined, {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
}

export async function downloadReport(moduleKey: string, token: string, format: "pdf" | "excel", query = "") {
  await downloadApiFile(`/api/reports/${moduleKey}?format=${format}&q=${encodeURIComponent(query)}`, token, `${moduleKey}-report.${format === "pdf" ? "pdf" : "xls"}`);
}

function reportValue(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(reportValue).join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function excelXml(records: Array<Record<string, unknown>>) {
  const escapeXml = (value: unknown) => reportValue(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, " ").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character] ?? character);
  const headers = [...new Set(records.flatMap((record) => Object.keys(record)))];
  if (!headers.length) headers.push("Message");
  const dataRows = records.map((record) => `<Row>${headers.map((header) => {
    const value = record[header];
    const cellType = typeof value === "number" && Number.isFinite(value) ? "Number" : "String";
    return `<Cell><Data ss:Type="${cellType}">${escapeXml(value)}</Data></Cell>`;
  }).join("")}</Row>`);
  if (!dataRows.length) dataRows.push(`<Row><Cell><Data ss:Type="String">No matching records</Data></Cell></Row>`);
  const headerRow = `<Row>${headers.map((header) => `<Cell><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`).join("")}</Row>`;
  return `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Report"><Table>${headerRow}${dataRows.join("")}</Table></Worksheet></Workbook>`;
}

function pdfBytes(title: string, records: Array<Record<string, unknown>>) {
  const ascii = (value: unknown) => reportValue(value).replace(/[^\x20-\x7E]/g, "?");
  const escapePdf = (value: string) => value.replace(/([\\()])/g, "\\$1");
  const lines = ["Lela Secondary School", title, `Generated: ${new Date().toISOString()}`, `Records: ${records.length}`, "", ...records.flatMap((record, index) => [
    `Record ${index + 1}`,
    ...Object.entries(record).map(([key, value]) => `  ${key}: ${ascii(value)}`),
    ""
  ])].map((line) => ascii(line).slice(0, 115));
  const pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / 48)) }, (_, index) => lines.slice(index * 48, (index + 1) * 48));
  const firstPageId = 3;
  const fontId = firstPageId + pages.length * 2;
  const pageIds = pages.map((_, index) => firstPageId + index * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`
  ];
  pages.forEach((page, index) => {
    const pageId = firstPageId + index * 2;
    const contentId = pageId + 1;
    const commands = page.map((line, lineIndex) => `${lineIndex === 0 ? "" : "T* "}(${escapePdf(line)}) Tj`).join("\n");
    const stream = `BT\n/F1 9 Tf\n13 TL\n48 756 Td\n${commands}\nET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets[index + 1] = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let objectId = 1; objectId <= objects.length; objectId += 1) pdf += `${String(offsets[objectId]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}

export async function downloadOfflineReport(moduleKey: string, records: Array<Record<string, unknown>>, format: "pdf" | "excel") {
  const filename = `${moduleKey}-report.${format === "pdf" ? "pdf" : "xls"}`;
  const blob = format === "pdf"
    ? pdfBytes(`${moduleKey.toUpperCase()} Report`, records)
    : new Blob([excelXml(records)], { type: "application/vnd.ms-excel;charset=utf-8" });
  saveBlob(blob, filename);
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadApiFile(path: string, token: string, fallbackFilename: string) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  if (response.status===401 && token) window.dispatchEvent(new CustomEvent("lela-session-ended",{detail:token}));
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error?.message ?? `Report download failed (${response.status})`);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const filename = disposition.match(/filename="?(?<filename>[^"]+)"?/)?.groups?.filename ?? fallbackFilename;
  saveBlob(blob, filename);
}

export function realtimeUrl(token: string) {
  return `${API_BASE}/api/realtime?token=${encodeURIComponent(token)}`;
}
