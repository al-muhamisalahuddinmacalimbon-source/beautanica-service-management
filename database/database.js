/**
 * Beautanica Beauty Studio — Supabase Database & Domain Services
 * Implements all 11 ERD entities, enumerations, and control services.
 * No pre-loaded demo data: all tables initialize empty.
 */
(function (global) {
  'use strict';

  const SESSION_KEY = 'beautanica_session_v1';

  /* =========================================================================
   * Enumerations (matching ERD & Class Diagram)
   * ========================================================================= */
  const UserRole = Object.freeze({
    ADMIN: 'ADMIN',
    STAFF: 'STAFF'
  });

  const AppointmentStatus = Object.freeze({
    PENDING: 'PENDING',
    CONFIRMED: 'CONFIRMED',
    COMPLETED: 'COMPLETED',
    CANCELLED: 'CANCELLED',
    REJECTED: 'REJECTED'
  });

  const BookingSource = Object.freeze({
    ONLINE: 'ONLINE',
    WALK_IN: 'WALK_IN',
    CALL: 'CALL',
    FACEBOOK: 'FACEBOOK'
  });

  const RequestStatus = Object.freeze({
    PENDING: 'PENDING',
    APPROVED: 'APPROVED',
    REJECTED: 'REJECTED'
  });

  const RecipientType = Object.freeze({
    STAFF: 'STAFF',
    CUSTOMER: 'CUSTOMER'
  });

  const SERVICE_CATEGORIES = Object.freeze([
    'Nail Care',
    'Foot Care',
    'Enhancements',
    'Add-ons',
    'Package',
    'Wax Services',
    'Brows',
    'Hair & Make-Up',
    'Eyelashes'
  ]);
  const SERVICE_COLUMNS = 'service_id, service_name, category, description, price, duration_minutes, is_active, created_at';

  const DAY_NAMES = Object.freeze([
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday'
  ]);

  /* =========================================================================
   * Pure-JS SHA-256 (works on both file:// and http:// origins)
   * ========================================================================= */
  function utf8ToBytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(String(str)));
    }
    const bytes = [];
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      let c = s.charCodeAt(i);
      if (c < 0x80) {
        bytes.push(c);
      } else if (c < 0x800) {
        bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      } else {
        bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
      }
    }
    return bytes;
  }

  function sha256Hex(input) {
    const data = utf8ToBytes(input);
    const bitLen = data.length * 8;
    data.push(0x80);
    while (data.length % 64 !== 56) {
      data.push(0x00);
    }
    const hiBits = Math.floor(bitLen / 0x100000000);
    const loBits = bitLen >>> 0;
    data.push(
      (hiBits >>> 24) & 0xff,
      (hiBits >>> 16) & 0xff,
      (hiBits >>> 8) & 0xff,
      hiBits & 0xff,
      (loBits >>> 24) & 0xff,
      (loBits >>> 16) & 0xff,
      (loBits >>> 8) & 0xff,
      loBits & 0xff
    );

    const H = [
      0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
      0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ];
    const K = [
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));

    for (let offset = 0; offset < data.length; offset += 64) {
      const w = new Array(64);
      for (let i = 0; i < 16; i++) {
        const idx = offset + i * 4;
        w[i] = ((data[idx] << 24) | (data[idx + 1] << 16) | (data[idx + 2] << 8) | data[idx + 3]) >>> 0;
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }

      let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;

        h = g;
        g = f;
        f = e;
        e = (d + temp1) >>> 0;
        d = c;
        c = b;
        b = a;
        a = (temp1 + temp2) >>> 0;
      }

      H[0] = (H[0] + a) >>> 0;
      H[1] = (H[1] + b) >>> 0;
      H[2] = (H[2] + c) >>> 0;
      H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0;
      H[5] = (H[5] + f) >>> 0;
      H[6] = (H[6] + g) >>> 0;
      H[7] = (H[7] + h) >>> 0;
    }

    return H.map((v) => v.toString(16).padStart(8, '0')).join('');
  }

  function generateSalt() {
    if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
      const arr = new Uint8Array(12);
      global.crypto.getRandomValues(arr);
      return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return String(Date.now()) + Math.random().toString(16).slice(2);
  }

  function hashPassword(plain) {
    const salt = generateSalt();
    return 'sha256$' + salt + '$' + sha256Hex(salt + ':' + String(plain));
  }

  function verifyPasswordHash(plain, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== 'sha256') return false;
    const expected = sha256Hex(parts[1] + ':' + String(plain));
    return expected === parts[2];
  }

  /* =========================================================================
   * Local Date, Time & Formatting Helpers (zero UTC-shift bugs)
   * ========================================================================= */
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatLocalISO(dateObj) {
    return (
      dateObj.getFullYear() +
      '-' +
      pad2(dateObj.getMonth() + 1) +
      '-' +
      pad2(dateObj.getDate()) +
      'T' +
      pad2(dateObj.getHours()) +
      ':' +
      pad2(dateObj.getMinutes()) +
      ':' +
      pad2(dateObj.getSeconds())
    );
  }

  function nowISO() {
    return formatLocalISO(new Date());
  }

  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function plusDaysISO(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function toLocalDateTimeISO(dateStr, timeStr) {
    if (!dateStr || !timeStr) return '';
    const cleanTime = timeStr.length === 5 ? timeStr + ':00' : timeStr.slice(0, 8);
    return dateStr + 'T' + cleanTime;
  }

  function parseLocalDateTime(dtStr) {
    if (!dtStr || typeof dtStr !== 'string') return new Date(NaN);
    const cleaned = dtStr.replace(' ', 'T').slice(0, 19);
    const [datePart, timePart = '00:00:00'] = cleaned.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh = 0, mm = 0, ss = 0] = timePart.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, ss, 0);
  }

  function addMinutesToISO(dtStr, minutes) {
    const d = parseLocalDateTime(dtStr);
    if (Number.isNaN(d.getTime())) return '';
    d.setMinutes(d.getMinutes() + Number(minutes || 0));
    return formatLocalISO(d);
  }

  function getDatePart(dtStr) {
    return dtStr ? String(dtStr).slice(0, 10) : '';
  }

  function getTimePart(dtStr) {
    if (!dtStr) return '';
    const s = String(dtStr);
    return s.includes('T') ? s.slice(11, 16) : s.slice(0, 5);
  }

  function getDayOfWeek(dateStr) {
    const [y, m, d] = String(dateStr).split('-').map(Number);
    return new Date(y, m - 1, d).getDay();
  }

  function timeToMinutes(hhmm) {
    const [h, m] = String(hhmm).slice(0, 5).split(':').map(Number);
    return h * 60 + m;
  }

  function minutesToTime(totalMinutes) {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return pad2(h) + ':' + pad2(m);
  }

  function rangesOverlap(startA, endA, startB, endB) {
    const a1 = parseLocalDateTime(startA).getTime();
    const a2 = parseLocalDateTime(endA).getTime();
    const b1 = parseLocalDateTime(startB).getTime();
    const b2 = parseLocalDateTime(endB).getTime();
    if ([a1, a2, b1, b2].some(Number.isNaN)) return false;
    return a1 < b2 && b1 < a2;
  }

  function formatDate(dateOrIso) {
    if (!dateOrIso) return 'Not selected';
    const d = parseLocalDateTime(getDatePart(dateOrIso) + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatTime(timeOrIso) {
    if (!timeOrIso) return '—';
    const hhmm = getTimePart(timeOrIso);
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return '—';
    return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-PH', {
      hour: 'numeric',
      minute: '2-digit'
    });
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    return formatDate(iso) + ' · ' + formatTime(iso);
  }

  function formatPrice(val) {
    const num = Number(val);
    if (Number.isNaN(num)) return '₱0.00';
    return '₱' + num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatAppointmentRef(appointmentId) {
    return 'BT-' + String(appointmentId).padStart(4, '0');
  }

  function formatSourceLabel(source) {
    switch (source) {
      case BookingSource.ONLINE: return 'Online';
      case BookingSource.WALK_IN: return 'Walk-in';
      case BookingSource.CALL: return 'Call';
      case BookingSource.FACEBOOK: return 'Facebook';
      default: return source || '—';
    }
  }

  function normalizePhone(raw) {
    let digits = String(raw || '').replace(/[\s\-()]/g, '');
    if (digits.startsWith('+639') && digits.length === 13) {
      digits = '0' + digits.slice(3);
    } else if (digits.startsWith('639') && digits.length === 12) {
      digits = '0' + digits.slice(2);
    }
    return digits;
  }

  function isValidPHPhone(raw) {
    return /^09\d{9}$/.test(normalizePhone(raw));
  }

  function isValidEmail(raw) {
    if (!raw) return true;
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(raw).trim());
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function getSupabaseClient() {
    if (!global.supabaseClient) {
      throw new Error('Supabase client is not initialized. Load supabase-client.js first.');
    }
    return global.supabaseClient;
  }

  function asArray(value) {
    if (!Array.isArray(value)) return [];
    const rows = value.filter((row) => row !== null && row !== undefined);
    if (rows.length !== value.length) {
      console.error('Ignoring null or undefined entries in database results.');
    }
    return rows;
  }

  async function getBookingAddOns(form, service) {
    const rawIds = Array.isArray(form.addon_service_ids) ? form.addon_service_ids : [];
    const ids = Array.from(new Set(rawIds.map(Number)));
    if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
      return { addons: [], error: 'Select valid add-ons.' };
    }
    if (!ids.length) return { addons: [], error: null };
    if (!['Nail Care', 'Enhancements'].includes(service.category)) {
      return { addons: [], error: 'Add-ons are only available with Nail Care or Enhancements services.' };
    }

    const availableAddOns = await selectRows('service', (q) =>
      q.in('service_id', ids).eq('category', 'Add-ons').eq('is_active', true)
    );
    if ((availableAddOns?.length ?? 0) !== ids.length) {
      return { addons: [], error: 'One or more selected add-ons are no longer available.' };
    }
    const byId = new Map(availableAddOns.map((addon) => [Number(addon.service_id), addon]));
    return { addons: ids.map((id) => byId.get(id)), error: null };
  }

  function bookingNotes(notes, addons) {
    const addOnNote = addons.length
      ? '[Beautanica add-ons] Add-ons: ' +
        addons.map((addon) => addon.service_name + ' (' + formatPrice(addon.price) + ')').join('; ')
      : '';
    return [addOnNote, String(notes || '').trim()].filter(Boolean).join('\n');
  }

  async function selectRows(table, configure) {
    let query = getSupabaseClient().from(table).select('*');
    if (configure) query = configure(query);
    const { data, error } = await query;
    if (error) throw error;
    return asArray(data);
  }

  async function selectOne(table, configure) {
    let query = getSupabaseClient().from(table).select('*');
    if (configure) query = configure(query);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    return data;
  }

  async function insertOne(table, values) {
    const { data, error } = await getSupabaseClient()
      .from(table)
      .insert(values)
      .select('*')
      .single();
    if (error) throw error;
    return data;
  }

  async function updateOne(table, idColumn, id, values) {
    const { data, error } = await getSupabaseClient()
      .from(table)
      .update(values)
      .eq(idColumn, id)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    return data;
  }

  async function deleteRows(table, configure) {
    let query = getSupabaseClient().from(table).delete();
    if (configure) query = configure(query);
    const { error } = await query;
    if (error) throw error;
  }

  function queryError(error) {
    return error && error.message ? error.message : String(error || 'Database request failed.');
  }

  function databaseFailure(error) {
    return { ok: false, error: queryError(error) };
  }

  /* =========================================================================
   * Entity Domain Helpers (matching Class Diagram methods)
   * ========================================================================= */
  const Entities = {
    UserAccount: {
      verifyPassword(user, pw) {
        return Boolean(user && verifyPasswordHash(pw, user.password_hash));
      },
      isAdmin(user) {
        return Boolean(user && user.role === UserRole.ADMIN);
      }
    },

    Service: {
      computeEnd(service, startAt) {
        if (!service) return '';
        return addMinutesToISO(startAt, service.duration_minutes);
      }
    },

    EmployeeSchedule: {
      covers(scheduleRow, startAt, endAt) {
        if (!scheduleRow || !startAt || !endAt) return false;
        const startDate = getDatePart(startAt);
        const endDate = getDatePart(endAt);
        if (startDate !== endDate) return false;
        if (Number(scheduleRow.day_of_week) !== getDayOfWeek(startDate)) return false;
        const reqStart = timeToMinutes(getTimePart(startAt));
        const reqEnd = timeToMinutes(getTimePart(endAt));
        const schedStart = timeToMinutes(scheduleRow.start_time);
        const schedEnd = timeToMinutes(scheduleRow.end_time);
        return reqStart >= schedStart && reqEnd <= schedEnd;
      }
    },

    EmployeeUnavailability: {
      overlaps(unavailRow, startAt, endAt) {
        if (!unavailRow) return false;
        return rangesOverlap(unavailRow.start_at, unavailRow.end_at, startAt, endAt);
      }
    },

    Employee: {
      canPerform(db, employeeId, serviceId) {
        const assignments = asArray(db && db.employee_service);
        return assignments.some(
          (row) => Number(row.employee_id) === Number(employeeId) && Number(row.service_id) === Number(serviceId)
        );
      },
      worksAt(db, employeeId, startAt, endAt) {
        const schedules = asArray(db && db.employee_schedule)
          .filter((s) => Number(s.employee_id) === Number(employeeId));
        const covered = schedules.some((s) => Entities.EmployeeSchedule.covers(s, startAt, endAt));
        if (!covered) return false;
        const blocked = asArray(db && db.employee_unavailability).some(
          (u) => Number(u.employee_id) === Number(employeeId) && Entities.EmployeeUnavailability.overlaps(u, startAt, endAt)
        );
        return !blocked;
      }
    },

    Appointment: {
      canTransitionTo(currentStatus, nextStatus) {
        const allowed = {
          [AppointmentStatus.PENDING]: [
            AppointmentStatus.CONFIRMED,
            AppointmentStatus.REJECTED,
            AppointmentStatus.CANCELLED
          ],
          [AppointmentStatus.CONFIRMED]: [
            AppointmentStatus.COMPLETED,
            AppointmentStatus.CANCELLED
          ],
          [AppointmentStatus.COMPLETED]: [],
          [AppointmentStatus.CANCELLED]: [],
          [AppointmentStatus.REJECTED]: []
        };
        return (allowed[currentStatus] || []).includes(nextStatus);
      }
    },

    Customer: {
      getUpcoming(db, customerId) {
        const nowTs = Date.now();
        return asArray(db && db.appointment)
          .filter((a) => {
            if (Number(a.customer_id) !== Number(customerId)) return false;
            const isActiveStatus =
              a.status === AppointmentStatus.PENDING || a.status === AppointmentStatus.CONFIRMED;
            const endTs = parseLocalDateTime(a.end_at).getTime();
            return isActiveStatus && (Number.isNaN(endTs) || endTs >= nowTs);
          })
          .sort((a, b) => String(a.start_at).localeCompare(String(b.start_at)));
      },
      getHistory(db, customerId) {
        const upcomingIds = new Set(Entities.Customer.getUpcoming(db, customerId).map((a) => a.appointment_id));
        return asArray(db && db.appointment)
          .filter((a) => Number(a.customer_id) === Number(customerId) && !upcomingIds.has(a.appointment_id))
          .sort((a, b) => String(b.start_at).localeCompare(String(a.start_at)));
      }
    }
  };

  /* =========================================================================
   * Control Services (matching Class Diagram Page 2)
   * ========================================================================= */

  const NotificationService = {};
  const AuthService = {};
  const CatalogService = {};
  const AvailabilityService = {};
  const BookingService = {};
  const AppointmentService = {};
  const RescheduleService = {};

  Object.assign(NotificationService, {
    async _push(db, appointmentId, recipientType, message) {
      return await insertOne('notification', {
        appointment_id: Number(appointmentId),
        recipient_type: recipientType,
        message: String(message || '').slice(0, 255),
        is_read: false,
        created_at: nowISO()
      });
    },

    async notifyStaff(appointmentId, message) {
      return await this._push(null, appointmentId, RecipientType.STAFF, message);
    },

    async notifyCustomer(appointmentId, message) {
      return await this._push(null, appointmentId, RecipientType.CUSTOMER, message);
    },

    async getStaffNotifications() {
      return await selectRows('notification', (q) =>
        q.eq('recipient_type', RecipientType.STAFF).order('created_at', { ascending: false })
      );
    },

    async getCustomerNotifications(customerId) {
      const appointments = await selectRows('appointment', (q) => q.eq('customer_id', customerId));
      const ids = appointments.map((a) => a.appointment_id);
      if (!ids.length) return [];
      return await selectRows('notification', (q) =>
        q.eq('recipient_type', RecipientType.CUSTOMER)
          .in('appointment_id', ids)
          .order('created_at', { ascending: false })
      );
    },

    async markRead(notificationId) {
      const row = await updateOne('notification', 'notification_id', notificationId, { is_read: true });
      return Boolean(row);
    },

    async markAllStaffRead() {
      const { error } = await getSupabaseClient()
        .from('notification')
        .update({ is_read: true })
        .eq('recipient_type', RecipientType.STAFF);
      if (error) throw error;
    },

    async markAllCustomerRead(customerId) {
      const appointments = await selectRows('appointment', (q) => q.eq('customer_id', customerId));
      const ids = appointments.map((a) => a.appointment_id);
      if (ids.length) {
        const { error } = await getSupabaseClient()
          .from('notification')
          .update({ is_read: true })
          .eq('recipient_type', RecipientType.CUSTOMER)
          .in('appointment_id', ids);
        if (error) throw error;
      }
    }
  });

  Object.assign(AuthService, {
    async hasAnyUsers() {
      const users = await selectRows('user_account', (q) => q.select('user_id').limit(1));
      return users.length > 0;
    },

    async setupInitialAdmin(data) {
      try {
        const users = await selectRows('user_account', (q) => q.select('user_id').limit(1));
        if (users.length) {
          return { ok: false, error: 'An administrator account already exists. Please sign in.' };
        }
        const fullName = String(data.full_name || '').trim();
        const username = String(data.username || '').trim();
        const password = String(data.password || '');
        if (!fullName || !username || password.length < 6) {
          return { ok: false, error: 'Enter full name, username, and a password of at least 6 characters.' };
        }
        if (username.length > 50 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
          return { ok: false, error: 'Username may only contain letters, numbers, dots, underscores, or hyphens.' };
        }
        const account = await insertOne('user_account', {
          username,
          password_hash: hashPassword(password),
          full_name: fullName.slice(0, 100),
          role: UserRole.ADMIN,
          is_active: true,
          created_at: nowISO()
        });
        this._setSession(account);
        return { ok: true, user: this._safeUser(account) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async login(username, password) {
      try {
        const cleanUser = String(username || '').trim().toLowerCase();
        const account = await selectOne('user_account', (q) =>
          q.ilike('username', cleanUser.replace(/([%_\\])/g, '\\$1'))
        );
        if (!account) return { ok: false, error: 'Invalid username or password.' };
        if (!account.is_active) {
          return { ok: false, error: 'This staff account is deactivated. Contact an administrator.' };
        }
        if (!Entities.UserAccount.verifyPassword(account, password)) {
          return { ok: false, error: 'Invalid username or password.' };
        }
        this._setSession(account);
        return { ok: true, user: this._safeUser(account) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async logout() {
      try {
        global.sessionStorage.removeItem(SESSION_KEY);
      } catch (error) {
        return databaseFailure(error);
      }
      return { ok: true };
    },

    _setSession(account) {
      global.sessionStorage.setItem(SESSION_KEY, JSON.stringify(this._safeUser(account)));
    },

    _safeUser(account) {
      return {
        user_id: account.user_id,
        username: account.username,
        full_name: account.full_name,
        role: account.role,
        is_active: account.is_active,
        created_at: account.created_at
      };
    },

    async getCurrentUser() {
      try {
        const raw = global.sessionStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        const session = JSON.parse(raw);
        const fresh = await selectOne('user_account', (q) =>
          q.eq('user_id', session.user_id).eq('is_active', true)
        );
        if (!fresh) {
          await this.logout();
          return null;
        }
        return this._safeUser(fresh);
      } catch (error) {
        throw new Error(queryError(error));
      }
    },

    async requireRole(role) {
      const user = await this.getCurrentUser();
      if (!user) return { ok: false, error: 'Authentication required.' };
      if (role === UserRole.ADMIN && !Entities.UserAccount.isAdmin(user)) {
        return { ok: false, error: 'Administrator privileges required.' };
      }
      return { ok: true, user };
    },

    async listUsers() {
      const auth = await this.requireRole(UserRole.ADMIN);
      if (!auth.ok) return { ok: false, error: auth.error, users: [] };
      const users = await selectRows('user_account', (q) => q.order('created_at'));
      return { ok: true, users: users.map((u) => this._safeUser(u)) };
    },

    async createUser(data) {
      try {
        const auth = await this.requireRole(UserRole.ADMIN);
        if (!auth.ok) return { ok: false, error: auth.error };
        const fullName = String(data.full_name || '').trim();
        const username = String(data.username || '').trim();
        const password = String(data.password || '');
        const role = data.role === UserRole.ADMIN ? UserRole.ADMIN : UserRole.STAFF;
        if (!fullName || !username || password.length < 6) {
          return { ok: false, error: 'Enter full name, username, and a password of at least 6 characters.' };
        }
        if (username.length > 50 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
          return { ok: false, error: 'Username may only contain letters, numbers, dots, underscores, or hyphens.' };
        }
        const exists = await selectOne('user_account', (q) =>
          q.ilike('username', username.replace(/([%_\\])/g, '\\$1'))
        );
        if (exists) return { ok: false, error: 'Username is already taken.' };
        const account = await insertOne('user_account', {
          username,
          password_hash: hashPassword(password),
          full_name: fullName.slice(0, 100),
          role,
          is_active: true,
          created_at: nowISO()
        });
        return { ok: true, user: this._safeUser(account) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async toggleUserActive(userId) {
      try {
        const auth = await this.requireRole(UserRole.ADMIN);
        if (!auth.ok) return { ok: false, error: auth.error };
        const target = await selectOne('user_account', (q) => q.eq('user_id', userId));
        if (!target) return { ok: false, error: 'Account not found.' };
        if (Number(target.user_id) === Number(auth.user.user_id) && target.is_active) {
          return { ok: false, error: 'You cannot deactivate your own active account.' };
        }
        if (target.role === UserRole.ADMIN && target.is_active) {
          const admins = await selectRows('user_account', (q) =>
            q.eq('role', UserRole.ADMIN).eq('is_active', true)
          );
          if (admins.length <= 1) {
            return { ok: false, error: 'At least one active administrator account must remain.' };
          }
        }
        const updated = await updateOne('user_account', 'user_id', userId, {
          is_active: !target.is_active
        });
        return { ok: true, user: this._safeUser(updated) };
      } catch (error) {
        return databaseFailure(error);
      }
    }
  });

  Object.assign(CatalogService, {
    async getServices(activeOnly) {
      return await selectRows('service', (q) => {
        const selected = q.select(SERVICE_COLUMNS);
        const filtered = activeOnly ? selected.eq('is_active', true) : selected;
        return filtered.order('service_name');
      });
    },

    async getServiceById(serviceId) {
      return await selectOne('service', (q) => q.select(SERVICE_COLUMNS).eq('service_id', serviceId));
    },

    async addService(data, employeeIds) {
      try {
        const name = String(data.service_name || '').trim();
        const category = String(data.category || 'Nail Care').trim();
        const description = String(data.description || '').trim();
        const price = Number(data.price);
        const duration =
          data.duration_minutes === undefined || data.duration_minutes === null || data.duration_minutes === ''
            ? 60
            : Math.round(Number(data.duration_minutes));
        if (!name) return { ok: false, error: 'Service name is required.' };
        if (!SERVICE_CATEGORIES.includes(category)) return { ok: false, error: 'Select a valid service category.' };
        if (Number.isNaN(price) || price < 0) return { ok: false, error: 'Enter a valid non-negative price.' };
        if (Number.isNaN(duration) || duration < 15) {
          return { ok: false, error: 'Duration must be at least 15 minutes.' };
        }
        const service = await insertOne('service', {
          service_name: name.slice(0, 100),
          category,
          description,
          price: Number(price.toFixed(2)),
          duration_minutes: duration,
          is_active: true,
          created_at: nowISO()
        });
        if (Array.isArray(employeeIds) && employeeIds.length) {
          const employees = await selectRows('employee', (q) => q.in('employee_id', employeeIds.map(Number)));
          const assignments = employees.map((e) => ({
            employee_id: e.employee_id,
            service_id: service.service_id
          }));
          if ((assignments?.length ?? 0) > 0) {
            const { error } = await getSupabaseClient()
              .from('employee_service')
              .upsert(assignments, { onConflict: 'employee_id,service_id' });
            if (error) throw error;
          }
        }
        return { ok: true, service };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async updateService(serviceId, data, employeeIds) {
      try {
        const existing = await selectOne('service', (q) => q.eq('service_id', serviceId));
        if (!existing) return { ok: false, error: 'Service not found.' };
        const name = String(data.service_name || '').trim();
        const category = String(data.category || existing.category || 'Nail Care').trim();
        const description = String(data.description || '').trim();
        const price = Number(data.price);
        const duration =
          data.duration_minutes === undefined || data.duration_minutes === null || data.duration_minutes === ''
            ? Number(existing.duration_minutes || 60)
            : Math.round(Number(data.duration_minutes));
        if (!name) return { ok: false, error: 'Service name is required.' };
        if (!SERVICE_CATEGORIES.includes(category)) return { ok: false, error: 'Select a valid service category.' };
        if (Number.isNaN(price) || price < 0) return { ok: false, error: 'Enter a valid non-negative price.' };
        if (Number.isNaN(duration) || duration < 15) {
          return { ok: false, error: 'Duration must be at least 15 minutes.' };
        }
        const service = await updateOne('service', 'service_id', serviceId, {
          service_name: name.slice(0, 100),
          category,
          description,
          price: Number(price.toFixed(2)),
          duration_minutes: duration
        });
        if (Array.isArray(employeeIds)) {
          await deleteRows('employee_service', (q) => q.eq('service_id', serviceId));
          const unique = Array.from(new Set(employeeIds.map(Number)));
          if ((unique?.length ?? 0) > 0) {
            const employees = await selectRows('employee', (q) => q.in('employee_id', unique));
            const assignments = employees.map((e) => ({
              employee_id: e.employee_id,
              service_id: Number(serviceId)
            }));
            if ((assignments?.length ?? 0) > 0) {
              const { error } = await getSupabaseClient().from('employee_service').insert(assignments);
              if (error) throw error;
            }
          }
        }
        return { ok: true, service };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async toggleServiceActive(serviceId) {
      try {
        const service = await selectOne('service', (q) => q.eq('service_id', serviceId));
        if (!service) return { ok: false, error: 'Service not found.' };
        const updated = await updateOne('service', 'service_id', serviceId, {
          is_active: !service.is_active
        });
        return { ok: true, service: updated };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async getEmployees(activeOnly) {
      return await selectRows('employee', (q) => {
        const filtered = activeOnly ? q.eq('is_active', true) : q;
        return filtered.order('full_name');
      });
    },

    async getEmployeeById(employeeId) {
      return await selectOne('employee', (q) => q.eq('employee_id', employeeId));
    },

    async getEmployeeServiceIds(employeeId) {
      const rows = asArray(await selectRows('employee_service', (q) => q.eq('employee_id', employeeId)));
      return rows.map((row) => Number(row.service_id));
    },

    async getServiceEmployeeIds(serviceId) {
      const rows = asArray(await selectRows('employee_service', (q) => q.eq('service_id', serviceId)));
      return rows.map((row) => Number(row.employee_id));
    },

    async getEmployeesForService(serviceId, activeOnly) {
      const rows = asArray(await selectRows('employee_service', (q) => q.eq('service_id', serviceId)));
      if (!rows.length) return [];
      return await selectRows('employee', (q) => {
        let filtered = q.in('employee_id', rows.map((row) => row.employee_id));
        if (activeOnly) filtered = filtered.eq('is_active', true);
        return filtered.order('full_name');
      });
    },

    async addEmployee(data, serviceIds) {
      let createdEmployee = null;
      try {
        const fullName = String(data.full_name || '').trim();
        const phone = normalizePhone(data.phone || '');
        if (!fullName) return { ok: false, error: 'Employee full name is required.' };
        if (phone && !isValidPHPhone(phone)) {
          return { ok: false, error: 'Enter a valid 11-digit Philippine mobile number (or leave blank).' };
        }
        const employee = await insertOne('employee', {
          full_name: fullName.slice(0, 100),
          phone: phone.slice(0, 20),
          is_active: true,
          created_at: nowISO()
        });
        createdEmployee = employee;
        if (Array.isArray(serviceIds) && serviceIds.length) {
          const unique = Array.from(new Set(serviceIds.map(Number)));
          const services = await selectRows('service', (q) => q.in('service_id', unique));
          const assignments = services.map((s) => ({
            employee_id: employee.employee_id,
            service_id: s.service_id
          }));
          if ((assignments?.length ?? 0) > 0) {
            const { error } = await getSupabaseClient().from('employee_service').insert(assignments);
            if (error) throw error;
          }
        }
        const defaultSchedule = DAY_NAMES.map((_, dayOfWeek) => ({
          day_of_week: dayOfWeek,
          start_time: '09:00',
          end_time: '18:00'
        }));
        const scheduleResult = await this.setEmployeeSchedule(employee.employee_id, defaultSchedule);
        if (!scheduleResult.ok) throw new Error(scheduleResult.error);
        return { ok: true, employee };
      } catch (error) {
        if (createdEmployee) {
          try {
            await deleteRows('employee', (q) => q.eq('employee_id', createdEmployee.employee_id));
          } catch (cleanupError) {
            return {
              ok: false,
              error: queryError(error) + ' Newly created employee cleanup also failed: ' + queryError(cleanupError)
            };
          }
        }
        return databaseFailure(error);
      }
    },

    async updateEmployee(employeeId, data, serviceIds) {
      try {
        const employee = await selectOne('employee', (q) => q.eq('employee_id', employeeId));
        if (!employee) return { ok: false, error: 'Employee not found.' };
        const fullName = String(data.full_name || '').trim();
        const phone = normalizePhone(data.phone || '');
        if (!fullName) return { ok: false, error: 'Employee full name is required.' };
        if (phone && !isValidPHPhone(phone)) {
          return { ok: false, error: 'Enter a valid 11-digit Philippine mobile number (or leave blank).' };
        }
        const updated = await updateOne('employee', 'employee_id', employeeId, {
          full_name: fullName.slice(0, 100),
          phone: phone.slice(0, 20)
        });
        if (Array.isArray(serviceIds)) {
          await deleteRows('employee_service', (q) => q.eq('employee_id', employeeId));
          const unique = Array.from(new Set(serviceIds.map(Number)));
          if ((unique?.length ?? 0) > 0) {
            const services = await selectRows('service', (q) => q.in('service_id', unique));
            const assignments = services.map((s) => ({
              employee_id: Number(employeeId),
              service_id: s.service_id
            }));
            if ((assignments?.length ?? 0) > 0) {
              const { error } = await getSupabaseClient().from('employee_service').insert(assignments);
              if (error) throw error;
            }
          }
        }
        return { ok: true, employee: updated };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async toggleEmployeeActive(employeeId) {
      try {
        const employee = await selectOne('employee', (q) => q.eq('employee_id', employeeId));
        if (!employee) return { ok: false, error: 'Employee not found.' };
        const updated = await updateOne('employee', 'employee_id', employeeId, {
          is_active: !employee.is_active
        });
        return { ok: true, employee: updated };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async deleteEmployee(employeeId) {
      try {
        const employee = await selectOne('employee', (q) => q.eq('employee_id', employeeId));
        if (!employee) return { ok: false, error: 'Employee not found.' };
        const appointments = asArray(await selectRows('appointment', (q) =>
          q.eq('employee_id', employeeId).limit(1)
        ));
        if (appointments.length) {
          return {
            ok: false,
            error: 'This employee has appointment records and cannot be permanently removed. Deactivate the employee to preserve booking history.'
          };
        }
        await deleteRows('employee_service', (q) => q.eq('employee_id', employeeId));
        await deleteRows('employee_schedule', (q) => q.eq('employee_id', employeeId));
        await deleteRows('employee_unavailability', (q) => q.eq('employee_id', employeeId));
        await deleteRows('employee', (q) => q.eq('employee_id', employeeId));
        return { ok: true };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async getEmployeeSchedule(employeeId) {
      return await selectRows('employee_schedule', (q) =>
        q.eq('employee_id', employeeId).order('day_of_week')
      );
    },

    async setEmployeeSchedule(employeeId, rows) {
      try {
        const employee = await selectOne('employee', (q) => q.eq('employee_id', employeeId));
        if (!employee) return { ok: false, error: 'Employee not found.' };
        const validated = [];
        const scheduleRows = asArray(rows);
        for (let i = 0; i < scheduleRows.length; i++) {
          const row = scheduleRows[i];
          const dow = Number(row.day_of_week);
          const start = String(row.start_time || '').slice(0, 5);
          const end = String(row.end_time || '').slice(0, 5);
          if (dow < 0 || dow > 6 || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
            return { ok: false, error: 'Invalid schedule day or time format.' };
          }
          if (timeToMinutes(start) >= timeToMinutes(end)) {
            return { ok: false, error: DAY_NAMES[dow] + ': start time must be earlier than end time.' };
          }
          validated.push({
            employee_id: Number(employeeId),
            day_of_week: dow,
            start_time: start,
            end_time: end
          });
        }
        await deleteRows('employee_schedule', (q) => q.eq('employee_id', employeeId));
        if ((validated?.length ?? 0) > 0) {
          const { error } = await getSupabaseClient().from('employee_schedule').insert(validated);
          if (error) throw error;
        }
        return { ok: true };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async getEmployeeUnavailabilities(employeeId) {
      return await selectRows('employee_unavailability', (q) => {
        const filtered = employeeId == null ? q : q.eq('employee_id', employeeId);
        return filtered.order('start_at');
      });
    },

    async addUnavailability(employeeId, range) {
      try {
        const employee = await selectOne('employee', (q) => q.eq('employee_id', employeeId));
        if (!employee) return { ok: false, error: 'Employee not found.' };
        const startAt = String(range.start_at || '');
        const endAt = String(range.end_at || '');
        const reason = String(range.reason || '').trim().slice(0, 255);
        const startDate = parseLocalDateTime(startAt);
        const endDate = parseLocalDateTime(endAt);
        if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
          return { ok: false, error: 'Provide valid start and end date/time.' };
        }
        if (startDate.getTime() >= endDate.getTime()) {
          return { ok: false, error: 'End date/time must be later than start date/time.' };
        }
        const unavailability = await insertOne('employee_unavailability', {
          employee_id: Number(employeeId),
          start_at: formatLocalISO(startDate),
          end_at: formatLocalISO(endDate),
          reason: reason || 'Unavailable'
        });
        return { ok: true, unavailability };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async removeUnavailability(unavailabilityId) {
      try {
        const record = await selectOne('employee_unavailability', (q) =>
          q.eq('unavailability_id', unavailabilityId)
        );
        if (!record) return { ok: false, error: 'Unavailability record not found.' };
        await deleteRows('employee_unavailability', (q) => q.eq('unavailability_id', unavailabilityId));
        return { ok: true };
      } catch (error) {
        return databaseFailure(error);
      }
    }
  });

  Object.assign(AvailabilityService, {
    async isSlotAvailable(employeeId, startAt, endAt, excludeAppointmentId, options) {
      const opts = options || {};
      const employee = await selectOne('employee', (q) => q.eq('employee_id', employeeId));
      if (!employee || !employee.is_active) return false;
      const [assignments, schedules, unavailabilities] = await Promise.all([
        selectRows('employee_service', (q) => q.eq('employee_id', employeeId)),
        selectRows('employee_schedule', (q) => q.eq('employee_id', employeeId)),
        selectRows('employee_unavailability', (q) => q.eq('employee_id', employeeId))
      ]);
      if (
        opts.serviceId != null &&
        !assignments.some((row) => Number(row.service_id) === Number(opts.serviceId))
      ) {
        return false;
      }
      const db = {
        employee_schedule: schedules,
        employee_unavailability: unavailabilities
      };
      if (!Entities.Employee.worksAt(db, employeeId, startAt, endAt)) return false;
      const blockingStatuses = opts.confirmedOnly
        ? [AppointmentStatus.CONFIRMED]
        : [AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED];
      const appointments = await selectRows('appointment', (q) =>
        q.eq('employee_id', employeeId).in('status', blockingStatuses)
      );
      return !appointments.some((appointment) => {
        if (
          excludeAppointmentId != null &&
          Number(appointment.appointment_id) === Number(excludeAppointmentId)
        ) {
          return false;
        }
        return rangesOverlap(startAt, endAt, appointment.start_at, appointment.end_at);
      });
    },

    async getAvailableEmployees(serviceId, startAt, endAt, preferredEmployeeId, excludeAppointmentId) {
      const assignments = await selectRows('employee_service', (q) => q.eq('service_id', serviceId));
      if (!assignments.length) return [];
      const ids = assignments.map((row) => row.employee_id);
      let candidates = await selectRows('employee', (q) =>
        q.in('employee_id', ids).eq('is_active', true)
      );
      if (preferredEmployeeId && preferredEmployeeId !== 'any') {
        candidates = candidates.filter(
          (employee) => Number(employee.employee_id) === Number(preferredEmployeeId)
        );
      }
      const availability = await Promise.all(
        candidates.map((employee) =>
          this.isSlotAvailable(employee.employee_id, startAt, endAt, excludeAppointmentId, {
            confirmedOnly: false,
            serviceId
          })
        )
      );
      return candidates.filter((employee, index) => availability[index]);
    },

    async getAvailableSlots(serviceId, dateStr, preferredEmployeeId, excludeAppointmentId, options) {
      const opts = options || {};
      const service = await selectOne('service', (q) => q.eq('service_id', serviceId));
      if (!service) return { slots: [], reason: 'Please select a valid service.' };
      if (!dateStr) return { slots: [], reason: 'Please choose a date.' };
      if (dateStr < todayISO()) return { slots: [], reason: 'Please choose today or a future date.' };

      const assignments = await selectRows('employee_service', (q) => q.eq('service_id', serviceId));
      if (!assignments.length) {
        return { slots: [], reason: 'No active employee is currently assigned to this service.' };
      }
      const employeeIds = assignments.map((row) => row.employee_id);
      let eligibleEmployees = await selectRows('employee', (q) =>
        q.in('employee_id', employeeIds).eq('is_active', true)
      );
      if (preferredEmployeeId && preferredEmployeeId !== 'any') {
        eligibleEmployees = eligibleEmployees.filter(
          (employee) => Number(employee.employee_id) === Number(preferredEmployeeId)
        );
      }
      if (!eligibleEmployees.length) {
        return { slots: [], reason: 'No active employee is currently assigned to this service.' };
      }

      const dow = getDayOfWeek(dateStr);
      const eligibleIds = eligibleEmployees.map((employee) => employee.employee_id);
      const schedules = await selectRows('employee_schedule', (q) =>
        q.in('employee_id', eligibleIds).eq('day_of_week', dow)
      );
      if (!schedules.length) {
        return {
          slots: [],
          reason: 'No working hours scheduled for ' + DAY_NAMES[dow] + '. Try another date or employee.'
        };
      }

      let minStart = 24 * 60;
      let maxEnd = 0;
      schedules.forEach((schedule) => {
        minStart = Math.min(minStart, timeToMinutes(schedule.start_time));
        maxEnd = Math.max(maxEnd, timeToMinutes(schedule.end_time));
      });

      const slots = [];
      const nowTime = Date.now();
      const checks = [];
      for (let minutes = minStart; minutes + service.duration_minutes <= maxEnd; minutes += 30) {
        const time = minutesToTime(minutes);
        const startAt = toLocalDateTimeISO(dateStr, time);
        const endAt = Entities.Service.computeEnd(service, startAt);
        const isPast = !opts.allowPastToday && parseLocalDateTime(startAt).getTime() <= nowTime;
        const availableEmployees = isPast
          ? []
          : eligibleEmployees.filter((employee) =>
              schedules.some(
                (row) =>
                  Number(row.employee_id) === Number(employee.employee_id) &&
                  Entities.EmployeeSchedule.covers(row, startAt, endAt)
              )
            );
        const slot = {
          time,
          start_at: startAt,
          end_at: endAt,
          available: false,
          employeeIds: []
        };
        slots.push(slot);
        if (!isPast) {
          checks.push(
            Promise.all(
              availableEmployees.map((employee) =>
                this.isSlotAvailable(employee.employee_id, startAt, endAt, excludeAppointmentId, {
                  confirmedOnly: false,
                  serviceId
                })
              )
            ).then((available) => {
              slot.employeeIds = availableEmployees
                .filter((employee, index) => available[index])
                .map((employee) => employee.employee_id);
              slot.available = slot.employeeIds.length > 0;
            })
          );
        }
      }
      await Promise.all(checks);
      const availableCount = slots.filter((slot) => slot.available).length;
      return {
        slots,
        reason: availableCount
          ? availableCount + ' time slot' + (availableCount === 1 ? '' : 's') + ' available.'
          : 'No available time slots for this date and selection. Try another date or employee.'
      };
    }
  });

  Object.assign(BookingService, {
    validate(form, isStaff) {
      const errors = [];
      if (!form.service_id) errors.push('Select a service.');
      if (!form.date) errors.push('Select a date.');
      if (!form.time) errors.push('Select a time slot.');
      if (!String(form.full_name || '').trim()) errors.push('Enter customer full name.');
      if (!isValidPHPhone(form.phone)) {
        errors.push('Enter a valid 11-digit Philippine mobile number (09XXXXXXXXX).');
      }
      if (!isValidEmail(form.email)) errors.push('Enter a valid email address or leave it blank.');
      if (form.date && form.date < todayISO()) errors.push('Appointment date cannot be in the past.');
      if (isStaff && !form.employee_id) errors.push('Select an employee.');
      return errors;
    },

    async _findOrCreateCustomer(db, info) {
      const phone = normalizePhone(info.phone);
      const fullName = String(info.full_name || '').trim().slice(0, 100);
      const email = String(info.email || '').trim().slice(0, 150);
      const facebookName = String(info.facebook_name || '').trim().slice(0, 100);
      const existing = await selectOne('customer', (q) => q.eq('phone', phone));
      if (existing) {
        const changes = {};
        if (fullName) changes.full_name = fullName;
        if (email) changes.email = email;
        if (facebookName) changes.facebook_name = facebookName;
        if (Object.keys(changes).length) {
          return await updateOne('customer', 'customer_id', existing.customer_id, changes);
        }
        return existing;
      }
      return await insertOne('customer', {
        full_name: fullName,
        phone,
        email,
        facebook_name: facebookName,
        created_at: nowISO()
      });
    },

    async _appendHistory(db, appointmentId, oldStatus, newStatus, changedBy, remark) {
      return await insertOne('appointment_status_history', {
        appointment_id: Number(appointmentId),
        old_status: oldStatus,
        new_status: newStatus,
        changed_by: changedBy != null ? Number(changedBy) : null,
        remark: String(remark || '').slice(0, 255),
        changed_at: nowISO()
      });
    },

    async submitRequest(form) {
      const errors = this.validate(form, false);
      if (errors.length) return { ok: false, errors, error: errors[0] };
      try {
        const service = await selectOne('service', (q) =>
          q.eq('service_id', form.service_id).eq('is_active', true)
        );
        if (!service) return { ok: false, error: 'Selected service is no longer active.' };
        const { addons, error: addOnError } = await getBookingAddOns(form, service);
        if (addOnError) return { ok: false, error: addOnError };
        const startAt = toLocalDateTimeISO(form.date, form.time);
        const endAt = Entities.Service.computeEnd(service, startAt);
        if (parseLocalDateTime(startAt).getTime() <= Date.now()) {
          return { ok: false, error: 'Selected time slot is already in the past.' };
        }
        const preferred = form.employee_id && form.employee_id !== 'any' ? Number(form.employee_id) : 'any';
        const freeEmployees = await AvailabilityService.getAvailableEmployees(
          service.service_id,
          startAt,
          endAt,
          preferred,
          null
        );
        const employee = asArray(freeEmployees).find((candidate) => candidate && candidate.employee_id != null);
        if (!employee) {
          return { ok: false, error: 'That time slot is no longer available. Please choose another slot.' };
        }
        const customer = await this._findOrCreateCustomer(null, form);
        if (!customer || customer.customer_id == null || !customer.full_name) {
          return { ok: false, error: 'Customer details could not be loaded. Please try again.' };
        }
        const now = nowISO();
        const appointment = await insertOne('appointment', {
          customer_id: customer.customer_id,
          service_id: service.service_id,
          employee_id: employee.employee_id,
          start_at: startAt,
          end_at: endAt,
          status: AppointmentStatus.PENDING,
          source: BookingSource.ONLINE,
          notes: bookingNotes(form.notes, addons),
          rejection_reason: null,
          cancel_reason: null,
          created_by: null,
          reviewed_by: null,
          reviewed_at: null,
          created_at: now,
          updated_at: now
        });
        await this._appendHistory(
          null,
          appointment.appointment_id,
          null,
          AppointmentStatus.PENDING,
          null,
          'Online booking request submitted by customer.'
        );
        await NotificationService._push(
          null,
          appointment.appointment_id,
          RecipientType.STAFF,
          'New online booking request ' +
            formatAppointmentRef(appointment.appointment_id) +
            ' from ' +
            customer.full_name +
            ' for ' +
            service.service_name +
            ' (' +
            formatDateTime(startAt) +
            ').'
        );
        return {
          ok: true,
          appointment,
          employee,
          service,
          customer
        };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async createStaffBooking(form, staffUser) {
      if (!staffUser || staffUser.user_id == null) return { ok: false, error: 'Staff authentication required.' };
      const errors = this.validate(form, true);
      if (errors.length) return { ok: false, errors, error: errors[0] };
      try {
        const service = await selectOne('service', (q) =>
          q.eq('service_id', form.service_id).eq('is_active', true)
        );
        if (!service) return { ok: false, error: 'Selected service is not active.' };
        const { addons, error: addOnError } = await getBookingAddOns(form, service);
        if (addOnError) return { ok: false, error: addOnError };
        const employee = await selectOne('employee', (q) =>
          q.eq('employee_id', form.employee_id).eq('is_active', true)
        );
        if (!employee) return { ok: false, error: 'Selected employee is not active.' };
        const startAt = toLocalDateTimeISO(form.date, form.time);
        const endAt = Entities.Service.computeEnd(service, startAt);
        const available = await AvailabilityService.isSlotAvailable(
          employee.employee_id,
          startAt,
          endAt,
          null,
          { confirmedOnly: false, serviceId: service.service_id }
        );
        if (!available) {
          return {
            ok: false,
            unavailable: true,
            error: 'Selected employee is unavailable at that schedule. Please choose another available slot.'
          };
        }
        const validSources = [BookingSource.WALK_IN, BookingSource.CALL, BookingSource.FACEBOOK];
        const source = validSources.includes(form.source) ? form.source : BookingSource.WALK_IN;
        const status =
          form.status === AppointmentStatus.PENDING ? AppointmentStatus.PENDING : AppointmentStatus.CONFIRMED;
        const customer = await this._findOrCreateCustomer(null, form);
        if (!customer || customer.customer_id == null) {
          return { ok: false, error: 'Customer details could not be loaded. Please try again.' };
        }
        const now = nowISO();
        const appointment = await insertOne('appointment', {
          customer_id: customer.customer_id,
          service_id: service.service_id,
          employee_id: employee.employee_id,
          start_at: startAt,
          end_at: endAt,
          status,
          source,
          notes: bookingNotes(form.notes, addons),
          rejection_reason: null,
          cancel_reason: null,
          created_by: staffUser.user_id,
          reviewed_by: status === AppointmentStatus.CONFIRMED ? staffUser.user_id : null,
          reviewed_at: status === AppointmentStatus.CONFIRMED ? now : null,
          created_at: now,
          updated_at: now
        });
        await this._appendHistory(
          null,
          appointment.appointment_id,
          null,
          status,
          staffUser.user_id,
          'Recorded via ' + formatSourceLabel(source) + ' by ' + staffUser.full_name + '.'
        );
        await NotificationService._push(
          null,
          appointment.appointment_id,
          RecipientType.CUSTOMER,
          'Your ' +
            formatSourceLabel(source) +
            ' appointment ' +
            formatAppointmentRef(appointment.appointment_id) +
            ' for ' +
            service.service_name +
            ' (' +
            formatDateTime(startAt) +
            ') has been recorded as ' +
            status +
            '.'
        );
        return { ok: true, appointment };
      } catch (error) {
        return databaseFailure(error);
      }
    }
  });

  Object.assign(AppointmentService, {
    async _hydrate(db, appointment) {
      if (!appointment) return null;
      const [customer, service, employee, pendingReschedule] = await Promise.all([
        selectOne('customer', (q) => q.eq('customer_id', appointment.customer_id)),
        selectOne('service', (q) => q.eq('service_id', appointment.service_id)),
        selectOne('employee', (q) => q.eq('employee_id', appointment.employee_id)),
        selectOne('reschedule_request', (q) =>
          q.eq('appointment_id', appointment.appointment_id).eq('status', RequestStatus.PENDING)
        )
      ]);
      return Object.assign({}, appointment, {
        customer,
        service,
        employee,
        pending_reschedule: pendingReschedule
      });
    },

    async listAppointments(filters) {
      const f = filters || {};
      let appointments = await selectRows('appointment', (q) => q.order('created_at', { ascending: false }));
      if (f.status && f.status !== 'ALL') appointments = appointments.filter((a) => a.status === f.status);
      if (f.source && f.source !== 'ALL') appointments = appointments.filter((a) => a.source === f.source);
      const hydrated = await Promise.all(appointments.map((appointment) => this._hydrate(null, appointment)));
      const search = String(f.search || '').trim().toLowerCase();
      return hydrated.filter((appointment) => {
        if (!search) return true;
        const searchable = [
          formatAppointmentRef(appointment.appointment_id),
          appointment.customer ? appointment.customer.full_name : '',
          appointment.customer ? appointment.customer.phone : '',
          appointment.service ? appointment.service.service_name : '',
          appointment.employee ? appointment.employee.full_name : ''
        ].join(' ').toLowerCase();
        return searchable.includes(search);
      });
    },

    async getAppointmentById(appointmentId) {
      const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
      return await this._hydrate(null, appointment);
    },

    async getStatusHistory(appointmentId) {
      const history = await selectRows('appointment_status_history', (q) =>
        q.eq('appointment_id', appointmentId).order('changed_at')
      );
      return await Promise.all(history.map(async (row) => {
        const user = row.changed_by == null
          ? null
          : await selectOne('user_account', (q) => q.eq('user_id', row.changed_by));
        return Object.assign({}, row, { changed_by_name: user ? user.full_name : 'Customer' });
      }));
    },

    async _closeOpenReschedules(db, appointmentId, staffId) {
      const { error } = await getSupabaseClient()
        .from('reschedule_request')
        .update({
          status: RequestStatus.REJECTED,
          decided_by: staffId != null ? Number(staffId) : null,
          decided_at: nowISO()
        })
        .eq('appointment_id', appointmentId)
        .eq('status', RequestStatus.PENDING);
      if (error) throw error;
    },

    async review(appointmentId, decision, staffUser, rejectionReason) {
      if (!staffUser) return { ok: false, error: 'Staff authentication required.' };
      if (decision !== AppointmentStatus.CONFIRMED && decision !== AppointmentStatus.REJECTED) {
        return { ok: false, error: 'Invalid review decision.' };
      }
      try {
        const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
        if (!appointment) return { ok: false, error: 'Appointment not found.' };
        if (!Entities.Appointment.canTransitionTo(appointment.status, decision)) {
          return {
            ok: false,
            error: 'Cannot change status from ' + appointment.status + ' to ' + decision + '.'
          };
        }
        const oldStatus = appointment.status;
        const service = await selectOne('service', (q) => q.eq('service_id', appointment.service_id));
        const now = nowISO();
        if (decision === AppointmentStatus.CONFIRMED) {
          const free = await AvailabilityService.isSlotAvailable(
            appointment.employee_id,
            appointment.start_at,
            appointment.end_at,
            appointment.appointment_id,
            { confirmedOnly: true, serviceId: appointment.service_id }
          );
          if (!free) {
            return {
              ok: false,
              busy: true,
              error:
                'Employee is unavailable or has a conflicting confirmed appointment for this slot. You may reject with a reason or edit the schedule.'
            };
          }
          Object.assign(appointment, {
            status: AppointmentStatus.CONFIRMED,
            rejection_reason: null,
            reviewed_by: staffUser.user_id,
            reviewed_at: now,
            updated_at: now
          });
          await updateOne('appointment', 'appointment_id', appointmentId, {
            status: appointment.status,
            rejection_reason: appointment.rejection_reason,
            reviewed_by: appointment.reviewed_by,
            reviewed_at: appointment.reviewed_at,
            updated_at: appointment.updated_at
          });
          await BookingService._appendHistory(
            null,
            appointment.appointment_id,
            oldStatus,
            AppointmentStatus.CONFIRMED,
            staffUser.user_id,
            'Appointment confirmed by ' + staffUser.full_name + '.'
          );
          await NotificationService._push(
            null,
            appointment.appointment_id,
            RecipientType.CUSTOMER,
            'Appointment ' +
              formatAppointmentRef(appointment.appointment_id) +
              ' (' +
              (service ? service.service_name : 'Service') +
              ' on ' +
              formatDateTime(appointment.start_at) +
              ') has been CONFIRMED.'
          );
        } else {
          const reason = String(rejectionReason || '').trim().slice(0, 255);
          if (!reason) return { ok: false, error: 'Please provide a rejection reason.' };
          Object.assign(appointment, {
            status: AppointmentStatus.REJECTED,
            rejection_reason: reason,
            reviewed_by: staffUser.user_id,
            reviewed_at: now,
            updated_at: now
          });
          await updateOne('appointment', 'appointment_id', appointmentId, {
            status: appointment.status,
            rejection_reason: appointment.rejection_reason,
            reviewed_by: appointment.reviewed_by,
            reviewed_at: appointment.reviewed_at,
            updated_at: appointment.updated_at
          });
          await this._closeOpenReschedules(null, appointment.appointment_id, staffUser.user_id);
          await BookingService._appendHistory(
            null,
            appointment.appointment_id,
            oldStatus,
            AppointmentStatus.REJECTED,
            staffUser.user_id,
            'Rejected: ' + reason
          );
          await NotificationService._push(
            null,
            appointment.appointment_id,
            RecipientType.CUSTOMER,
            'Appointment ' + formatAppointmentRef(appointment.appointment_id) + ' was REJECTED. Reason: ' + reason
          );
        }
        return { ok: true, appointment: await this._hydrate(null, appointment) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async cancel(appointmentId, reason, changedByUser) {
      try {
        const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
        if (!appointment) return { ok: false, error: 'Appointment not found.' };
        if (!Entities.Appointment.canTransitionTo(appointment.status, AppointmentStatus.CANCELLED)) {
          return {
            ok: false,
            error: 'Appointment cannot be cancelled from status ' + appointment.status + '.'
          };
        }
        const oldStatus = appointment.status;
        const cleanReason = String(reason || '').trim().slice(0, 255);
        const customer = await selectOne('customer', (q) => q.eq('customer_id', appointment.customer_id));
        const service = await selectOne('service', (q) => q.eq('service_id', appointment.service_id));
        appointment.status = AppointmentStatus.CANCELLED;
        appointment.cancel_reason =
          cleanReason || (changedByUser ? 'Cancelled by salon staff' : 'Cancelled by customer');
        appointment.updated_at = nowISO();
        const updated = await updateOne('appointment', 'appointment_id', appointmentId, {
          status: appointment.status,
          cancel_reason: appointment.cancel_reason,
          updated_at: appointment.updated_at
        });
        await this._closeOpenReschedules(
          null,
          appointment.appointment_id,
          changedByUser ? changedByUser.user_id : null
        );
        await BookingService._appendHistory(
          null,
          appointment.appointment_id,
          oldStatus,
          AppointmentStatus.CANCELLED,
          changedByUser ? changedByUser.user_id : null,
          appointment.cancel_reason
        );
        if (!changedByUser) {
          await NotificationService._push(
            null,
            appointment.appointment_id,
            RecipientType.STAFF,
            'Customer ' +
              (customer ? customer.full_name : '') +
              ' cancelled appointment ' +
              formatAppointmentRef(appointment.appointment_id) +
              ' (' +
              formatDateTime(appointment.start_at) +
              '). Reason: ' +
              appointment.cancel_reason
          );
        }
        await NotificationService._push(
          null,
          appointment.appointment_id,
          RecipientType.CUSTOMER,
          'Cancellation confirmed for ' +
            formatAppointmentRef(appointment.appointment_id) +
            ' (' +
            (service ? service.service_name : 'Service') +
            ' on ' +
            formatDateTime(appointment.start_at) +
            ').'
        );
        return { ok: true, appointment: await this._hydrate(null, updated) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async markCompleted(appointmentId, staffUser) {
      if (!staffUser) return { ok: false, error: 'Staff authentication required.' };
      try {
        const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
        if (!appointment) return { ok: false, error: 'Appointment not found.' };
        if (!Entities.Appointment.canTransitionTo(appointment.status, AppointmentStatus.COMPLETED)) {
          return { ok: false, error: 'Only CONFIRMED appointments can be marked as COMPLETED.' };
        }
        const oldStatus = appointment.status;
        const updated = await updateOne('appointment', 'appointment_id', appointmentId, {
          status: AppointmentStatus.COMPLETED,
          updated_at: nowISO()
        });
        await this._closeOpenReschedules(null, appointment.appointment_id, staffUser.user_id);
        await BookingService._appendHistory(
          null,
          appointment.appointment_id,
          oldStatus,
          AppointmentStatus.COMPLETED,
          staffUser.user_id,
          'Marked completed by ' + staffUser.full_name + '.'
        );
        await NotificationService._push(
          null,
          appointment.appointment_id,
          RecipientType.CUSTOMER,
          'Thank you for visiting Beautanica! Appointment ' +
            formatAppointmentRef(appointment.appointment_id) +
            ' is now marked COMPLETED.'
        );
        return { ok: true, appointment: await this._hydrate(null, updated) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async updateAppointment(appointmentId, updates, staffUser) {
      if (!staffUser) return { ok: false, error: 'Staff authentication required.' };
      try {
        const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
        if (!appointment) return { ok: false, error: 'Appointment not found.' };
        if (
          appointment.status !== AppointmentStatus.PENDING &&
          appointment.status !== AppointmentStatus.CONFIRMED
        ) {
          return { ok: false, error: 'Only PENDING or CONFIRMED appointments can be edited.' };
        }
        const newServiceId = updates.service_id ? Number(updates.service_id) : appointment.service_id;
        const service = await selectOne('service', (q) => q.eq('service_id', newServiceId));
        if (!service) return { ok: false, error: 'Selected service not found.' };
        const newEmployeeId = updates.employee_id ? Number(updates.employee_id) : appointment.employee_id;
        const newStartAt =
          updates.date && updates.time
            ? toLocalDateTimeISO(updates.date, updates.time)
            : appointment.start_at;
        const newEndAt = Entities.Service.computeEnd(service, newStartAt);
        const scheduleChanged =
          newServiceId !== appointment.service_id ||
          newEmployeeId !== appointment.employee_id ||
          newStartAt !== appointment.start_at;
        if (scheduleChanged) {
          const free = await AvailabilityService.isSlotAvailable(
            newEmployeeId,
            newStartAt,
            newEndAt,
            appointment.appointment_id,
            { confirmedOnly: appointment.status === AppointmentStatus.CONFIRMED, serviceId: newServiceId }
          );
          if (!free) {
            return { ok: false, error: 'Selected employee is not available for that service and time slot.' };
          }
        }
        const values = {
          service_id: newServiceId,
          employee_id: newEmployeeId,
          start_at: newStartAt,
          end_at: newEndAt,
          updated_at: nowISO()
        };
        if (updates.notes !== undefined) values.notes = String(updates.notes || '').trim();
        const updated = await updateOne('appointment', 'appointment_id', appointmentId, values);
        await BookingService._appendHistory(
          null,
          appointment.appointment_id,
          appointment.status,
          appointment.status,
          staffUser.user_id,
          scheduleChanged
            ? 'Schedule updated by ' +
              staffUser.full_name +
              ' to ' +
              formatDateTime(newStartAt) +
              '.'
            : 'Appointment notes updated by ' + staffUser.full_name + '.'
        );
        if (scheduleChanged) {
          await NotificationService._push(
            null,
            appointment.appointment_id,
            RecipientType.CUSTOMER,
            'Staff updated appointment ' +
              formatAppointmentRef(appointment.appointment_id) +
              ' schedule to ' +
              formatDateTime(newStartAt) +
              '.'
          );
        }
        return { ok: true, appointment: await this._hydrate(null, updated) };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async deleteAppointment(appointmentId, staffUser) {
      if (!staffUser) return { ok: false, error: 'Staff authentication required.' };
      try {
        const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
        if (!appointment) return { ok: false, error: 'Appointment not found.' };
        await deleteRows('appointment', (q) => q.eq('appointment_id', appointmentId));
        return { ok: true };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async getCustomerSchedule(phoneRaw) {
      const phone = normalizePhone(phoneRaw);
      const customer = await selectOne('customer', (q) => q.eq('phone', phone));
      if (!customer) {
        return { found: false, customer: null, upcoming: [], history: [], notifications: [] };
      }
      const appointments = await selectRows('appointment', (q) => q.eq('customer_id', customer.customer_id));
      const db = { appointment: appointments };
      const upcomingRows = Entities.Customer.getUpcoming(db, customer.customer_id);
      const historyRows = Entities.Customer.getHistory(db, customer.customer_id);
      const [upcoming, history, notifications] = await Promise.all([
        Promise.all(upcomingRows.map((a) => this._hydrate(null, a))),
        Promise.all(historyRows.map((a) => this._hydrate(null, a))),
        NotificationService.getCustomerNotifications(customer.customer_id)
      ]);
      return { found: true, customer, upcoming, history, notifications };
    },

    async listCustomersWithSummary() {
      const [customers, appointments] = await Promise.all([
        selectRows('customer', (q) => q.order('created_at', { ascending: false })),
        selectRows('appointment')
      ]);
      return customers.map((customer) => {
        const customerAppointments = appointments.filter(
          (appointment) => Number(appointment.customer_id) === Number(customer.customer_id)
        );
        const upcoming = Entities.Customer.getUpcoming(
          { appointment: customerAppointments },
          customer.customer_id
        ).length;
        return Object.assign({}, customer, {
          total_appointments: customerAppointments.length,
          upcoming_count: upcoming
        });
      });
    },

    async getCustomerByIdWithAppointments(customerId) {
      const customer = await selectOne('customer', (q) => q.eq('customer_id', customerId));
      if (!customer) return null;
      const appointments = await selectRows('appointment', (q) => q.eq('customer_id', customerId));
      const db = { appointment: appointments };
      const upcomingRows = Entities.Customer.getUpcoming(db, customer.customer_id);
      const historyRows = Entities.Customer.getHistory(db, customer.customer_id);
      const [upcoming, history] = await Promise.all([
        Promise.all(upcomingRows.map((a) => this._hydrate(null, a))),
        Promise.all(historyRows.map((a) => this._hydrate(null, a)))
      ]);
      return { customer, upcoming, history };
    }
  });

  Object.assign(RescheduleService, {
    async requestReschedule(appointmentId, newDate, newTime) {
      if (!newDate || !newTime) return { ok: false, error: 'Please select a new date and time slot.' };
      try {
        const appointment = await selectOne('appointment', (q) => q.eq('appointment_id', appointmentId));
        if (!appointment) return { ok: false, error: 'Appointment not found.' };
        if (
          appointment.status !== AppointmentStatus.PENDING &&
          appointment.status !== AppointmentStatus.CONFIRMED
        ) {
          return { ok: false, error: 'Only PENDING or CONFIRMED appointments can be rescheduled.' };
        }
        const existing = await selectOne('reschedule_request', (q) =>
          q.eq('appointment_id', appointmentId).eq('status', RequestStatus.PENDING)
        );
        if (existing) {
          return {
            ok: false,
            error: 'A reschedule request for this appointment is already awaiting staff review.'
          };
        }
        const service = await selectOne('service', (q) => q.eq('service_id', appointment.service_id));
        if (!service) return { ok: false, error: 'Associated service record not found.' };
        const newStartAt = toLocalDateTimeISO(newDate, newTime);
        const newEndAt = Entities.Service.computeEnd(service, newStartAt);
        if (parseLocalDateTime(newStartAt).getTime() <= Date.now()) {
          return { ok: false, error: 'Requested schedule must be in the future.' };
        }
        if (newStartAt === appointment.start_at) {
          return {
            ok: false,
            error: 'Please choose a different date or time from your current schedule.'
          };
        }
        const available = await AvailabilityService.isSlotAvailable(
          appointment.employee_id,
          newStartAt,
          newEndAt,
          appointment.appointment_id,
          { confirmedOnly: false, serviceId: appointment.service_id }
        );
        if (!available) {
          return { ok: false, error: 'That time slot is not available. Please choose another slot.' };
        }
        const request = await insertOne('reschedule_request', {
          appointment_id: appointment.appointment_id,
          new_start_at: newStartAt,
          new_end_at: newEndAt,
          status: RequestStatus.PENDING,
          decided_by: null,
          decided_at: null,
          created_at: nowISO()
        });
        const customer = await selectOne('customer', (q) => q.eq('customer_id', appointment.customer_id));
        await NotificationService._push(
          null,
          appointment.appointment_id,
          RecipientType.STAFF,
          'Reschedule request for ' +
            formatAppointmentRef(appointment.appointment_id) +
            ' (' +
            (customer ? customer.full_name : 'Customer') +
            ') to ' +
            formatDateTime(newStartAt) +
            '.'
        );
        return { ok: true, request };
      } catch (error) {
        return databaseFailure(error);
      }
    },

    async listRequests(statusFilter) {
      const requests = await selectRows('reschedule_request', (q) => {
        const filtered =
          !statusFilter || statusFilter === 'ALL' ? q : q.eq('status', statusFilter);
        return filtered.order('created_at', { ascending: false });
      });
      return await Promise.all(requests.map(async (request) => {
        const [appointment, decider] = await Promise.all([
          selectOne('appointment', (q) => q.eq('appointment_id', request.appointment_id)),
          request.decided_by == null
            ? Promise.resolve(null)
            : selectOne('user_account', (q) => q.eq('user_id', request.decided_by))
        ]);
        const hydratedAppointment = appointment
          ? await AppointmentService._hydrate(null, appointment)
          : null;
        const available =
          request.status === RequestStatus.PENDING && appointment
            ? await AvailabilityService.isSlotAvailable(
                appointment.employee_id,
                request.new_start_at,
                request.new_end_at,
                appointment.appointment_id,
                { confirmedOnly: true, serviceId: appointment.service_id }
              )
            : null;
        return Object.assign({}, request, {
          appointment: hydratedAppointment,
          decided_by_name: decider ? decider.full_name : null,
          slot_available: available
        });
      }));
    },

    async decide(requestId, approve, staffUser) {
      if (!staffUser) return { ok: false, error: 'Staff authentication required.' };
      try {
        const request = await selectOne('reschedule_request', (q) => q.eq('request_id', requestId));
        if (!request) return { ok: false, error: 'Reschedule request not found.' };
        if (request.status !== RequestStatus.PENDING) {
          return { ok: false, error: 'This reschedule request has already been processed.' };
        }
        const appointment = await selectOne('appointment', (q) =>
          q.eq('appointment_id', request.appointment_id)
        );
        if (!appointment) return { ok: false, error: 'Associated appointment not found.' };
        if (
          appointment.status !== AppointmentStatus.PENDING &&
          appointment.status !== AppointmentStatus.CONFIRMED
        ) {
          return {
            ok: false,
            error: 'Associated appointment is no longer active (' + appointment.status + ').'
          };
        }
        const now = nowISO();
        if (approve) {
          const available = await AvailabilityService.isSlotAvailable(
            appointment.employee_id,
            request.new_start_at,
            request.new_end_at,
            appointment.appointment_id,
            { confirmedOnly: true, serviceId: appointment.service_id }
          );
          if (!available) {
            return {
              ok: false,
              unavailable: true,
              error:
                'New schedule is unavailable (employee off-schedule or conflicting confirmed booking). Reject the request to keep the original appointment.'
            };
          }
          const oldSlot = formatDateTime(appointment.start_at);
          await updateOne('appointment', 'appointment_id', appointment.appointment_id, {
            start_at: request.new_start_at,
            end_at: request.new_end_at,
            updated_at: now
          });
          request.status = RequestStatus.APPROVED;
          request.decided_by = staffUser.user_id;
          request.decided_at = now;
          await updateOne('reschedule_request', 'request_id', requestId, {
            status: request.status,
            decided_by: request.decided_by,
            decided_at: request.decided_at
          });
          await BookingService._appendHistory(
            null,
            appointment.appointment_id,
            appointment.status,
            appointment.status,
            staffUser.user_id,
            'Reschedule approved (' +
              oldSlot +
              ' → ' +
              formatDateTime(request.new_start_at) +
              ').'
          );
          await NotificationService._push(
            null,
            appointment.appointment_id,
            RecipientType.CUSTOMER,
            'Your reschedule request for ' +
              formatAppointmentRef(appointment.appointment_id) +
              ' was APPROVED. New schedule: ' +
              formatDateTime(request.new_start_at) +
              '.'
          );
        } else {
          request.status = RequestStatus.REJECTED;
          request.decided_by = staffUser.user_id;
          request.decided_at = now;
          await updateOne('reschedule_request', 'request_id', requestId, {
            status: request.status,
            decided_by: request.decided_by,
            decided_at: request.decided_at
          });
          await BookingService._appendHistory(
            null,
            appointment.appointment_id,
            appointment.status,
            appointment.status,
            staffUser.user_id,
            'Reschedule request to ' +
              formatDateTime(request.new_start_at) +
              ' rejected. Original schedule retained.'
          );
          await NotificationService._push(
            null,
            appointment.appointment_id,
            RecipientType.CUSTOMER,
            'Your reschedule request for ' +
              formatAppointmentRef(appointment.appointment_id) +
              ' was REJECTED. Original schedule remains ' +
              formatDateTime(appointment.start_at) +
              '.'
          );
        }
        return { ok: true, request };
      } catch (error) {
        return databaseFailure(error);
      }
    }
  });

  /* =========================================================================
   * Expose Public API on window.BeautanicaDB
   * ========================================================================= */
  global.BeautanicaDB = Object.freeze({
    Enums: Object.freeze({
      UserRole,
      AppointmentStatus,
      BookingSource,
      RequestStatus,
      RecipientType
    }),
    DAY_NAMES,
    Utils: Object.freeze({
      nowISO,
      todayISO,
      plusDaysISO,
      toLocalDateTimeISO,
      parseLocalDateTime,
      addMinutesToISO,
      getDatePart,
      getTimePart,
      getDayOfWeek,
      timeToMinutes,
      minutesToTime,
      rangesOverlap,
      formatDate,
      formatTime,
      formatDateTime,
      formatPrice,
      formatAppointmentRef,
      formatSourceLabel,
      normalizePhone,
      isValidPHPhone,
      isValidEmail,
      escapeHtml
    }),
    Entities,
    AuthService,
    CatalogService,
    AvailabilityService,
    BookingService,
    AppointmentService,
    RescheduleService,
    NotificationService
  });
})(window);
