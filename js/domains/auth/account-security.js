// foh-opening/js/domains/auth/account-security.js
// Pure account security engine: avatar resize/storage, password strength & verified change,
// salted SHA-256 PIN hashing/verification with lockout, and logout notice state.
(function (FOH) {
  'use strict';

  const AVATAR_PREFIX = 'foh-opening.avatar.';
  const PIN_PREFIX = 'foh-opening.pin.';
  const LOGOUT_NOTICE_KEY = 'foh-opening.loggedOutNotice';
  const MAX_PIN_ATTEMPTS = 5;
  const LOCKOUT_MS = 30000;

  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);
  const pick = (en, ar) => (isAr() ? ar : en);

  function userKeyFor(session) {
    if (!session) return 'guest';
    return String(session.userId || session.username || session.email || 'guest').toLowerCase();
  }

  function safeGet(store, key) {
    try { return store ? store.getItem(key) : null; } catch (err) { /* Restricted storage */ return null; }
  }

  function safeSet(store, key, val) {
    try {
      if (!store) return;
      if (val === null || val === undefined) store.removeItem(key);
      else store.setItem(key, val);
    } catch (err) { /* Storage quota or private mode */ }
  }

  function getAvatar(session) {
    if (!session) return '';
    return session.avatarDataUrl || safeGet(typeof localStorage !== 'undefined' ? localStorage : null, AVATAR_PREFIX + userKeyFor(session)) || '';
  }

  function saveAvatar(session, dataUrl) {
    if (!session) return;
    safeSet(typeof localStorage !== 'undefined' ? localStorage : null, AVATAR_PREFIX + userKeyFor(session), dataUrl || null);
    session.avatarDataUrl = dataUrl || '';
    if (FOH.sessionAuth && FOH.sessionAuth.saveSession) {
      FOH.sessionAuth.saveSession(session, { remember: session.remember !== false });
    }
  }

  function removeAvatar(session) {
    saveAvatar(session, '');
  }

  function initialsFor(session) {
    const f = (session && (session.firstName || session.displayName || session.username)) || 'U';
    const l = (session && session.lastName) || '';
    return ((f[0] || 'U') + (l[0] || '')).toUpperCase();
  }

  function applyAvatarToEl(node, session) {
    if (!node) return;
    const url = getAvatar(session);
    node.replaceChildren();
    if (url) {
      const img = document.createElement('img');
      img.className = 'avatar-photo';
      img.src = url;
      img.alt = (session && (session.displayName || session.username)) || 'Avatar';
      node.append(img);
      node.classList.add('has-photo');
    } else {
      node.textContent = initialsFor(session);
      node.classList.remove('has-photo');
    }
  }

  function resizeAvatarFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || '').startsWith('image/')) {
        return reject(new Error(pick('Please select a valid image file.', 'يرجى اختيار ملف صورة صالح.')));
      }
      if (file.size > 5 * 1024 * 1024) {
        return reject(new Error(pick('Image must be under 5 MB.', 'حجم الصورة يجب ألا يتجاوز 5 ميجابايت.')));
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(pick('Could not read image.', 'تعذر قراءة الصورة.')));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error(pick('Invalid image data.', 'بيانات الصورة غير صالحة.')));
        img.onload = () => {
          const size = 192;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const side = Math.min(img.width, img.height);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.82));
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  function scorePassword(pw) {
    const s = String(pw || '');
    const checks = {
      len8: s.length >= 8,
      upperLower: /[a-z]/.test(s) && /[A-Z]/.test(s),
      digit: /\d/.test(s),
      special: /[^A-Za-z0-9]/.test(s),
    };
    let score = 0;
    if (checks.len8) score++;
    if (checks.upperLower) score++;
    if (checks.digit) score++;
    if (checks.special && s.length >= 10) score++;
    const labels = [
      { en: 'Very weak', ar: 'ضعيفة جداً', cls: 'weak' },
      { en: 'Weak', ar: 'ضعيفة', cls: 'weak' },
      { en: 'Fair', ar: 'متوسطة', cls: 'fair' },
      { en: 'Strong', ar: 'قوية', cls: 'strong' },
      { en: 'Very strong', ar: 'قوية جداً', cls: 'strong' },
    ];
    return Object.assign({ score, checks }, labels[score] || labels[0]);
  }

  async function changeCloudPassword({ session, currentPassword, newPassword }) {
    const cfg = (FOH.sessionAuth && FOH.sessionAuth.CONFIG) || {
      url: 'https://jncnbwwhjmouxptqfjaz.supabase.co',
      anonKey: 'sb_publishable_82pr7lscQZiCiyxUT_TTEA_J9IhKuz1',
    };
    if (!session || !session.accessToken || !session.email) {
      return { ok: false, message: pick('Cloud sign-in required.', 'يتطلب الاتصال بحساب السحابة.') };
    }
    try {
      const verifyRes = await fetch(cfg.url + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: session.email, password: currentPassword }),
      });
      if (!verifyRes.ok) {
        return { ok: false, message: pick('Current password is incorrect.', 'كلمة المرور الحالية غير صحيحة.') };
      }
      const verified = await verifyRes.json();
      const freshToken = (verified && verified.access_token) || session.accessToken;
      const updRes = await fetch(cfg.url + '/auth/v1/user', {
        method: 'PUT',
        headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + freshToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: newPassword }),
      });
      if (!updRes.ok) {
        return { ok: false, message: pick('Could not update password. Try again.', 'تعذر تحديث كلمة المرور. حاول لاحقاً.') };
      }
      return { ok: true };
    } catch (err) {
      /* Network failure during password update */
      return { ok: false, message: pick('Network error. Check your connection.', 'خطأ في الاتصال بالخادم.') };
    }
  }

  async function hashPin(pin, salt) {
    const payload = String(salt) + ':' + String(pin);
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'fnv_' + (h >>> 0).toString(16).padStart(8, '0');
  }

  function loadPinRecord(userKey) {
    const raw = safeGet(typeof localStorage !== 'undefined' ? localStorage : null, PIN_PREFIX + userKey);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (err) { /* Corrupted PIN record */ return null; }
  }

  function hasPin(userKey) {
    const rec = loadPinRecord(userKey);
    return Boolean(rec && rec.hash && rec.salt);
  }

  async function setPin(userKey, pin) {
    const clean = String(pin || '').trim();
    if (!/^\d{4,6}$/.test(clean)) throw new Error('PIN must be 4-6 digits');
    const salt = 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
    const hash = await hashPin(clean, salt);
    safeSet(typeof localStorage !== 'undefined' ? localStorage : null, PIN_PREFIX + userKey, JSON.stringify({
      salt, hash, attempts: 0, lockedUntil: 0, updatedAt: new Date().toISOString(),
    }));
    return true;
  }

  function removePin(userKey) {
    safeSet(typeof localStorage !== 'undefined' ? localStorage : null, PIN_PREFIX + userKey, null);
  }

  async function verifyPin(userKey, pin) {
    const rec = loadPinRecord(userKey);
    if (!rec || !rec.hash) return { ok: false, reason: 'not_set' };
    const now = Date.now();
    if (rec.lockedUntil && now < rec.lockedUntil) {
      return { ok: false, reason: 'locked', waitSec: Math.ceil((rec.lockedUntil - now) / 1000) };
    }
    const candidate = await hashPin(String(pin || '').trim(), rec.salt);
    if (candidate === rec.hash) {
      rec.attempts = 0;
      rec.lockedUntil = 0;
      safeSet(typeof localStorage !== 'undefined' ? localStorage : null, PIN_PREFIX + userKey, JSON.stringify(rec));
      return { ok: true };
    }
    rec.attempts = (rec.attempts || 0) + 1;
    if (rec.attempts >= MAX_PIN_ATTEMPTS) {
      rec.lockedUntil = now + LOCKOUT_MS;
      rec.attempts = 0;
    }
    safeSet(typeof localStorage !== 'undefined' ? localStorage : null, PIN_PREFIX + userKey, JSON.stringify(rec));
    return {
      ok: false,
      reason: rec.lockedUntil > now ? 'locked' : 'mismatch',
      waitSec: rec.lockedUntil > now ? Math.ceil((rec.lockedUntil - now) / 1000) : 0,
      remaining: Math.max(0, MAX_PIN_ATTEMPTS - rec.attempts),
    };
  }

  function markLogoutNotice() {
    safeSet(typeof sessionStorage !== 'undefined' ? sessionStorage : null, LOGOUT_NOTICE_KEY, '1');
  }

  function consumeLogoutNotice() {
    const store = typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    const had = safeGet(store, LOGOUT_NOTICE_KEY) === '1';
    if (had) safeSet(store, LOGOUT_NOTICE_KEY, null);
    return had;
  }

  FOH.accountSecurity = {
    AVATAR_PREFIX, PIN_PREFIX, userKeyFor,
    getAvatar, saveAvatar, removeAvatar, applyAvatarToEl, resizeAvatarFile,
    scorePassword, changeCloudPassword,
    hashPin, hasPin, setPin, removePin, verifyPin,
    markLogoutNotice, consumeLogoutNotice,
  };
})(window.FOH = window.FOH || {});
