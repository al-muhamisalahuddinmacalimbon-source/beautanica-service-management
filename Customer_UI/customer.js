/**
 * Beautanica Beauty Studio — Customer Portal Controller (CustomerPortal boundary)
 */
(function () {
  'use strict';

  const DB = window.BeautanicaDB;
  const { Utils, Enums, CatalogService, AvailabilityService, BookingService, AppointmentService, RescheduleService, NotificationService } = DB;

  const SERVICE_CATEGORY_ORDER = [
    'Nail Care',
    'Foot Care',
    'Enhancements',
    'Add-ons',
    'Package',
    'Wax Services',
    'Brows',
    'Hair & Make-Up',
    'Eyelashes'
  ];

  function asArray(value) {
    if (!Array.isArray(value)) return [];
    const items = value.filter((item) => item !== null && item !== undefined);
    if (items.length !== value.length) {
      console.error('Ignoring null or undefined entries in customer portal data.');
    }
    return items;
  }

  function displayName(person, fallback) {
    return person && typeof person.full_name === 'string' && person.full_name.trim()
      ? person.full_name
      : fallback;
  }

  function appointmentAddOns(notes) {
    const metadataLine = String(notes || '').split('\n').find((line) => line.startsWith('[Beautanica add-ons] '));
    return metadataLine ? metadataLine.slice('[Beautanica add-ons] Add-ons: '.length) : '';
  }

  function appointmentNotesText(notes) {
    return String(notes || '').replace(/^\[Beautanica add-ons\] [^\n]*(?:\n|$)/, '').trim();
  }

  function updateBookingSummary(service) {
    const addOnField = document.getElementById('bookAddOnsField');
    const addOnInputs = document.querySelectorAll('input[name="bookAddOn"]');
    const canChooseAddOns = service &&
      ['Nail Care', 'Enhancements'].includes(service.category) &&
      addOnInputs.length > 0;
    addOnField.style.display = canChooseAddOns ? '' : 'none';
    if (!canChooseAddOns) {
      addOnInputs.forEach((input) => { input.checked = false; });
    }

    const selectedAddOns = canChooseAddOns
      ? Array.from(document.querySelectorAll('input[name="bookAddOn"]:checked'))
      : [];
    const addOnPrice = selectedAddOns.reduce((total, input) => total + Number(input.dataset.price), 0);
    document.getElementById('sumService').textContent = service ? service.service_name : 'Not selected';
    document.getElementById('sumAddOns').textContent = selectedAddOns.length
      ? selectedAddOns.map((input) => input.dataset.name).join(', ')
      : 'None';
    document.getElementById('sumPrice').textContent = service
      ? Utils.formatPrice(Number(service.price) + addOnPrice)
      : '—';
  }

  const state = {
    currentPage: 'home',
    selectedTime: '',
    lastLookupPhone: '',
    currentCustomerId: null,
    rescheduleAppointmentId: null,
    rescheduleTime: '',
    employeeOptionsVersion: 0,
    bookingSetupVersion: 0,
    bookingInputVersion: 0,
    scheduleLookupVersion: 0,
    rescheduleSlotsVersion: 0
  };

  /* =========================================================================
   * Visual Helpers
   * ========================================================================= */
  function detectServiceTheme(serviceName) {
    const name = String(serviceName || '').toLowerCase();
    if (name.includes('hair') || name.includes('cut') || name.includes('blow') || name.includes('color') || name.includes('rebond')) {
      return { kind: 'hair', label: 'HAIR' };
    }
    if (name.includes('nail') || name.includes('mani') || name.includes('pedi') || name.includes('gel')) {
      return { kind: 'nails', label: 'NAILS' };
    }
    return { kind: 'skin', label: 'BEAUTY' };
  }

  function iconSvg(kind) {
    if (kind === 'hair') {
      return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 49c-8-8-9-24-1-34 6-7 17-7 23-1 9 9 5 24-1 32M23 18c2 8 1 17-4 25M42 17c-2 9-1 18 4 26M19 48c6 5 20 6 27-1"/><path d="M27 28c4-3 8-3 12 0"/></svg>';
    }
    if (kind === 'nails') {
      return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M21 48c-5-6-6-17-3-25 2-5 7-7 11-4 3 2 3 7 3 11v20M43 48c5-6 6-17 3-25-2-5-7-7-11-4-3 2-3 7-3 11v20"/><path d="M18 48h28M25 17c0-5 3-8 7-8s7 3 7 8"/></svg>';
    }
    return '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M32 10c-8 8-15 17-15 27 0 9 6 16 15 16s15-7 15-16c0-10-7-19-15-27Z"/><path d="M25 38c2-6 7-10 14-11M26 46c4 1 9-1 12-5"/></svg>';
  }

  function groupServicesByCategory(services) {
    const groups = new Map(SERVICE_CATEGORY_ORDER.map((category) => [category, []]));
    asArray(services).forEach(function (service) {
      const category = SERVICE_CATEGORY_ORDER.includes(service.category)
        ? service.category
        : SERVICE_CATEGORY_ORDER[0];
      groups.get(category).push(service);
    });
    return SERVICE_CATEGORY_ORDER
      .filter((category) => groups.get(category).length)
      .map((category) => ({ category, services: groups.get(category) }));
  }

  function serviceCardHtml(service) {
    const theme = detectServiceTheme(service.service_name);
    const bookButton = service.category === 'Add-ons'
      ? ''
      : '<button type="button" data-book-service="' + service.service_id + '">Book this ↗</button>';
    return (
      '<article class="service-card">' +
      '  <div class="service-art ' + theme.kind + '">' + iconSvg(theme.kind) + '</div>' +
      '  <div class="service-info">' +
      '    <div class="service-meta">' +
      '      <span>' + theme.label + '</span>' +
      '    </div>' +
      '    <h3>' + Utils.escapeHtml(service.service_name) + '</h3>' +
      '    <p>' + Utils.escapeHtml(service.description || 'Personal beauty care service at Beautanica.') + '</p>' +
      '    <div class="service-bottom">' +
      '      <span class="price-note">' + Utils.formatPrice(service.price) + '</span>' +
      bookButton +
      '    </div>' +
      '  </div>' +
      '</article>'
    );
  }

  function serviceCategorySectionsHtml(services) {
    return groupServicesByCategory(services).map(function (group) {
      return (
        '<section class="service-category" style="grid-column:1/-1">' +
        '  <h2 class="serif" style="font-size:24px;color:var(--forest);margin:8px 0 14px">' +
        Utils.escapeHtml(group.category) +
        '</h2>' +
        '  <div class="service-grid">' + group.services.map(serviceCardHtml).join('') + '</div>' +
        '</section>'
      );
    }).join('');
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 3200);
  }

  function reportAsyncError(error) {
    console.error('Customer portal request failed:', error);
    toast(error && error.message ? error.message : 'Something went wrong. Please try again.');
  }

  async function runSafely(action) {
    try {
      return await action();
    } catch (error) {
      reportAsyncError(error);
      return null;
    }
  }

  async function withBusyButton(button, action, busyLabel, after) {
    if (!button || button.dataset.requestPending === 'true') return;
    const originalLabel = button.textContent;
    button.dataset.requestPending = 'true';
    button.disabled = true;
    if (busyLabel) button.textContent = busyLabel;
    try {
      await action();
    } catch (error) {
      reportAsyncError(error);
    } finally {
      delete button.dataset.requestPending;
      button.textContent = originalLabel;
      if (after) after();
      else button.disabled = false;
    }
  }

  function openModal(html) {
    document.getElementById('modalContent').innerHTML = html;
    document.getElementById('modalBackdrop').classList.add('open');
  }

  function closeModal() {
    document.getElementById('modalBackdrop').classList.remove('open');
    state.rescheduleAppointmentId = null;
    state.rescheduleTime = '';
    state.rescheduleSlotsVersion += 1;
  }

  /* =========================================================================
   * Navigation
   * ========================================================================= */
  async function showPage(name) {
    state.currentPage = name;
    document.querySelectorAll('.page').forEach(function (p) {
      p.classList.remove('active');
    });
    const target = document.getElementById('page-' + name);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-btn[data-page]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.page === name);
    });
    document.getElementById('mainNav').classList.remove('open');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (name === 'booking') {
      await setupBooking();
    } else if (name === 'schedule' && state.lastLookupPhone) {
      await renderScheduleLookup(state.lastLookupPhone);
    } else if (name === 'home' || name === 'services') {
      await renderServices();
    }
  }

  /* =========================================================================
   * View Services (CustomerPortal.viewServices)
   * ========================================================================= */
  async function renderServices() {
    const activeServices = asArray(await CatalogService.getServices(true));
    const homeEl = document.getElementById('homeServices');
    const allEl = document.getElementById('allServices');

    if (!activeServices.length) {
      const emptyHtml =
        '<div class="panel empty-state" style="grid-column:1/-1">' +
        '  <strong>No services are available yet.</strong>' +
        '  The salon team has not published any active services yet. Please check back soon.' +
        '</div>';
      homeEl.innerHTML = emptyHtml;
      allEl.innerHTML = emptyHtml;
      return;
    }

    homeEl.innerHTML = serviceCategorySectionsHtml(activeServices.slice(0, 3));
    allEl.innerHTML = serviceCategorySectionsHtml(activeServices);
  }

  async function startBooking(serviceId) {
    await showPage('booking');
    const svcSelect = document.getElementById('bookService');
    if (svcSelect && serviceId && svcSelect.querySelector('option[value="' + serviceId + '"]')) {
      svcSelect.value = String(serviceId);
      await populateEmployeeOptionsForService(serviceId);
      await onBookingInputsChanged();
    }
  }

  /* =========================================================================
   * Online Booking Flow (CustomerPortal.submitBooking)
   * ========================================================================= */
  async function populateEmployeeOptionsForService(serviceId) {
    const empSelect = document.getElementById('bookEmployee');
    const prev = empSelect.value;
    const requestVersion = ++state.employeeOptionsVersion;
    state.selectedTime = '';
    document.getElementById('slotGrid').innerHTML =
      '<span class="hint">Loading available times…</span>';
    document.getElementById('sumTime').textContent = 'Not selected';
    updateSubmitButton();

    if (!serviceId) {
      empSelect.innerHTML = '<option value="any">Select a service first</option>';
      empSelect.disabled = true;
      return;
    }

    empSelect.disabled = true;
    const eligible = asArray(await CatalogService.getEmployeesForService(serviceId, true));
    if (requestVersion !== state.employeeOptionsVersion) return;
    if (!eligible.length) {
      empSelect.innerHTML = '<option value="">No active employee assigned</option>';
      empSelect.disabled = true;
      return;
    }

    empSelect.disabled = false;
    empSelect.innerHTML =
      '<option value="any">Any available employee</option>' +
      eligible
        .map(function (e) {
          return '<option value="' + e.employee_id + '">' + Utils.escapeHtml(e.full_name) + '</option>';
        })
        .join('');

    if (prev === 'any' || eligible.some((e) => String(e.employee_id) === String(prev))) {
      empSelect.value = prev;
    } else {
      empSelect.value = 'any';
    }
  }

  async function setupBooking() {
    const svcSelect = document.getElementById('bookService');
    const dateInput = document.getElementById('bookDate');
    const prevSvc = svcSelect.value;
    const requestVersion = ++state.bookingSetupVersion;
    state.selectedTime = '';
    document.getElementById('sumTime').textContent = 'Not selected';
    updateSubmitButton();
    const activeServices = asArray(await CatalogService.getServices(true));
    if (requestVersion !== state.bookingSetupVersion) return;

    const primaryServices = activeServices.filter((service) => service.category !== 'Add-ons');
    const addOnServices = activeServices.filter((service) => service.category === 'Add-ons');
    const selectedAddOnIds = Array.from(document.querySelectorAll('input[name="bookAddOn"]:checked'))
      .map((input) => input.value);
    const addOnOptions = document.getElementById('bookAddOnOptions');
    addOnOptions.innerHTML = addOnServices.map((service) =>
      '<label class="check-pill">' +
      '<input type="checkbox" name="bookAddOn" value="' + service.service_id + '" data-price="' + Number(service.price) + '" data-name="' + Utils.escapeHtml(service.service_name) + '"' +
      (selectedAddOnIds.includes(String(service.service_id)) ? ' checked' : '') + ' />' +
      '<span>' + Utils.escapeHtml(service.service_name) + ' · ' + Utils.formatPrice(service.price) + '</span>' +
      '</label>'
    ).join('');

    if (!primaryServices.length) {
      svcSelect.innerHTML = '<option value="">No active services available</option>';
      svcSelect.disabled = true;
    } else {
      svcSelect.disabled = false;
      svcSelect.innerHTML =
        '<option value="">Select a service</option>' +
        groupServicesByCategory(primaryServices)
          .map(function (group) {
            return (
              '<optgroup label="' + Utils.escapeHtml(group.category) + '">' +
              group.services.map(function (service) {
                return (
                  '<option value="' + service.service_id + '" data-category="' + Utils.escapeHtml(service.category || '') + '">' +
                  Utils.escapeHtml(service.service_name) +
                  ' (' + Utils.formatPrice(service.price) + ')</option>'
                );
              }).join('') +
              '</optgroup>'
            );
          })
          .join('');
      if (prevSvc && primaryServices.some((s) => String(s.service_id) === String(prevSvc))) {
        svcSelect.value = prevSvc;
      }
    }

    dateInput.min = Utils.todayISO();
    if (!dateInput.value || dateInput.value < Utils.todayISO()) {
      dateInput.value = Utils.plusDaysISO(1);
    }

    await populateEmployeeOptionsForService(svcSelect.value);
    await onBookingInputsChanged();
  }

  async function onBookingInputsChanged() {
    const requestVersion = ++state.bookingInputVersion;
    state.selectedTime = '';
    document.getElementById('sumTime').textContent = 'Not selected';
    document.getElementById('slotGrid').innerHTML =
      '<span class="hint">Loading available times…</span>';
    updateSubmitButton();
    const serviceId = document.getElementById('bookService').value;
    const empVal = document.getElementById('bookEmployee').value || 'any';
    const dateVal = document.getElementById('bookDate').value;
    const service = serviceId ? await CatalogService.getServiceById(serviceId) : null;
    if (requestVersion !== state.bookingInputVersion) return;

    updateBookingSummary(service);

    if (!serviceId) {
      document.getElementById('sumEmployee').textContent = 'Any available';
    } else if (empVal === 'any') {
      document.getElementById('sumEmployee').textContent = 'Any available';
    } else {
      const emp = await CatalogService.getEmployeeById(empVal);
      if (requestVersion !== state.bookingInputVersion) return;
      document.getElementById('sumEmployee').textContent = emp ? emp.full_name : 'Unavailable';
    }

    document.getElementById('sumDate').textContent = dateVal ? Utils.formatDate(dateVal) : 'Not selected';
    const grid = document.getElementById('slotGrid');
    const hint = document.getElementById('slotHint');

    if (!service || !dateVal) {
      grid.innerHTML = '<span class="hint">Choose a service and date to view available times.</span>';
      hint.textContent = 'The salon will review your request before confirming the appointment.';
      updateSubmitButton();
      return;
    }

    const result = await AvailabilityService.getAvailableSlots(service.service_id, dateVal, empVal, null);
    if (requestVersion !== state.bookingInputVersion) return;
    const slots = asArray(result && result.slots);
    if (!slots.length) {
      grid.innerHTML = '<span class="hint" style="grid-column:1/-1">' + Utils.escapeHtml(result.reason) + '</span>';
      hint.textContent = 'Try another date or employee selection.';
      updateSubmitButton();
      return;
    }

    grid.innerHTML = slots
      .map(function (slot) {
        return (
          '<button type="button" class="slot-btn" data-slot-time="' +
          slot.time +
          '"' +
          (slot.available ? '' : ' disabled') +
          '>' +
          Utils.formatTime(slot.time) +
          '</button>'
        );
      })
      .join('');

    const availCount = slots.filter((s) => s.available).length;
    hint.textContent = availCount
      ? result.reason + ' Your request still requires staff confirmation.'
      : result.reason;
    updateSubmitButton();
  }

  function selectBookingTime(timeStr) {
    state.selectedTime = timeStr;
    document.querySelectorAll('#slotGrid .slot-btn').forEach(function (btn) {
      btn.classList.toggle('selected', btn.dataset.slotTime === timeStr);
    });
    document.getElementById('sumTime').textContent = Utils.formatTime(timeStr);
    updateSubmitButton();
  }

  function updateSubmitButton() {
    const ready =
      Boolean(document.getElementById('bookService').value) &&
      Boolean(document.getElementById('bookDate').value) &&
      Boolean(state.selectedTime);
    const button = document.getElementById('submitBooking');
    button.disabled = !ready || button.dataset.requestPending === 'true';
  }

  async function handleSubmitBooking() {
    const form = {
      service_id: document.getElementById('bookService').value,
      employee_id: document.getElementById('bookEmployee').value || 'any',
      date: document.getElementById('bookDate').value,
      time: state.selectedTime,
      full_name: document.getElementById('customerName').value,
      phone: document.getElementById('customerPhone').value,
      email: document.getElementById('customerEmail').value,
      facebook_name: document.getElementById('customerFacebook').value,
      notes: document.getElementById('customerNote').value,
      addon_service_ids: Array.from(document.querySelectorAll('input[name="bookAddOn"]:checked'))
        .map((input) => Number(input.value))
    };

    const res = await BookingService.submitRequest(form);
    const resultEl = document.getElementById('bookingResult');

    if (!res.ok) {
      resultEl.innerHTML = '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
      toast(res.error);
      await onBookingInputsChanged();
      return;
    }

    const appt = res.appointment;
    resultEl.innerHTML =
      '<div class="notice success">' +
      '  <strong>Booking request submitted (PENDING).</strong><br/>' +
      '  Reference: <strong>' + Utils.formatAppointmentRef(appt.appointment_id) + '</strong><br/>' +
      '  ' + Utils.escapeHtml(res.service.service_name) + ' with ' + Utils.escapeHtml(displayName(res.employee, 'Employee')) +
      '  · ' + Utils.formatDateTime(appt.start_at) + '<br/>' +
      '  Status: Pending staff confirmation. Track updates in <strong>My schedule</strong> using ' +
      Utils.escapeHtml(res.customer.phone) + '.' +
      '</div>';

    document.getElementById('customerName').value = '';
    document.getElementById('customerPhone').value = '';
    document.getElementById('customerEmail').value = '';
    document.getElementById('customerFacebook').value = '';
    document.getElementById('customerNote').value = '';
    document.querySelectorAll('input[name="bookAddOn"]').forEach((input) => { input.checked = false; });

    state.lastLookupPhone = res.customer.phone;
    document.getElementById('lookupPhone').value = res.customer.phone;
    await onBookingInputsChanged();
    toast('Appointment request submitted (' + Utils.formatAppointmentRef(appt.appointment_id) + ').');
  }

  /* =========================================================================
   * My Schedule, Notifications, Cancel & Reschedule
   * ========================================================================= */
  function renderAppointmentCard(appt, allowActions) {
    const canModify =
      allowActions &&
      (appt.status === Enums.AppointmentStatus.PENDING || appt.status === Enums.AppointmentStatus.CONFIRMED);
    const hasPendingResched = Boolean(appt.pending_reschedule);
    const addons = appointmentAddOns(appt.notes);
    const notes = appointmentNotesText(appt.notes);

    let extraLines = '';
    if (appt.rejection_reason) {
      extraLines +=
        '<p class="appointment-reason">Rejection reason: ' + Utils.escapeHtml(appt.rejection_reason) + '</p>';
    }
    if (appt.cancel_reason) {
      extraLines +=
        '<p class="appointment-reason">Cancellation reason: ' + Utils.escapeHtml(appt.cancel_reason) + '</p>';
    }
    if (hasPendingResched) {
      extraLines +=
        '<span class="reschedule-tag">Reschedule pending review: ' +
        Utils.formatDateTime(appt.pending_reschedule.new_start_at) +
        '</span>';
    }

    let actionsHtml = '';
    if (canModify) {
      actionsHtml +=
        '<button type="button" class="btn btn-secondary btn-small" data-open-reschedule="' +
        appt.appointment_id +
        '"' +
        (hasPendingResched ? ' disabled title="A reschedule request is already pending"' : '') +
        '>Reschedule</button>' +
        '<button type="button" class="btn btn-danger btn-small" data-open-cancel="' +
        appt.appointment_id +
        '">Cancel</button>';
    }

    return (
      '<article class="appointment-card">' +
      '  <div>' +
      '    <div class="appointment-card-head">' +
      '      <h4>' + Utils.escapeHtml(appt.service ? appt.service.service_name : 'Removed service') + '</h4>' +
      '      <span class="status ' + appt.status.toLowerCase() + '">' + appt.status + '</span>' +
      '    </div>' +
      '    <p>' +
      Utils.formatDateTime(appt.start_at) +
      ' – ' +
      Utils.formatTime(appt.end_at) +
      ' · ' +
      Utils.escapeHtml(appt.employee ? appt.employee.full_name : 'Unassigned') +
      '    </p>' +
      '    <p>Reference: <strong>' +
      Utils.formatAppointmentRef(appt.appointment_id) +
      '</strong> · ' +
      Utils.formatSourceLabel(appt.source) +
      (appt.service ? ' · ' + Utils.formatPrice(appt.service.price) : '') +
      '    </p>' +
      (addons ? '<p>Add-ons: ' + Utils.escapeHtml(addons) + '</p>' : '') +
      (notes ? '<p>Note: ' + Utils.escapeHtml(notes) + '</p>' : '') +
      extraLines +
      '  </div>' +
      '  <div class="appointment-actions">' +
      actionsHtml +
      '  </div>' +
      '</article>'
    );
  }

  async function renderScheduleLookup(phoneRaw) {
    const phone = Utils.normalizePhone(phoneRaw);
    const outEl = document.getElementById('customerScheduleOutput');
    const notifEl = document.getElementById('customerNotifications');
    const markAllBtn = document.getElementById('markAllCustomerNotifBtn');

    if (!phone) {
      toast('Enter your mobile number first.');
      return;
    }

    state.lastLookupPhone = phone;
    const requestVersion = ++state.scheduleLookupVersion;
    const data = await AppointmentService.getCustomerSchedule(phone);
    if (requestVersion !== state.scheduleLookupVersion) return;

    if (!data.found) {
      state.currentCustomerId = null;
      markAllBtn.classList.add('hidden');
      outEl.innerHTML =
        '<div class="empty-state">' +
        '  <strong>No appointments found.</strong>' +
        '  Check the mobile number and try again.' +
        '</div>';
      notifEl.innerHTML =
        '<div class="empty-state"><strong>No notifications found.</strong>No records match that mobile number.</div>';
      return;
    }

    state.currentCustomerId = data.customer.customer_id;
    const upcoming = asArray(data.upcoming);
    const history = asArray(data.history);
    const notifications = asArray(data.notifications);

    let html =
      '<div class="notice success" style="margin-top:16px">' +
      '  Showing schedule for <strong>' + Utils.escapeHtml(displayName(data.customer, 'Customer')) + '</strong> (' +
      Utils.escapeHtml(data.customer.phone) + ')' +
      '</div>';

    html += '<h3 class="schedule-subheading">Upcoming appointments (' + upcoming.length + ')</h3>';
    if (upcoming.length) {
      html += '<div class="appointment-list">' + upcoming.map((a) => renderAppointmentCard(a, true)).join('') + '</div>';
    } else {
      html += '<div class="empty-state">No upcoming appointments.</div>';
    }

    html += '<h3 class="schedule-subheading">Appointment history (' + history.length + ')</h3>';
    if (history.length) {
      html += '<div class="appointment-list">' + history.map((a) => renderAppointmentCard(a, false)).join('') + '</div>';
    } else {
      html += '<div class="empty-state">No past appointments yet.</div>';
    }

    outEl.innerHTML = html;

    // Customer Notifications
    const unreadCount = notifications.filter((n) => !n.is_read).length;
    markAllBtn.classList.toggle('hidden', unreadCount === 0);

    if (!notifications.length) {
      notifEl.innerHTML = '<div class="empty-state"><strong>No notifications yet.</strong>Updates from Beautanica will appear here.</div>';
    } else {
      notifEl.innerHTML = notifications
        .map(function (n) {
          return (
            '<div class="notif-item ' + (n.is_read ? '' : 'unread') + '">' +
            '  <div>' +
            '    <p>' + Utils.escapeHtml(n.message) + '</p>' +
            '    <small>' + Utils.formatDateTime(n.created_at) + '</small>' +
            '  </div>' +
            (n.is_read
              ? '<span class="muted" style="font-size:10px">Read</span>'
              : '<button type="button" class="btn btn-secondary btn-small" data-mark-notif="' +
                n.notification_id +
                '">Mark read</button>') +
            '</div>'
          );
        })
        .join('');
    }
  }

  /* --- Auto-Cancel Modal (BPMD_autocancel.pdf) --- */
  async function openCancelModal(appointmentId) {
    const appt = await AppointmentService.getAppointmentById(appointmentId);
    if (!appt) return;

    openModal(
      '<div class="modal-head">' +
      '  <h3>Cancel appointment</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:12px;margin:-4px 0 14px">' +
      '  Cancelling <strong>' + Utils.formatAppointmentRef(appt.appointment_id) + '</strong> (' +
      Utils.escapeHtml(appt.service ? appt.service.service_name : 'Service') + ' on ' +
      Utils.formatDateTime(appt.start_at) + ') will immediately mark it as <strong>CANCELLED</strong> and notify salon staff.' +
      '</p>' +
      '<div class="field">' +
      '  <label for="cancelReasonInput">REASON FOR CANCELLATION <span class="muted">(optional)</span></label>' +
      '  <textarea id="cancelReasonInput" placeholder="Let the salon know why you are cancelling..."></textarea>' +
      '</div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Keep appointment</button>' +
      '  <button type="button" class="btn btn-danger" id="confirmCancelBtn" data-appointment-id="' +
      appt.appointment_id +
      '">Confirm cancellation</button>' +
      '</div>'
    );
  }

  async function confirmCancellation(appointmentId) {
    const reasonEl = document.getElementById('cancelReasonInput');
    const reason = reasonEl ? reasonEl.value : '';
    const res = await AppointmentService.cancel(appointmentId, reason, null);
    if (!res.ok) {
      toast(res.error);
      return;
    }
    closeModal();
    await renderScheduleLookup(state.lastLookupPhone);
    toast('Appointment cancelled. Salon staff has been notified.');
  }

  /* --- Reschedule Request Modal (keeps original appointment until staff decides) --- */
  async function openRescheduleModal(appointmentId) {
    const appt = await AppointmentService.getAppointmentById(appointmentId);
    if (!appt) return;
    state.rescheduleAppointmentId = appt.appointment_id;
    state.rescheduleTime = '';

    const currentDate = Utils.getDatePart(appt.start_at);
    const minDate = Utils.todayISO();
    const initialDate = currentDate >= minDate ? currentDate : minDate;

    openModal(
      '<div class="modal-head">' +
      '  <h3>Request a new schedule</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:12px;margin:-4px 0 14px">' +
      '  Choose a new date and available time for <strong>' +
      Utils.escapeHtml(appt.service ? appt.service.service_name : 'Service') +
      '</strong>. Your current schedule (' + Utils.formatDateTime(appt.start_at) +
      ') remains intact until staff approves your request.' +
      '</p>' +
      '<div class="field-grid">' +
      '  <div class="field">' +
      '    <label for="rescheduleDateInput">NEW DATE</label>' +
      '    <input id="rescheduleDateInput" type="date" min="' + minDate + '" value="' + initialDate + '" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label>ASSIGNED EMPLOYEE</label>' +
      '    <input readonly value="' + Utils.escapeHtml(appt.employee ? appt.employee.full_name : 'Unassigned') + '" />' +
      '  </div>' +
      '</div>' +
      '<div class="field" style="margin-top:14px">' +
      '  <label>AVAILABLE TIME SLOTS</label>' +
      '  <div class="slot-grid" id="rescheduleSlotGrid"></div>' +
      '  <div class="hint" id="rescheduleSlotHint"></div>' +
      '</div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Keep current schedule</button>' +
      '  <button type="button" class="btn btn-primary" id="submitRescheduleBtn" disabled>Send reschedule request</button>' +
      '</div>'
    );

    await renderRescheduleSlots();
  }

  async function renderRescheduleSlots() {
    const requestVersion = ++state.rescheduleSlotsVersion;
    const appointmentId = state.rescheduleAppointmentId;
    state.rescheduleTime = '';
    const dateInput = document.getElementById('rescheduleDateInput');
    const grid = document.getElementById('rescheduleSlotGrid');
    const hint = document.getElementById('rescheduleSlotHint');
    const submitBtn = document.getElementById('submitRescheduleBtn');
    if (submitBtn) submitBtn.disabled = true;
    if (grid) grid.innerHTML = '<span class="hint">Loading available times…</span>';
    if (hint) hint.textContent = '';
    const appt = await AppointmentService.getAppointmentById(appointmentId);
    if (requestVersion !== state.rescheduleSlotsVersion) return;
    if (!appt || !dateInput || !grid) return;

    const result = await AvailabilityService.getAvailableSlots(
      appt.service_id,
      dateInput.value,
      appt.employee_id,
      appt.appointment_id
    );
    if (requestVersion !== state.rescheduleSlotsVersion) return;

    const slots = asArray(result && result.slots);
    if (!slots.length) {
      grid.innerHTML = '<span class="hint" style="grid-column:1/-1">' + Utils.escapeHtml(result.reason) + '</span>';
      hint.textContent = '';
      return;
    }

    grid.innerHTML = slots
      .map(function (slot) {
        const sameAsCurrent = slot.start_at === appt.start_at;
        const disabled = !slot.available || sameAsCurrent;
        return (
          '<button type="button" class="slot-btn" data-resched-time="' +
          slot.time +
          '"' +
          (disabled ? ' disabled' : '') +
          '>' +
          Utils.formatTime(slot.time) +
          '</button>'
        );
      })
      .join('');

    hint.textContent = result.reason;
  }

  function selectRescheduleTime(timeStr) {
    state.rescheduleTime = timeStr;
    document.querySelectorAll('#rescheduleSlotGrid .slot-btn').forEach(function (btn) {
      btn.classList.toggle('selected', btn.dataset.reschedTime === timeStr);
    });
    const submitBtn = document.getElementById('submitRescheduleBtn');
    if (submitBtn) submitBtn.disabled = !timeStr;
  }

  async function submitRescheduleRequest() {
    const dateVal = document.getElementById('rescheduleDateInput').value;
    const res = await RescheduleService.requestReschedule(
      state.rescheduleAppointmentId,
      dateVal,
      state.rescheduleTime
    );
    if (!res.ok) {
      toast(res.error);
      await renderRescheduleSlots();
      return;
    }
    closeModal();
    await renderScheduleLookup(state.lastLookupPhone);
    toast('Reschedule request sent for staff approval.');
  }

  /* =========================================================================
   * Event Wiring
   * ========================================================================= */
  async function bindEvents() {
    // Top navigation & page triggers
    document.addEventListener('click', async function (e) {
      await runSafely(async function () {
        const pageNav = e.target.closest('[data-page]');
        if (pageNav) {
          await showPage(pageNav.dataset.page);
          return;
        }

        const pageTrigger = e.target.closest('[data-page-trigger]');
        if (pageTrigger) {
          e.preventDefault();
          await showPage(pageTrigger.dataset.pageTrigger);
          return;
        }

        const bookSvcBtn = e.target.closest('[data-book-service]');
        if (bookSvcBtn) {
          await startBooking(bookSvcBtn.dataset.bookService);
          return;
        }

        const slotBtn = e.target.closest('#slotGrid [data-slot-time]');
        if (slotBtn && !slotBtn.disabled) {
          selectBookingTime(slotBtn.dataset.slotTime);
          return;
        }

        const reschedSlotBtn = e.target.closest('#rescheduleSlotGrid [data-resched-time]');
        if (reschedSlotBtn && !reschedSlotBtn.disabled) {
          selectRescheduleTime(reschedSlotBtn.dataset.reschedTime);
          return;
        }

        const openResched = e.target.closest('[data-open-reschedule]');
        if (openResched && !openResched.disabled) {
          await withBusyButton(
            openResched,
            () => openRescheduleModal(Number(openResched.dataset.openReschedule)),
            'Loading…'
          );
          return;
        }

        const openCancel = e.target.closest('[data-open-cancel]');
        if (openCancel) {
          await withBusyButton(
            openCancel,
            () => openCancelModal(Number(openCancel.dataset.openCancel)),
            'Loading…'
          );
          return;
        }

        const confirmCancel = e.target.closest('#confirmCancelBtn');
        if (confirmCancel) {
          await withBusyButton(
            confirmCancel,
            () => confirmCancellation(Number(confirmCancel.dataset.appointmentId)),
            'Cancelling…'
          );
          return;
        }

        const submitReschedule = e.target.closest('#submitRescheduleBtn');
        if (submitReschedule) {
          await withBusyButton(submitReschedule, submitRescheduleRequest, 'Sending…');
          return;
        }

        const markNotif = e.target.closest('[data-mark-notif]');
        if (markNotif) {
          await withBusyButton(markNotif, async function () {
            await NotificationService.markRead(Number(markNotif.dataset.markNotif));
            await renderScheduleLookup(state.lastLookupPhone);
          }, 'Saving…');
          return;
        }

        if (e.target.closest('[data-close-modal]') || e.target.id === 'modalBackdrop') {
          closeModal();
        }
      });
    });

    document.getElementById('mobileMenuBtn').addEventListener('click', async function () {
      document.getElementById('mainNav').classList.toggle('open');
    });

    document.getElementById('bookService').addEventListener('change', async function () {
      await runSafely(async () => {
        await populateEmployeeOptionsForService(this.value);
        await onBookingInputsChanged();
      });
    });

    document.getElementById('bookAddOnOptions').addEventListener('change', async function () {
      await runSafely(async function () {
        const requestVersion = state.bookingInputVersion;
        const serviceId = document.getElementById('bookService').value;
        const service = serviceId ? await CatalogService.getServiceById(serviceId) : null;
        if (requestVersion !== state.bookingInputVersion) return;
        updateBookingSummary(service);
      });
    });

    document.getElementById('bookEmployee').addEventListener('change', async function () {
      await runSafely(onBookingInputsChanged);
    });
    document.getElementById('bookDate').addEventListener('change', async function () {
      await runSafely(onBookingInputsChanged);
    });
    document.getElementById('submitBooking').addEventListener('click', async function (e) {
      await withBusyButton(e.currentTarget, handleSubmitBooking, 'Sending…', updateSubmitButton);
    });

    document.getElementById('lookupForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const button = e.submitter || e.currentTarget.querySelector('button[type="submit"]');
      await withBusyButton(
        button,
        () => renderScheduleLookup(document.getElementById('lookupPhone').value),
        'Searching…'
      );
    });

    document.getElementById('markAllCustomerNotifBtn').addEventListener('click', async function (e) {
      if (state.currentCustomerId != null) {
        await withBusyButton(e.currentTarget, async function () {
          await NotificationService.markAllCustomerRead(state.currentCustomerId);
          await renderScheduleLookup(state.lastLookupPhone);
          toast('All notifications marked as read.');
        }, 'Saving…');
      }
    });

    // Delegate change event for modal reschedule date input
    document.getElementById('modalBackdrop').addEventListener('change', async function (e) {
      if (e.target && e.target.id === 'rescheduleDateInput') {
        await runSafely(renderRescheduleSlots);
      }
    });

    const channel = window.supabaseClient
      .channel('customer-portal-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointment' }, async function () {
        if (state.currentPage === 'schedule' && state.lastLookupPhone) {
          await runSafely(() => renderScheduleLookup(state.lastLookupPhone));
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'service' }, async function () {
        await runSafely(async function () {
          await renderServices();
          if (state.currentPage === 'booking') await setupBooking();
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notification' }, async function () {
        if (state.currentPage === 'schedule' && state.lastLookupPhone) {
          await runSafely(() => renderScheduleLookup(state.lastLookupPhone));
        }
      })
      .subscribe(function (status) {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Customer portal Realtime subscription status:', status);
        }
      });
    state.realtimeChannel = channel;
  }

  /* =========================================================================
   * Bootstrap
   * ========================================================================= */
  document.addEventListener('DOMContentLoaded', async function () {
    await runSafely(async function () {
      await bindEvents();
      await renderServices();
      await setupBooking();
    });
  });
})();
