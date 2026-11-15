// foh-opening/js/domains/tasks/schedule-proxy-wizard.js
// Manager On-Behalf Schedule Request Entry (For Non-App Staff)
(function (FOH) {
  'use strict';

  function toast(msg) {
    if (FOH.edit && FOH.edit.toast) FOH.edit.toast(msg);
  }

  function newUuid() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function dayLabel(iso, ar) {
    if (!iso) return ar ? 'بدون' : 'None';
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const arr = ar
      ? ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return `${arr[dow] || ''} ${String(iso).slice(5)}`;
  }

  /** Records an OFF day or specific Shift pick entered by the manager on behalf of offline staff. */
  function recordManagerProxyPick({ staffId, staffName, positionCode, weekStart, offDate, shiftPick, autoApprove = true }) {
    const s = FOH.scheduleMatrixStore;
    if (!s) return { ok: false, message: 'Schedule store unavailable' };
    const ws = weekStart || s.nextWeekStartISO();
    const state = s.loadMatrixState();
    const mgr = s.resolveEmployeeContext();
    const normRole = s.normalizeRoleCode(positionCode || 'WAITER');
    const picks = state.weekly_picks || [];
    const existing = picks.find((p) => p.week_start === ws && p.employee_id === staffId);

    const nextShiftPicks = existing && Array.isArray(existing.shift_picks) ? [...existing.shift_picks] : [];
    if (shiftPick && shiftPick.business_date) {
      const idx = nextShiftPicks.findIndex((sp) => sp.business_date === shiftPick.business_date);
      if (idx >= 0) nextShiftPicks[idx] = shiftPick;
      else nextShiftPicks.push(shiftPick);
    }

    const pick = Object.assign({}, existing || {}, {
      id: (existing && existing.id) || newUuid(),
      week_start: ws,
      employee_id: staffId,
      staff_id: staffId,
      staff_name: staffName || (existing && existing.staff_name) || 'Staff',
      position_code: normRole,
      level: (existing && existing.level) || 1,
      off_date: offDate || (existing && existing.off_date) || null,
      shift_picks: nextShiftPicks,
      source: 'manager_proxy',
      status: autoApprove ? 'approved' : 'pending',
      synced_to_schedule: !!autoApprove,
      reviewed_by_name: autoApprove ? (mgr.staffName || 'Manager') : '',
      reviewed_at: autoApprove ? new Date().toISOString() : undefined,
      created_at: (existing && existing.created_at) || new Date().toISOString(),
    });

    state.weekly_picks = picks.filter((p) => p.id !== pick.id && !(p.week_start === ws && p.employee_id === staffId)).concat([pick]);
    s.saveMatrixState(state);

    if (offDate && FOH.dayOff && FOH.dayOff.loadDayOffList && FOH.dayOff.saveDayOffList) {
      const legacy = FOH.dayOff.loadDayOffList().filter((r) => !(r.staffId === staffId && r.date === offDate));
      legacy.unshift({
        id: pick.id,
        staffId,
        staffName: pick.staff_name,
        date: offDate,
        kind: 'off',
        preferredDow: null,
        reason: 'Manager Recorded On Behalf',
        status: pick.status,
        syncedToSchedule: !!autoApprove,
        reviewedBy: pick.reviewed_by_name || '',
      });
      FOH.dayOff.saveDayOffList(legacy);
    }

    if (FOH.cloudSync && FOH.cloudSync.apiCall) {
      FOH.cloudSync.apiCall('POST', '/v1/foh-opening/schedule/weekly-picks', {
        employee_id: pick.employee_id,
        week_start: pick.week_start,
        position_code: pick.position_code,
        off_date: pick.off_date,
        shift_picks: pick.shift_picks,
        status: pick.status,
      });
    }
    return { ok: true, pick };
  }

  function pickShiftAndSave({ picker, member, posCode, weekStart, targetDate, ar, onRefresh }) {
    const presets = (FOH.scheduleMatrixStore && FOH.scheduleMatrixStore.SHIFT_PRESETS) || [];
    const presetLabel = (p) => (ar ? (p.labelAr || p.labelEn || p.key) : (p.labelEn || p.labelAr || p.key));
    picker({
      title: ar ? '4️⃣ اختر الشفت المطلوب' : '4️⃣ Select Desired Shift',
      subtitle: `${member.name} · ${dayLabel(targetDate, ar)}`,
      icon: '⏰',
      items: presets.map((p) => {
        const key = p.key || p.preset_code;
        const label = presetLabel(p);
        const start = p.start || p.start_hm || '';
        const end = p.end || p.end_hm || '';
        return { value: key, icon: p.icon || '⏰', label: `${label} (${start} – ${end})` };
      }),
      onSelect: (presetKey) => {
        const preset = presets.find((p) => (p.key || p.preset_code) === presetKey);
        if (!preset) return;
        const label = presetLabel(preset);
        const res = recordManagerProxyPick({
          staffId: member.id,
          staffName: member.name,
          positionCode: posCode,
          weekStart,
          shiftPick: {
            business_date: targetDate,
            preset_key: presetKey,
            preset_code: presetKey,
            preset_name: label,
          },
          autoApprove: true,
        });
        toast(res.ok ? (ar ? `✓ تم تسجيل شفت ${label} لـ ${member.name}` : `✓ Recorded ${label} for ${member.name}`) : res.message);
        if (res.ok && onRefresh) onRefresh();
      },
    });
  }

  function openProxyRequestWizard(ar, onRefresh) {
    const picker = FOH.modalPicker && FOH.modalPicker.open;
    const s = FOH.scheduleMatrixStore;
    if (!picker || !s) return;
    const S = FOH.state;
    const roleMap = new Map(((S && S.tpl && S.tpl.roles) || []).map((r) => [r.id, r.name]));
    const staffList = ((S && S.tpl && S.tpl.staff) || []).filter((m) => m.active !== false);
    if (!staffList.length) {
      toast(ar ? 'لا يوجد موظفون مسجلون حالياً' : 'No active employees found');
      return;
    }

    const weekStart = s.nextWeekStartISO();
    const weekDates = s.datesInIsoWeek(weekStart);

    picker({
      title: ar ? '1️⃣ اختر الموظف' : '1️⃣ Select Employee',
      subtitle: ar ? 'لتسجيل طلب إجازة أو شفت نيابة عنه (للموظفين بدون التطبيق)' : 'Record OFF or shift preference for offline staff',
      icon: '👤',
      items: staffList.map((m) => ({ value: m.id, label: m.name, subtitle: roleMap.get(m.role) || m.role || 'Staff' })),
      onSelect: (staffId) => {
        const member = staffList.find((m) => m.id === staffId);
        if (!member) return;
        const posCode = s.normalizeRoleCode(roleMap.get(member.role) || member.role || 'WAITER');
        picker({
          title: ar ? `2️⃣ نوع طلب ${member.name}` : `2️⃣ Request Type — ${member.name}`,
          subtitle: ar ? `للأسبوع القادم (${weekStart})` : `Next planning week (${weekStart})`,
          icon: '📝',
          items: [
            { value: 'off', label: ar ? '🏖️ طلب يوم إجازة (OFF Day)' : '🏖️ Request OFF Day' },
            { value: 'shift', label: ar ? '⏰ تحديد وقت دوام / شفت معين' : '⏰ Request Specific Shift Time' },
          ],
          onSelect: (reqType) => {
            picker({
              title: ar ? '3️⃣ اختر اليوم المطلوب' : '3️⃣ Select Target Day',
              subtitle: ar ? 'أيام الأسبوع القادم' : 'Next week dates',
              icon: '📅',
              items: weekDates.map((d) => {
                const iso = typeof d === 'string' ? d : d.date;
                return { value: iso, label: dayLabel(iso, ar) };
              }),
              onSelect: (targetDate) => {
                if (reqType === 'off') {
                  const res = recordManagerProxyPick({
                    staffId: member.id,
                    staffName: member.name,
                    positionCode: posCode,
                    weekStart,
                    offDate: targetDate,
                    autoApprove: true,
                  });
                  toast(res.ok ? (ar ? `✓ تم تسجيل واعتماد إجازة ${member.name}` : `✓ Recorded & approved OFF for ${member.name}`) : res.message);
                  if (res.ok && onRefresh) onRefresh();
                  return;
                }
                pickShiftAndSave({ picker, member, posCode, weekStart, targetDate, ar, onRefresh });
              },
            });
          },
        });
      },
    });
  }

  if (FOH.scheduleMatrixStore) {
    FOH.scheduleMatrixStore.recordManagerProxyPick = recordManagerProxyPick;
  }

  FOH.scheduleProxyWizard = {
    recordManagerProxyPick,
    openProxyRequestWizard,
  };
})(window.FOH = window.FOH || {});
