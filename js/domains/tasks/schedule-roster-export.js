// foh-opening/js/domains/tasks/schedule-roster-export.js
// Pure mobile schedule image renderer (Canvas JPG/PNG), WhatsApp text formatter, and Native Web Share helper.
(function (FOH) {
  'use strict';

  const ROLE_ORDER = ['MANAGEMENT', 'CAPTAIN', 'BARTENDER', 'WAITER', 'HOSTESS', 'RUNNER', 'HOUSEKEEPING', 'KITCHEN'];
  const ROLE_COLORS = {
    MANAGEMENT: '#7c3aed', CAPTAIN: '#0284c7', BARTENDER: '#db2777', WAITER: '#059669',
    HOSTESS: '#0d9488', RUNNER: '#d97706', HOUSEKEEPING: '#475569', KITCHEN: '#ea580c',
  };
  const ROLE_AR = {
    MANAGEMENT: 'الإدارة', CAPTAIN: 'كابتن', BARTENDER: 'بارتندر', WAITER: 'نادل',
    HOSTESS: 'استقبال', RUNNER: 'رانر', HOUSEKEEPING: 'نظافة', KITCHEN: 'المطبخ',
  };
  const DOW_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const DOW_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const FONT = '"Segoe UI", Tahoma, Arial, sans-serif';

  const addDaysISO = (iso, delta) => {
    const [y, m, d] = String(iso || '').split('-').map(Number);
    return (!y || !m || !d) ? '' : new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
  };

  function formatHourCompact(hm) {
    if (!hm) return '';
    const [hStr, mStr] = String(hm).slice(0, 5).split(':');
    const h = Number.parseInt(hStr, 10);
    const m = Number.parseInt(mStr || '0', 10);
    if (Number.isNaN(h)) return String(hm);
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m ? `${h12}:${String(m).padStart(2, '0')} ${period}` : `${h12} ${period}`;
  }

  function formatCompactLtrRange(start, end, fallbackName) {
    if (start && end) {
      const s = formatHourCompact(start);
      const e = formatHourCompact(end);
      return s.slice(-2) === e.slice(-2) ? `${s.slice(0, -3)} – ${e}` : `${s} – ${e}`;
    }
    return String(fallbackName || '—').replace(/\s*[-–—]\s*/g, ' – ').trim();
  }

  function classifyShiftCell({ kind, name, start, end, s1, e1, s2, e2 }) {
    const lower = String(name || '').toLowerCase();
    if (kind === 'vacation' || kind === 'leave' || /vacat|إجازة سنوية/.test(lower)) {
      return { kind: 'vacation', label: 'Vacation', color: '#be123c', bg: '#ffe4e6' };
    }
    if (kind === 'comp_off' || /comp[\s-]?off/.test(lower)) {
      return { kind: 'off', label: 'Comp-Off', color: '#b45309', bg: '#fef3c7' };
    }
    if (kind === 'off' || lower === 'off') {
      return { kind: 'off', label: 'OFF', color: '#475569', bg: '#f1f5f9' };
    }
    if (kind === 'unassigned' || (!name && !start)) {
      return { kind: 'empty', label: '—', color: '#94a3b8', bg: '#f8fafc' };
    }
    if (s1 && e1 && s2 && e2) {
      return { kind: 'split', label: `${String(s1).slice(0, 5)}–${String(e1).slice(0, 5)} & ${String(s2).slice(0, 5)}–${String(e2).slice(0, 5)}`, color: '#6d28d9', bg: '#ede9fe' };
    }
    if (/split|مجز/.test(lower)) {
      return { kind: 'split', label: '12:30–4:30 & 7:30–11:30', color: '#6d28d9', bg: '#ede9fe' };
    }
    const label = formatCompactLtrRange(start, end, name);
    const hr = start ? Number.parseInt(String(start).slice(0, 2), 10) : 14;
    if (hr >= 17) return { kind: 'work', label, color: '#047857', bg: '#d1fae5' };
    if (hr >= 15) return { kind: 'work', label, color: '#b45309', bg: '#fef3c7' };
    return { kind: 'work', label, color: '#0369a1', bg: '#e0f2fe' };
  }

  function rowsFromCloudWeek(cloudWeek, weekDates) {
    const presetById = new Map((cloudWeek.presets || []).map((p) => [p.id, p]));
    const posById = new Map((cloudWeek.positions || []).map((p) => [p.id, p]));
    const cellMap = new Map((cloudWeek.assignments || []).map((a) => [`${a.employee_id}|${a.business_date}`, a]));
    return (cloudWeek.employees || []).map((emp) => {
      const posObj = emp.position_id ? posById.get(emp.position_id) : null;
      const roleCode = String((posObj && (posObj.code || posObj.name)) || emp.position_code || 'WAITER').toUpperCase();
      const cells = {};
      weekDates.forEach((dt) => {
        const a = cellMap.get(`${emp.id}|${dt}`);
        if (!a) { cells[dt] = classifyShiftCell({ kind: 'unassigned' }); return; }
        const p = a.preset_id ? presetById.get(a.preset_id) : null;
        cells[dt] = classifyShiftCell({
          kind: (p && p.kind) || 'work',
          name: (p && p.name) || '',
          start: (p && p.start_time) || a.custom_start,
          end: (p && p.end_time) || a.custom_end,
          s1: (p && p.split_first_start) || (a.custom_start_2 ? a.custom_start : null),
          e1: (p && p.split_first_end) || (a.custom_start_2 ? a.custom_end : null),
          s2: (p && p.split_second_start) || a.custom_start_2 || null,
          e2: (p && p.split_second_end) || a.custom_end_2 || null,
        });
      });
      return { id: emp.id, name: emp.display_name || emp.name || emp.id, roleCode, cells };
    });
  }

  function rowsFromLocalRoster(rosterData, weekDates) {
    return (rosterData && Array.isArray(rosterData.staffRows) ? rosterData.staffRows : []).map((emp) => {
      const cells = {};
      weekDates.forEach((dt) => {
        const c = (emp.days && emp.days[dt]) || { kind: 'unassigned' };
        cells[dt] = classifyShiftCell({
          kind: c.kind === 'shift' ? 'work' : c.kind,
          name: c.label || c.shortLabel || '',
          start: c.start || null,
          end: c.end || null,
        });
      });
      return { id: emp.employee_id || emp.id, name: emp.staff_name || emp.name || emp.employee_id, roleCode: String(emp.position_code || 'WAITER').toUpperCase(), cells };
    });
  }

  function normalizeRosterForExport({ rosterData, cloudWeek, activeRole = 'ALL', branchName, ar = true }) {
    const isCloud = Boolean(cloudWeek && cloudWeek.week_start && Array.isArray(cloudWeek.employees));
    const weekStart = isCloud ? cloudWeek.week_start : ((rosterData && rosterData.weekStart) || new Date().toISOString().slice(0, 10));
    const weekDates = (!isCloud && rosterData && Array.isArray(rosterData.weekDates) && rosterData.weekDates.length === 7)
      ? rosterData.weekDates
      : Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));

    const rawRows = isCloud ? rowsFromCloudWeek(cloudWeek, weekDates) : rowsFromLocalRoster(rosterData, weekDates);
    const rows = (activeRole && activeRole !== 'ALL')
      ? rawRows.filter((r) => r.roleCode === String(activeRole).toUpperCase())
      : rawRows;

    rows.sort((a, b) => {
      const ai = ROLE_ORDER.indexOf(a.roleCode);
      const bi = ROLE_ORDER.indexOf(b.roleCode);
      return ai !== bi ? (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) : String(a.name).localeCompare(String(b.name));
    });

    const dailyStats = {};
    weekDates.forEach((dt) => {
      let onDuty = 0;
      let off = 0;
      rows.forEach((r) => {
        const k = r.cells[dt] && r.cells[dt].kind;
        if (k === 'work' || k === 'split') onDuty += 1;
        else if (k === 'off') off += 1;
      });
      dailyStats[dt] = { onDuty, off };
    });

    return { source: isCloud ? 'cloud' : 'local', branchName: branchName || 'OpsFlow · CEEN', weekStart, weekEnd: weekDates[6] || weekStart, weekDates, activeRole: activeRole || 'ALL', ar: Boolean(ar), rows, dailyStats };
  }

  function computeRosterExportLayout(model) {
    const pad = 32;
    const headerH = 92;
    const colHeadH = 54;
    const rowH = 50;
    const footerH = 52;
    const width = 1600;
    const roleW = 148;
    const nameW = 240;
    const dayW = Math.floor((width - pad * 2 - roleW - nameW) / 7);
    const tableW = roleW + nameW + dayW * 7;
    const height = Math.max(540, pad * 2 + headerH + colHeadH + Math.max(1, model.rows.length) * rowH + footerH);
    return { width, height, pad, headerH, colHeadH, rowH, footerH, roleW, nameW, dayW, tableW };
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
    ctx.closePath();
  }

  function drawHeaderAndColumns(ctx, model, L) {
    roundRect(ctx, L.pad, L.pad, L.tableW, L.headerH - 12, 14);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(model.ar ? `${model.branchName} — جدول دوام الفريق` : `${model.branchName} — Weekly Duty Roster`, L.pad + 24, L.pad + 30);
    ctx.fillStyle = '#94a3b8';
    ctx.font = `600 17px ${FONT}`;
    ctx.fillText(`${model.weekStart}  →  ${model.weekEnd}   ·   ${model.rows.length} ${model.ar ? 'موظف' : 'Staff'}`, L.pad + 24, L.pad + 60);

    const headY = L.pad + L.headerH;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(L.pad, headY, L.tableW, L.colHeadH);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(L.pad, headY, L.tableW, L.colHeadH);
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(model.ar ? 'المنصب' : 'ROLE', L.pad + L.roleW / 2, headY + L.colHeadH / 2);
    ctx.fillText(model.ar ? 'الموظف' : 'EMPLOYEE', L.pad + L.roleW + L.nameW / 2, headY + L.colHeadH / 2);

    model.weekDates.forEach((dt, idx) => {
      const cx = L.pad + L.roleW + L.nameW + idx * L.dayW;
      const [y, m, d] = dt.split('-').map(Number);
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      ctx.strokeRect(cx, headY, L.dayW, L.colHeadH);
      ctx.fillStyle = '#0f172a';
      ctx.font = `700 15px ${FONT}`;
      ctx.fillText(model.ar ? DOW_AR[dow] : DOW_EN[dow], cx + L.dayW / 2, headY + 19);
      ctx.fillStyle = '#475569';
      ctx.font = `600 13px ${FONT}`;
      ctx.fillText(`${d}/${m}`, cx + L.dayW / 2, headY + 39);
    });
  }

  function renderRosterCanvas(model) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const L = computeRosterExportLayout(model);
    const canvas = document.createElement('canvas');
    canvas.width = L.width;
    canvas.height = L.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, L.width, L.height);
    drawHeaderAndColumns(ctx, model, L);

    const bodyY = L.pad + L.headerH + L.colHeadH;
    model.rows.forEach((row, rIdx) => {
      const ry = bodyY + rIdx * L.rowH;
      ctx.fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
      ctx.fillRect(L.pad, ry, L.tableW, L.rowH);
      ctx.strokeStyle = '#e2e8f0';
      ctx.strokeRect(L.pad, ry, L.tableW, L.rowH);

      ctx.fillStyle = ROLE_COLORS[row.roleCode] || '#0284c7';
      ctx.fillRect(L.pad, ry, 6, L.rowH);
      ctx.font = `700 13px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(model.ar ? (ROLE_AR[row.roleCode] || row.roleCode) : row.roleCode, L.pad + L.roleW / 2 + 2, ry + L.rowH / 2);

      ctx.fillStyle = '#0f172a';
      ctx.font = `700 16px ${FONT}`;
      ctx.textAlign = 'left';
      ctx.fillText(String(row.name || '').slice(0, 22), L.pad + L.roleW + 14, ry + L.rowH / 2);

      model.weekDates.forEach((dt, idx) => {
        const cx = L.pad + L.roleW + L.nameW + idx * L.dayW;
        const cell = row.cells[dt] || { kind: 'empty', label: '—', color: '#94a3b8', bg: '#f8fafc' };
        roundRect(ctx, cx + 5, ry + 6, L.dayW - 10, L.rowH - 12, 8);
        ctx.fillStyle = cell.bg;
        ctx.fill();
        ctx.strokeStyle = cell.kind === 'empty' ? '#e2e8f0' : `${cell.color}55`;
        ctx.stroke();
        ctx.fillStyle = cell.color;
        ctx.font = cell.kind === 'split' ? `700 12px ${FONT}` : `700 14px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(cell.label, cx + L.dayW / 2, ry + L.rowH / 2);
      });
    });

    const footY = bodyY + Math.max(1, model.rows.length) * L.rowH;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(L.pad, footY, L.tableW, L.footerH);
    ctx.fillStyle = '#38bdf8';
    ctx.font = `700 15px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText(model.ar ? '👥 المناوبون يومياً' : '👥 ON-DUTY HEADCOUNT', L.pad + 18, footY + L.footerH / 2);
    model.weekDates.forEach((dt, idx) => {
      const cx = L.pad + L.roleW + L.nameW + idx * L.dayW;
      const st = model.dailyStats[dt] || { onDuty: 0, off: 0 };
      ctx.fillStyle = '#34d399';
      ctx.textAlign = 'center';
      ctx.fillText(model.ar ? `مناوب ${st.onDuty} · إجازة ${st.off}` : `${st.onDuty} On · ${st.off} Off`, cx + L.dayW / 2, footY + L.footerH / 2);
    });
    return canvas;
  }

  function renderRosterBlob(model, mimeType = 'image/jpeg', quality = 0.94) {
    return new Promise((resolve, reject) => {
      const canvas = renderRosterCanvas(model);
      if (!canvas || typeof canvas.toBlob !== 'function') { reject(new Error('Canvas unavailable')); return; }
      const fileName = `OpsFlow-Roster-${model.weekStart}.${mimeType === 'image/png' ? 'png' : 'jpg'}`;
      canvas.toBlob((blob) => {
        if (!blob) { reject(new Error('Image encode failed')); return; }
        const file = typeof File === 'function' ? new File([blob], fileName, { type: mimeType }) : blob;
        resolve({ blob, file, fileName });
      }, mimeType, quality);
    });
  }

  function buildWhatsAppRosterText(model, ar = true) {
    const lines = [
      ar ? `📅 *جدول دوام الفريق (${model.weekStart} — ${model.weekEnd})*\n👥 العدد: ${model.rows.length} موظف`
        : `📅 *Weekly Duty Roster (${model.weekStart} — ${model.weekEnd})*\n👥 Staff: ${model.rows.length}`,
      '',
    ];
    let lastRole = '';
    model.rows.forEach((row) => {
      if (row.roleCode !== lastRole) {
        lastRole = row.roleCode;
        lines.push(`*— ${ar ? (ROLE_AR[row.roleCode] || row.roleCode) : row.roleCode} —*`);
      }
      const days = model.weekDates.map((dt) => {
        const [y, m, d] = dt.split('-').map(Number);
        const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
        return `${ar ? DOW_AR[dow] : DOW_EN[dow]}: ${(row.cells[dt] && row.cells[dt].label) || '—'}`;
      }).join(' | ');
      lines.push(`• *${row.name}*: ${days}`);
    });
    return lines.join('\n');
  }

  const buildWhatsAppShareUrl = (text) => `https://wa.me/?text=${encodeURIComponent(String(text || ''))}`;

  function downloadRosterFile(file, fileName) {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || (file && file.name) || 'OpsFlow-Roster.jpg';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }

  async function shareRosterImage({ file, pngBlob, title, text, ar = true, nav = typeof navigator !== 'undefined' ? navigator : null }) {
    if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: title || 'OpsFlow Roster', text: text || '' });
        return { ok: true, mode: 'native-share', message: ar ? 'تم إرسال الصورة إلى شاشة المشاركة (واتساب) ✓' : 'Image sent to share sheet ✓' };
      } catch (err) {
        if (err && err.name === 'AbortError') return { ok: false, mode: 'cancelled', message: ar ? 'تم إلغاء المشاركة.' : 'Sharing cancelled.' };
      }
    }
    if (pngBlob && nav && nav.clipboard && typeof nav.clipboard.write === 'function' && typeof ClipboardItem === 'function') {
      try {
        await nav.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        return { ok: true, mode: 'clipboard', message: ar ? 'تم نسخ صورة الجدول — الصقها مباشرة في واتساب ✓' : 'Roster image copied — paste directly in WhatsApp ✓' };
      } catch {
        /* Fallback to file download if clipboard image write is blocked */
      }
    }
    downloadRosterFile(file, file && file.name);
    return { ok: true, mode: 'download', message: ar ? 'تم حفظ صورة الجدول JPG — أرفقها مباشرة في واتساب ✓' : 'Saved JPG image — attach it in WhatsApp ✓' };
  }

  FOH.scheduleRosterExport = {
    normalizeRosterForExport, computeRosterExportLayout, renderRosterCanvas, renderRosterBlob,
    buildWhatsAppRosterText, buildWhatsAppShareUrl, shareRosterImage, downloadRosterFile,
  };
})(window.FOH = window.FOH || {});
