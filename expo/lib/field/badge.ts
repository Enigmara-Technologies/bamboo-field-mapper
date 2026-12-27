import qrcode from "qrcode-generator";

/** The badge BST issued to a Facilitator or Ambassador. Only BST makes, changes or withdraws one. */
export interface Badge {
  id: string;
  serial: string;
  name: string;
  role: string;
  country: string;
  areas: string[];
  ambassadorName: string | null;
  issuedAt: number;
  expiresAt: number;
  revoked: boolean;
  widthMm: number;
  heightMm: number;
  /** One sheet with front and back side by side, folded in the middle. */
  folded: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const mm = (v: unknown, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 20 && n <= 500 ? n : fallback;
};

export function parseBadges(rows: unknown): Badge[] {
  const list: Badge[] = [];
  for (const r of Array.isArray(rows) ? (rows as (Record<string, unknown> | null)[]) : []) {
    const id = str(r?.id);
    const expiresAt = Date.parse(str(r?.expires_at));
    if (!r || !/^[\da-f-]{36}$/i.test(id) || !str(r.serial) || !Number.isFinite(expiresAt)) continue;
    list.push({
      id, serial: str(r.serial), name: str(r.public_name), role: str(r.role), country: str(r.country),
      areas: str(r.province).split(";").map((a) => a.trim()).filter(Boolean),
      ambassadorName: str(r.ambassador_name) || null,
      issuedAt: Date.parse(str(r.issued_at)) || 0, expiresAt, revoked: r.revoked_at != null,
      widthMm: mm(r.width_mm, 108), heightMm: mm(r.height_mm, 85), folded: r.folded !== false,
    });
  }
  return list;
}

export type BadgeStatus = "valid" | "expired" | "revoked";
export function badgeStatus(badge: Badge, now: number): BadgeStatus {
  if (badge.revoked) return "revoked";
  return badge.expiresAt <= now ? "expired" : "valid";
}

/** The badge to show: the newest one that is still good, otherwise the newest one. */
export function currentBadge(badges: Badge[], now: number): Badge | null {
  const newest = [...badges].sort((a, b) => b.issuedAt - a.issuedAt);
  return newest.find((b) => badgeStatus(b, now) === "valid") ?? newest[0] ?? null;
}

/** Where anyone can check that the badge is real. */
export function badgeLink(id: string): string {
  return `https://www.bamboosynergytec.com/verify/badge/${id}`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A QR code as a drawing that prints sharp at any size. */
export function qrSvg(value: string, sizeMm: number): string {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  const side = n + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizeMm}mm" height="${sizeMm}mm" viewBox="-4 -4 ${side} ${side}"><rect x="-4" y="-4" width="${side}" height="${side}" fill="#fff"/><path d="${d}" fill="#182125"/></svg>`;
}

export const NO_PAYMENT_EN = "Not authorised to collect, request or receive any payment on behalf of Bamboo Synergy Technologies.";
export const NO_PAYMENT_FIL = "Hindi awtorisadong mangolekta ng anumang bayad sa ngalan ng BST.";

/**
 * The badge as a page for the printer: an A4 sheet with the badge at its real size in millimetres, front and back
 * side by side with the fold between them, as BST's own badge sheet has it.
 */
export function badgeHtml(input: { badge: Badge; photo: string | null; validUntil: string }): string {
  const b = input.badge;
  const faceW = b.folded ? b.widthMm / 2 : b.widthMm;
  const link = badgeLink(b.id);
  const first = b.areas[0] ?? "";
  const territory = [first, b.country].filter(Boolean).join(" – ");
  const head = `<div class="head">BAMBOO SYNERGY<br>TECHNOLOGIES</div>`;
  const front = `<div class="face">${head}
    ${input.photo ? `<img class="photo" src="${esc(input.photo)}" alt="">` : `<div class="photo"></div>`}
    <div class="name">${esc(b.name)}</div>
    <div class="role">${esc(b.role)}</div>
    <div class="small">${esc(territory)}${b.areas.length > 1 ? ` (+${b.areas.length - 1})` : ""}</div>
    <div class="row">${qrSvg(link, 15)}<div><div class="warn">NOT AUTHORISED TO COLLECT PAYMENTS</div><div class="serial">${esc(b.serial)}</div></div></div>
  </div>`;
  const back = `<div class="face">${head}
    <div class="warn big">NO PAYMENT AUTHORITY</div>
    <div class="small">${esc(NO_PAYMENT_EN)}</div>
    <div class="small">${esc(NO_PAYMENT_FIL)}</div>
    ${b.areas.length > 1 ? `<div class="small">${esc(b.areas.join(" · "))}</div>` : ""}
    <div class="row">${qrSvg(link, 20)}<div>
      ${b.ambassadorName ? `<div class="small">Ambassador<br><b>${esc(b.ambassadorName)}</b></div>` : ""}
      <div class="small">Valid until<br><b>${esc(input.validUntil)}</b></div>
    </div></div>
    <div class="small">info@bamboosynergytec.com<br>PO Box 5688, Safat 13057, Kuwait</div>
    <div class="serial">${esc(b.serial)}</div>
  </div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(b.serial)}</title><style>
    @page { size: A4; margin: 15mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { margin: 0; font-family: Helvetica, Arial, sans-serif; color: #182125; }
    .sheet { display: flex; width: ${b.folded ? b.widthMm : faceW}mm; border: 0.2mm dashed #8a9499; }
    .face { width: ${faceW}mm; height: ${b.heightMm}mm; padding: 3mm; overflow: hidden; display: flex; flex-direction: column; align-items: center; gap: 1.4mm; text-align: center; background: #fff; }
    .face + .face { border-left: 0.2mm dashed #8a9499; }
    .head { width: 100%; background: #0d1e13; color: #fff; font-size: 7pt; font-weight: 700; letter-spacing: 0.4mm; padding: 1.4mm 0; line-height: 1.25; }
    .photo { width: 24mm; height: 30mm; object-fit: cover; border: 0.2mm solid #c9d0d3; background: #e6eaec; }
    .name { font-size: 10pt; font-weight: 700; line-height: 1.15; }
    .role { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3mm; color: #1f7a3f; }
    .small { font-size: 6pt; line-height: 1.3; }
    .row { display: flex; align-items: center; gap: 2mm; text-align: left; margin-top: auto; }
    .warn { font-size: 5.5pt; font-weight: 700; color: #b3261e; line-height: 1.25; }
    .warn.big { font-size: 8pt; }
    .serial { font-family: monospace; font-size: 6pt; }
    .help { margin-top: 6mm; font-size: 9pt; color: #5b666b; }
    @media print { .help { display: none; } }
  </style></head><body><div class="sheet">${front}${b.folded ? back : ""}</div>${b.folded ? "" : `<div class="sheet" style="margin-top:6mm">${back}</div>`}
  <div class="help">Print at 100% (no scaling), cut along the dashed line and fold in the middle.</div></body></html>`;
}
