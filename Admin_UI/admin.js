/**
 * Beautanica Beauty Studio — Staff & Admin Portal Controller (StaffDashboard boundary)
 */
(function () {
  'use strict';

  const DB = window.BeautanicaDB;
  const {
    Utils,
    Enums,
    DAY_NAMES,
    AuthService,
    CatalogService,
    AvailabilityService,
    BookingService,
    AppointmentService,
    RescheduleService,
    NotificationService
  } = DB;

  const state = {
    currentUser: null,
    currentView: 'overview',
    walkinSelectedTime: '',
    editApptId: null,
    editSelectedTime: '',
    realtimeChannel: null
  };
  function asArray(value) {
    if (!Array.isArray(value)) return [];
    const items = value.filter((item) => item !== null && item !== undefined);
    if (items.length !== value.length) {
      console.error('Ignoring null or undefined entries in admin portal data.');
    }
    return items;
  }

  const SERVICE_CATEGORIES = [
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

  /* =========================================================================
   * UI Helpers
   * ========================================================================= */
  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 3400);
  }

  function reportAsyncError(error) {
    console.error('Admin portal request failed:', error);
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

  async function withBusyButton(button, action, busyLabel) {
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
      button.disabled = false;
    }
  }

  function openModal(html) {
    document.getElementById('modalContent').innerHTML = html;
    document.getElementById('modalBackdrop').classList.add('open');
  }

  function closeModal() {
    document.getElementById('modalBackdrop').classList.remove('open');
    state.walkinSelectedTime = '';
    state.editApptId = null;
    state.editSelectedTime = '';
  }

  function statusBadge(status) {
    const s = String(status || '');
    return '<span class="status ' + s.toLowerCase() + '">' + Utils.escapeHtml(s) + '</span>';
  }

  function displayName(person, fallback) {
    return person && typeof person.full_name === 'string' && person.full_name.trim()
      ? person.full_name
      : fallback;
  }

  function appointmentAddOns(notes) {
    const metadataLine = String(notes || '').split('\n').find((line) => line.startsWith('[Beautanica add-ons] '));
    return metadataLine
      ? metadataLine.slice('[Beautanica add-ons] Add-ons: '.length)
      : '';
  }

  function appointmentServiceHtml(appointment) {
    const serviceName = Utils.escapeHtml(appointment.service ? appointment.service.service_name : 'Removed');
    const addons = appointmentAddOns(appointment.notes);
    return serviceName + (addons
      ? '<br/><span class="muted">Add-ons: ' + Utils.escapeHtml(addons) + '</span>'
      : '');
  }

  function appointmentNotesText(notes) {
    return String(notes || '').replace(/^\[Beautanica add-ons\] [^\n]*(?:\n|$)/, '').trim();
  }

  /* =========================================================================
   * Authentication & Access Control (AuthService)
   * ========================================================================= */
  async function refreshAuthGate() {
    const user = await AuthService.getCurrentUser();
    state.currentUser = user;

    const setupSec = document.getElementById('authSetupSection');
    const loginSec = document.getElementById('authLoginSection');
    const workspace = document.getElementById('adminWorkspace');
    const pill = document.getElementById('staffSessionPill');
    const logoutBtn = document.getElementById('logoutBtn');
    const accountsNav = document.getElementById('navAccountsBtn');

    if (user) {
      setupSec.classList.add('hidden');
      loginSec.classList.add('hidden');
      workspace.classList.remove('hidden');
      pill.textContent = displayName(user, 'Staff') + ' · ' + user.role;
      pill.classList.remove('hidden');
      logoutBtn.classList.remove('hidden');
      accountsNav.classList.toggle('hidden', user.role !== Enums.UserRole.ADMIN);

      if (state.currentView === 'accounts' && user.role !== Enums.UserRole.ADMIN) {
        await showAdminView('overview');
      } else {
        await renderAllAdminViews();
      }
      return;
    }

    workspace.classList.add('hidden');
    pill.classList.add('hidden');
    logoutBtn.classList.add('hidden');

    if (!(await AuthService.hasAnyUsers())) {
      setupSec.classList.remove('hidden');
      loginSec.classList.add('hidden');
    } else {
      setupSec.classList.add('hidden');
      loginSec.classList.remove('hidden');
    }
  }

  /* =========================================================================
   * View Navigation & Global Refresh
   * ========================================================================= */
  async function showAdminView(viewName) {
    if (viewName === 'accounts' && (!state.currentUser || state.currentUser.role !== Enums.UserRole.ADMIN)) {
      toast('Administrator access required.');
      return;
    }
    state.currentView = viewName;
    document.querySelectorAll('.admin-view').forEach(function (v) {
      v.classList.remove('active');
    });
    const target = document.getElementById('admin-' + viewName);
    if (target) target.classList.add('active');

    document.querySelectorAll('#adminNav button[data-admin-view]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.adminView === viewName);
    });

    await renderAllAdminViews();
  }

  async function renderAllAdminViews() {
    if (!state.currentUser) return;
    const renderTasks = [
      renderStatsAndBadges(),
      renderRecentTable(),
      renderAppointmentsTable(),
      renderRescheduleRequests(),
      renderCustomersTable(),
      renderCatalog(),
      renderStaffNotifications()
    ];
    if (state.currentUser.role === Enums.UserRole.ADMIN) {
      renderTasks.push(renderAccountsTable());
    }
    await Promise.all(renderTasks);
  }

  async function renderStatsAndBadges() {
    const [allApptsResult, activeServicesResult, pendingRequestsResult, notificationsResult] = await Promise.all([
      AppointmentService.listAppointments({}),
      CatalogService.getServices(true),
      RescheduleService.listRequests(Enums.RequestStatus.PENDING),
      NotificationService.getStaffNotifications()
    ]);
    const allAppts = asArray(allApptsResult);
    const activeServices = asArray(activeServicesResult);
    const pendingRequests = asArray(pendingRequestsResult);
    const notifications = asArray(notificationsResult);
    const pendingAppts = allAppts.filter((a) => a.status === Enums.AppointmentStatus.PENDING).length;
    const confirmedAppts = allAppts.filter((a) => a.status === Enums.AppointmentStatus.CONFIRMED).length;
    const pendingRescheds = pendingRequests.length;
    const unreadNotifs = notifications.filter((n) => !n.is_read).length;

    document.getElementById('statTotal').textContent = allAppts.length;
    document.getElementById('statPending').textContent = pendingAppts;
    document.getElementById('statConfirmed').textContent = confirmedAppts;
    document.getElementById('statServices').textContent = activeServices.length;

    setBadge('badgePendingAppts', pendingAppts);
    setBadge('badgePendingResched', pendingRescheds);
    setBadge('badgeUnreadNotifs', unreadNotifs);
  }

  function setBadge(id, count) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = count;
    el.classList.toggle('hidden', count <= 0);
  }

  /* =========================================================================
   * Appointments Tables & Actions
   * ========================================================================= */
  function appointmentActionButtons(appt, compact) {
    const id = appt.appointment_id;
    let btns = '';
    if (appt.status === Enums.AppointmentStatus.PENDING) {
      btns +=
        '<button type="button" class="btn btn-primary btn-small" data-appt-confirm="' + id + '">Confirm</button>' +
        '<button type="button" class="btn btn-danger btn-small" data-appt-reject="' + id + '">Reject</button>';
    } else if (appt.status === Enums.AppointmentStatus.CONFIRMED) {
      btns +=
        '<button type="button" class="btn btn-primary btn-small" data-appt-complete="' + id + '">Complete</button>' +
        '<button type="button" class="btn btn-danger btn-small" data-appt-cancel="' + id + '">Cancel</button>';
    }
    if (!compact) {
      if (
        appt.status === Enums.AppointmentStatus.PENDING ||
        appt.status === Enums.AppointmentStatus.CONFIRMED
      ) {
        btns += '<button type="button" class="btn btn-secondary btn-small" data-appt-edit="' + id + '">Edit</button>';
      }
      btns +=
        '<button type="button" class="btn btn-secondary btn-small" data-appt-history="' + id + '">History</button>' +
        '<button type="button" class="btn btn-danger btn-small" data-appt-delete="' + id + '">Delete</button>';
    } else {
      btns += '<button type="button" class="btn btn-secondary btn-small" data-appt-history="' + id + '">Details</button>';
    }
    return '<div class="table-actions">' + btns + '</div>';
  }

  async function renderRecentTable() {
    const rows = asArray(await AppointmentService.listAppointments({})).slice(0, 6);
    const body = document.getElementById('recentTable');
    if (!rows.length) {
      body.innerHTML =
        '<tr><td colspan="6"><div class="empty-state"><strong>No appointment records yet.</strong>Record a walk-in/call/Facebook booking or wait for online customer requests.</div></td></tr>';
      return;
    }

    body.innerHTML = rows
      .map(function (a) {
        return (
          '<tr>' +
          '  <td><strong>' + Utils.escapeHtml(a.customer ? a.customer.full_name : 'Unknown') + '</strong><br/>' +
          '    <span class="muted">' + Utils.escapeHtml(a.customer ? a.customer.phone : '—') + '</span></td>' +
          '  <td>' + appointmentServiceHtml(a) + '<br/>' +
          '    <span class="muted">' + Utils.escapeHtml(a.employee ? a.employee.full_name : 'Unassigned') + '</span></td>' +
          '  <td>' + Utils.formatDate(a.start_at) + '<br/>' + Utils.formatTime(a.start_at) + ' – ' + Utils.formatTime(a.end_at) + '</td>' +
          '  <td>' + Utils.formatSourceLabel(a.source) + '</td>' +
          '  <td>' + statusBadge(a.status) + '</td>' +
          '  <td>' + appointmentActionButtons(a, true) + '</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  async function renderAppointmentsTable() {
    const body = document.getElementById('appointmentsTable');
    const search = document.getElementById('adminSearch').value;
    const status = document.getElementById('statusFilter').value;
    const source = document.getElementById('sourceFilter').value;

    const rows = asArray(await AppointmentService.listAppointments({ search, status, source }));
    if (!rows.length) {
      body.innerHTML =
        '<tr><td colspan="7"><div class="empty-state">No appointments match the current filter.</div></td></tr>';
      return;
    }

    body.innerHTML = rows
      .map(function (a) {
        return (
          '<tr>' +
          '  <td><strong>' + Utils.formatAppointmentRef(a.appointment_id) + '</strong><br/>' +
          Utils.escapeHtml(a.customer ? a.customer.full_name : 'Unknown') + '<br/>' +
          '    <span class="muted">' + Utils.escapeHtml(a.customer ? a.customer.phone : '—') + '</span></td>' +
          '  <td>' + appointmentServiceHtml(a) + '<br/>' +
          '    <span class="muted">' + (a.service ? Utils.formatPrice(a.service.price) : '—') + '</span></td>' +
          '  <td>' + Utils.escapeHtml(a.employee ? a.employee.full_name : 'Unassigned') + '</td>' +
          '  <td>' + Utils.formatDate(a.start_at) + '<br/>' + Utils.formatTime(a.start_at) + ' – ' + Utils.formatTime(a.end_at) + '</td>' +
          '  <td>' + Utils.formatSourceLabel(a.source) + '</td>' +
          '  <td>' + statusBadge(a.status) + '</td>' +
          '  <td>' + appointmentActionButtons(a, false) + '</td>' +
          '</tr>'
        );
      })
      .join('');
  }

  async function handleConfirmAppointment(appointmentId) {
    const res = await AppointmentService.review(appointmentId, Enums.AppointmentStatus.CONFIRMED, state.currentUser);
    if (!res.ok) {
      toast(res.error);
      if (res.busy) {
        await openRejectModal(appointmentId, 'Employee schedule conflict at requested time.');
      }
      return;
    }
    await renderAllAdminViews();
    toast('Appointment ' + Utils.formatAppointmentRef(appointmentId) + ' confirmed. Customer notified.');
  }

  async function openRejectModal(appointmentId, presetReason) {
    const appt = await AppointmentService.getAppointmentById(appointmentId);
    if (!appt) return;
    openModal(
      '<div class="modal-head">' +
      '  <h3>Reject appointment</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:12px;margin:-4px 0 14px">' +
      '  Rejecting <strong>' + Utils.formatAppointmentRef(appt.appointment_id) + '</strong> for ' +
      Utils.escapeHtml(appt.customer ? appt.customer.full_name : 'Customer') +
      ' (' + Utils.formatDateTime(appt.start_at) + '). Provide a reason to notify the customer.' +
      '</p>' +
      '<div class="field">' +
      '  <label for="rejectReasonInput">REJECTION REASON *</label>' +
      '  <textarea id="rejectReasonInput" placeholder="e.g. Requested employee is unavailable at this time">' +
      Utils.escapeHtml(presetReason || '') +
      '</textarea>' +
      '</div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-danger" id="submitRejectBtn" data-appointment-id="' + appt.appointment_id + '">Reject appointment</button>' +
      '</div>'
    );
  }

  async function openStaffCancelModal(appointmentId) {
    const appt = await AppointmentService.getAppointmentById(appointmentId);
    if (!appt) return;
    openModal(
      '<div class="modal-head">' +
      '  <h3>Cancel appointment</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:12px;margin:-4px 0 14px">' +
      '  Cancel <strong>' + Utils.formatAppointmentRef(appt.appointment_id) + '</strong> (' +
      Utils.escapeHtml(appt.customer ? appt.customer.full_name : 'Customer') + ' · ' +
      Utils.formatDateTime(appt.start_at) + ').' +
      '</p>' +
      '<div class="field">' +
      '  <label for="staffCancelReasonInput">CANCELLATION REASON *</label>' +
      '  <textarea id="staffCancelReasonInput" placeholder="Enter reason for cancellation..."></textarea>' +
      '</div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Keep appointment</button>' +
      '  <button type="button" class="btn btn-danger" id="submitStaffCancelBtn" data-appointment-id="' + appt.appointment_id + '">Confirm cancel</button>' +
      '</div>'
    );
  }

  async function openHistoryModal(appointmentId) {
    const [appt, historyResult] = await Promise.all([
      AppointmentService.getAppointmentById(appointmentId),
      AppointmentService.getStatusHistory(appointmentId)
    ]);
    const history = asArray(historyResult);
    if (!appt) return;

    const timelineHtml = history.length
      ? history
          .map(function (h) {
            return (
              '<div class="timeline-item">' +
              '  <strong>' + (h.old_status ? h.old_status + ' → ' : '') + h.new_status + '</strong>' +
              '  <div>' + Utils.escapeHtml(h.remark || '—') + '</div>' +
              '  <small>' + Utils.formatDateTime(h.changed_at) + ' · By ' + Utils.escapeHtml(h.changed_by_name) + '</small>' +
              '</div>'
            );
          })
          .join('')
      : '<div class="empty-state">No status history recorded.</div>';

    openModal(
      '<div class="modal-head">' +
      '  <h3>Appointment ' + Utils.formatAppointmentRef(appt.appointment_id) + '</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<div class="field-grid" style="font-size:12px">' +
      '  <div><span class="muted">Customer:</span><br/><strong>' + Utils.escapeHtml(appt.customer ? appt.customer.full_name : '—') + '</strong></div>' +
      '  <div><span class="muted">Status:</span><br/>' + statusBadge(appt.status) + '</div>' +
      '  <div><span class="muted">Mobile:</span><br/>' + Utils.escapeHtml(appt.customer ? appt.customer.phone : '—') + '</div>' +
      '  <div><span class="muted">Source:</span><br/>' + Utils.formatSourceLabel(appt.source) + '</div>' +
      '  <div><span class="muted">Email:</span><br/>' + Utils.escapeHtml(appt.customer && appt.customer.email ? appt.customer.email : '—') + '</div>' +
      '  <div><span class="muted">Facebook:</span><br/>' + Utils.escapeHtml(appt.customer && appt.customer.facebook_name ? appt.customer.facebook_name : '—') + '</div>' +
      '  <div><span class="muted">Service:</span><br/>' + appointmentServiceHtml(appt) + '</div>' +
      '  <div><span class="muted">Employee:</span><br/>' + Utils.escapeHtml(appt.employee ? appt.employee.full_name : '—') + '</div>' +
      '  <div class="field full"><span class="muted">Schedule:</span><strong>' + Utils.formatDateTime(appt.start_at) + ' – ' + Utils.formatTime(appt.end_at) + '</strong></div>' +
      (appointmentNotesText(appt.notes) ? '<div class="field full"><span class="muted">Notes:</span><span>' + Utils.escapeHtml(appointmentNotesText(appt.notes)) + '</span></div>' : '') +
      (appt.rejection_reason ? '<div class="field full"><span class="muted">Rejection reason:</span><span style="color:#a75b52">' + Utils.escapeHtml(appt.rejection_reason) + '</span></div>' : '') +
      (appt.cancel_reason ? '<div class="field full"><span class="muted">Cancellation reason:</span><span style="color:#a75b52">' + Utils.escapeHtml(appt.cancel_reason) + '</span></div>' : '') +
      '</div>' +
      '<div style="margin-top:16px"><div class="eyebrow">STATUS HISTORY</div><div class="timeline">' + timelineHtml + '</div></div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-primary" data-close-modal>Close</button></div>'
    );
  }

  /* --- Walk-in / Call / Facebook Booking Modal --- */
  async function openWalkinModal() {
    const [activeServicesResult, activeEmployeesResult] = await Promise.all([
      CatalogService.getServices(true),
      CatalogService.getEmployees(true)
    ]);
    const activeServices = asArray(activeServicesResult).filter((service) => service.category !== 'Add-ons');
    const addOnServices = asArray(activeServicesResult).filter((service) => service.category === 'Add-ons');
    const activeEmployees = asArray(activeEmployeesResult);
    state.walkinSelectedTime = '';

    if (!activeServices.length || !activeEmployees.length) {
      openModal(
        '<div class="modal-head">' +
        '  <h3>Record an appointment</h3>' +
        '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
        '</div>' +
        '<div class="notice error">Add at least one active <strong>service</strong>, one active <strong>employee</strong> assigned to that service, and a weekly <strong>schedule</strong> under <strong>Services &amp; staff</strong> before recording appointments.</div>' +
        '<div class="modal-actions">' +
        '  <button type="button" class="btn btn-secondary" data-close-modal>Close</button>' +
        '  <button type="button" class="btn btn-primary" id="goToCatalogFromModal">Open Services &amp; staff</button>' +
        '</div>'
      );
      return;
    }

    openModal(
      '<div class="modal-head">' +
      '  <h3>Record an appointment</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:11px;margin:-4px 0 14px">Record walk-in, phone call, or Facebook bookings with live employee availability verification.</p>' +
      '<div class="field-grid">' +
      '  <div class="field">' +
      '    <label for="wName">CUSTOMER FULL NAME *</label>' +
      '    <input id="wName" placeholder="Customer full name" maxlength="100" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wPhone">MOBILE NUMBER *</label>' +
      '    <input id="wPhone" placeholder="09XX XXX XXXX" maxlength="20" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wEmail">EMAIL <span class="muted">(optional)</span></label>' +
      '    <input id="wEmail" type="email" placeholder="customer@example.com" maxlength="150" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wFacebook">FACEBOOK NAME <span class="muted">(optional)</span></label>' +
      '    <input id="wFacebook" placeholder="Facebook profile name" maxlength="100" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wSource">BOOKING SOURCE</label>' +
      '    <select id="wSource">' +
      '      <option value="WALK_IN">Walk-in</option>' +
      '      <option value="CALL">Call</option>' +
      '      <option value="FACEBOOK">Facebook</option>' +
      '    </select>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wStatus">INITIAL STATUS</label>' +
      '    <select id="wStatus">' +
      '      <option value="CONFIRMED">Confirmed</option>' +
      '      <option value="PENDING">Pending</option>' +
      '    </select>' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label for="wService">SERVICE *</label>' +
      '    <select id="wService">' +
      activeServices
        .map((s) => '<option value="' + s.service_id + '" data-name="' + Utils.escapeHtml(s.service_name) + '" data-category="' + Utils.escapeHtml(s.category || '') + '" data-price="' + Number(s.price) + '">' + Utils.escapeHtml(s.service_name) + ' (' + s.duration_minutes + ' min · ' + Utils.formatPrice(s.price) + ')</option>')
        .join('') +
      '    </select>' +
      '  </div>' +
      '  <div class="field full" id="wAddOnsField" style="display:none">' +
      '    <label>OPTIONAL ADD-ONS (NAIL CARE &amp; ENHANCEMENTS)</label>' +
      '    <div class="check-grid" id="wAddOnOptions">' +
      addOnServices.map((service) =>
        '<label class="check-pill">' +
        '<input type="checkbox" name="wAddOn" value="' + service.service_id + '" data-price="' + Number(service.price) + '" data-name="' + Utils.escapeHtml(service.service_name) + '" />' +
        '<span>' + Utils.escapeHtml(service.service_name) + ' · ' + Utils.formatPrice(service.price) + '</span>' +
        '</label>'
      ).join('') +
      '    </div>' +
      '  </div>' +
      '  <div class="field full">' +
      '    <div class="eyebrow">BOOKING SUMMARY</div>' +
      '    <div class="summary-line"><span>Service</span><strong id="wSummaryService">Not selected</strong></div>' +
      '    <div class="summary-line"><span>Add-ons</span><strong id="wSummaryAddOns">None</strong></div>' +
      '    <div class="summary-line"><span>Total price</span><strong id="wSummaryPrice">—</strong></div>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wEmployee">EMPLOYEE *</label>' +
      '    <select id="wEmployee"></select>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="wDate">DATE *</label>' +
      '    <input id="wDate" type="date" min="' + Utils.todayISO() + '" value="' + Utils.todayISO() + '" />' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label>AVAILABLE TIME SLOTS *</label>' +
      '    <div class="slot-grid" id="wSlotGrid"></div>' +
      '    <div class="hint" id="wSlotHint"></div>' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label for="wNotes">NOTES <span class="muted">(optional)</span></label>' +
      '    <textarea id="wNotes" placeholder="Additional appointment notes..."></textarea>' +
      '  </div>' +
      '</div>' +
      '<div id="wError"></div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-primary" id="saveWalkinBtn">Save appointment</button>' +
      '</div>'
    );

    await populateWalkinEmployees();
    updateWalkinAddOnVisibility();
    await renderWalkinSlots();
  }

  function updateWalkinAddOnVisibility() {
    const serviceSelect = document.getElementById('wService');
    const selectedOption = serviceSelect && serviceSelect.selectedOptions[0];
    const addOnField = document.getElementById('wAddOnsField');
    const canChooseAddOns = selectedOption &&
      ['Nail Care', 'Enhancements'].includes(selectedOption.dataset.category) &&
      document.querySelectorAll('input[name="wAddOn"]').length > 0;
    addOnField.style.display = canChooseAddOns ? '' : 'none';
    if (!canChooseAddOns) {
      document.querySelectorAll('input[name="wAddOn"]').forEach((input) => { input.checked = false; });
    }

    const selectedAddOns = canChooseAddOns
      ? Array.from(document.querySelectorAll('input[name="wAddOn"]:checked'))
      : [];
    const addOnPrice = selectedAddOns.reduce((total, input) => total + Number(input.dataset.price), 0);
    document.getElementById('wSummaryService').textContent = selectedOption
      ? selectedOption.dataset.name
      : 'Not selected';
    document.getElementById('wSummaryAddOns').textContent = selectedAddOns.length
      ? selectedAddOns.map((input) => input.dataset.name).join(', ')
      : 'None';
    document.getElementById('wSummaryPrice').textContent = selectedOption
      ? Utils.formatPrice(Number(selectedOption.dataset.price) + addOnPrice)
      : '—';
  }

  async function populateWalkinEmployees() {
    const svcId = document.getElementById('wService').value;
    const empSel = document.getElementById('wEmployee');
    const eligible = asArray(await CatalogService.getEmployeesForService(svcId, true));
    if (!eligible.length) {
      empSel.innerHTML = '<option value="">No active employee assigned to this service</option>';
      return;
    }
    empSel.innerHTML = eligible
      .map((e) => '<option value="' + e.employee_id + '">' + Utils.escapeHtml(e.full_name) + '</option>')
      .join('');
  }

  async function renderWalkinSlots() {
    const svcId = document.getElementById('wService').value;
    const empId = document.getElementById('wEmployee').value;
    const dateVal = document.getElementById('wDate').value;
    const grid = document.getElementById('wSlotGrid');
    const hint = document.getElementById('wSlotHint');
    state.walkinSelectedTime = '';

    if (!svcId || !empId || !dateVal) {
      grid.innerHTML = '<span class="hint" style="grid-column:1/-1">Select an eligible employee and date to view available slots.</span>';
      hint.textContent = '';
      return;
    }

    const res = await AvailabilityService.getAvailableSlots(
      svcId,
      dateVal,
      empId,
      null,
      { allowPastToday: true }
    );
    const slots = asArray(res && res.slots);
    if (!slots.length) {
      grid.innerHTML = '<span class="hint" style="grid-column:1/-1">' + Utils.escapeHtml(res.reason) + '</span>';
      hint.textContent = 'Choose another date or employee schedule.';
      return;
    }

    grid.innerHTML = slots
      .map((slot) =>
        '<button type="button" class="slot-btn" data-walkin-time="' +
        slot.time +
        '"' +
        (slot.available ? '' : ' disabled') +
        '>' +
        Utils.formatTime(slot.time) +
        '</button>'
      )
      .join('');
    hint.textContent = res.reason;
  }

  async function saveWalkinBooking() {
    const form = {
      full_name: document.getElementById('wName').value,
      phone: document.getElementById('wPhone').value,
      email: document.getElementById('wEmail').value,
      facebook_name: document.getElementById('wFacebook').value,
      source: document.getElementById('wSource').value,
      status: document.getElementById('wStatus').value,
      service_id: document.getElementById('wService').value,
      addon_service_ids: Array.from(document.querySelectorAll('input[name="wAddOn"]:checked'))
        .map((input) => Number(input.value)),
      employee_id: document.getElementById('wEmployee').value,
      date: document.getElementById('wDate').value,
      time: state.walkinSelectedTime,
      notes: document.getElementById('wNotes').value
    };

    const res = await BookingService.createStaffBooking(form, state.currentUser);
    if (!res.ok) {
      document.getElementById('wError').innerHTML =
        '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
      if (res.unavailable) await renderWalkinSlots();
      return;
    }

    closeModal();
    await renderAllAdminViews();
    toast('Appointment ' + Utils.formatAppointmentRef(res.appointment.appointment_id) + ' recorded.');
  }

  /* --- Edit Appointment Modal --- */
  async function openEditAppointmentModal(appointmentId) {
    const [appt, servicesResult] = await Promise.all([
      AppointmentService.getAppointmentById(appointmentId),
      CatalogService.getServices(true)
    ]);
    const services = asArray(servicesResult);
    if (!appt) return;
    state.editApptId = appt.appointment_id;
    state.editSelectedTime = Utils.getTimePart(appt.start_at);

    openModal(
      '<div class="modal-head">' +
      '  <h3>Edit ' + Utils.formatAppointmentRef(appt.appointment_id) + '</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<div class="field-grid">' +
      '  <div class="field full">' +
      '    <label for="eService">SERVICE</label>' +
      '    <select id="eService">' +
      services
        .map(
          (s) =>
            '<option value="' +
            s.service_id +
            '"' +
            (Number(s.service_id) === Number(appt.service_id) ? ' selected' : '') +
            '>' +
            Utils.escapeHtml(s.service_name) +
            ' (' +
            s.duration_minutes +
            ' min)</option>'
        )
        .join('') +
      '    </select>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="eEmployee">EMPLOYEE</label>' +
      '    <select id="eEmployee"></select>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="eDate">DATE</label>' +
      '    <input id="eDate" type="date" min="' + Utils.todayISO() + '" value="' + Utils.getDatePart(appt.start_at) + '" />' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label>AVAILABLE TIME SLOTS</label>' +
      '    <div class="slot-grid" id="eSlotGrid"></div>' +
      '    <div class="hint" id="eSlotHint"></div>' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label for="eNotes">NOTES</label>' +
      '    <textarea id="eNotes">' + Utils.escapeHtml(appt.notes || '') + '</textarea>' +
      '  </div>' +
      '</div>' +
      '<div id="eError"></div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-primary" id="saveEditApptBtn">Save changes</button>' +
      '</div>'
    );

    await populateEditEmployees(appt.employee_id);
    await renderEditSlots(Utils.getTimePart(appt.start_at));
  }

  async function populateEditEmployees(preferredEmpId) {
    const svcId = document.getElementById('eService').value;
    const empSel = document.getElementById('eEmployee');
    const eligible = asArray(await CatalogService.getEmployeesForService(svcId, true));
    if (!eligible.length) {
      empSel.innerHTML = '<option value="">No active employee assigned</option>';
      return;
    }
    empSel.innerHTML = eligible
      .map(
        (e) =>
          '<option value="' +
          e.employee_id +
          '"' +
          (Number(e.employee_id) === Number(preferredEmpId) ? ' selected' : '') +
          '>' +
          Utils.escapeHtml(e.full_name) +
          '</option>'
      )
      .join('');
  }

  async function renderEditSlots(preselectTime) {
    const svcId = document.getElementById('eService').value;
    const empId = document.getElementById('eEmployee').value;
    const dateVal = document.getElementById('eDate').value;
    const grid = document.getElementById('eSlotGrid');
    const hint = document.getElementById('eSlotHint');
    state.editSelectedTime = '';

    if (!svcId || !empId || !dateVal) {
      grid.innerHTML = '<span class="hint" style="grid-column:1/-1">Select employee and date.</span>';
      hint.textContent = '';
      return;
    }

    const res = await AvailabilityService.getAvailableSlots(
      svcId,
      dateVal,
      empId,
      state.editApptId,
      { allowPastToday: true }
    );
    const slots = asArray(res && res.slots);
    if (!slots.length) {
      grid.innerHTML = '<span class="hint" style="grid-column:1/-1">' + Utils.escapeHtml(res.reason) + '</span>';
      hint.textContent = '';
      return;
    }

    grid.innerHTML = slots
      .map((slot) => {
        const selected = preselectTime && slot.time === preselectTime && slot.available;
        if (selected) state.editSelectedTime = slot.time;
        return (
          '<button type="button" class="slot-btn' +
          (selected ? ' selected' : '') +
          '" data-edit-time="' +
          slot.time +
          '"' +
          (slot.available ? '' : ' disabled') +
          '>' +
          Utils.formatTime(slot.time) +
          '</button>'
        );
      })
      .join('');
    hint.textContent = res.reason;
  }

  async function saveEditAppointment() {
    if (!state.editSelectedTime) {
      document.getElementById('eError').innerHTML =
        '<div class="notice error">Please select an available time slot.</div>';
      return;
    }
    const res = await AppointmentService.updateAppointment(
      state.editApptId,
      {
        service_id: document.getElementById('eService').value,
        employee_id: document.getElementById('eEmployee').value,
        date: document.getElementById('eDate').value,
        time: state.editSelectedTime,
        notes: document.getElementById('eNotes').value
      },
      state.currentUser
    );
    if (!res.ok) {
      document.getElementById('eError').innerHTML =
        '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
      return;
    }
    closeModal();
    await renderAllAdminViews();
    toast('Appointment updated.');
  }

  /* =========================================================================
   * Reschedule Requests Queue (RescheduleService)
   * ========================================================================= */
  async function renderRescheduleRequests() {
    const filter = document.getElementById('rescheduleStatusFilter').value;
    const list = asArray(await RescheduleService.listRequests(filter));
    const container = document.getElementById('rescheduleList');

    if (!list.length) {
      container.innerHTML =
        '<div class="empty-state"><strong>No reschedule requests.</strong>Customer reschedule requests will appear here for staff review.</div>';
      return;
    }

    container.innerHTML = list
      .map(function (req) {
        const a = req.appointment;
        const availNote =
          req.status === Enums.RequestStatus.PENDING
            ? req.slot_available
              ? '<span class="availability-pill ok">✓ Requested slot is available</span>'
              : '<span class="availability-pill busy">✕ Requested slot is unavailable / conflict</span>'
            : '<small class="muted">Decided by ' +
              Utils.escapeHtml(req.decided_by_name || 'System') +
              (req.decided_at ? ' · ' + Utils.formatDateTime(req.decided_at) : '') +
              '</small>';

        const actions =
          req.status === Enums.RequestStatus.PENDING
            ? '<button type="button" class="btn btn-primary btn-small" data-resched-approve="' +
              req.request_id +
              '">Approve</button>' +
              '<button type="button" class="btn btn-danger btn-small" data-resched-reject="' +
              req.request_id +
              '">Reject</button>'
            : statusBadge(req.status);

        return (
          '<article class="request-card">' +
          '  <div>' +
          '    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
          '      <h4>' +
          (a ? Utils.formatAppointmentRef(a.appointment_id) : 'Appointment') +
          ' · ' +
          Utils.escapeHtml(a && a.customer ? a.customer.full_name : 'Unknown') +
          '      </h4>' +
          statusBadge(req.status) +
          '    </div>' +
          '    <div class="muted" style="font-size:11px">' +
          Utils.escapeHtml(a && a.service ? a.service.service_name : 'Service') +
          ' with ' +
          Utils.escapeHtml(a && a.employee ? a.employee.full_name : 'Employee') +
          '    </div>' +
          '    <div class="request-compare">' +
          '      <div class="slot-box"><small>Original schedule</small><strong>' +
          (a ? Utils.formatDateTime(a.start_at) : '—') +
          '</strong></div>' +
          '      <div class="slot-box requested"><small>Requested schedule</small><strong>' +
          Utils.formatDateTime(req.new_start_at) +
          '</strong></div>' +
          '    </div>' +
          availNote +
          '  </div>' +
          '  <div class="table-actions">' +
          actions +
          '  </div>' +
          '</article>'
        );
      })
      .join('');
  }

  /* =========================================================================
   * Customer Schedule History (StaffDashboard.viewCustomerHistory)
   * ========================================================================= */
  async function renderCustomersTable() {
    const q = (document.getElementById('customerSearch').value || '').trim().toLowerCase();
    const customers = asArray(await AppointmentService.listCustomersWithSummary());
    const list = customers.filter(function (c) {
      if (!q) return true;
      return [c.full_name, c.phone, c.email, c.facebook_name].join(' ').toLowerCase().includes(q);
    });

    const body = document.getElementById('customersTable');
    if (!list.length) {
      body.innerHTML =
        '<tr><td colspan="6"><div class="empty-state">No customer records yet.</div></td></tr>';
      return;
    }

    body.innerHTML = list
      .map(function (c) {
        return (
          '<tr>' +
          '  <td><strong>' + Utils.escapeHtml(displayName(c, 'Customer')) + '</strong></td>' +
          '  <td>' + Utils.escapeHtml(c.phone) + '</td>' +
          '  <td>' +
          (c.email ? Utils.escapeHtml(c.email) : '<span class="muted">No email</span>') +
          '<br/><span class="muted">' +
          (c.facebook_name ? 'FB: ' + Utils.escapeHtml(c.facebook_name) : 'No Facebook') +
          '</span></td>' +
          '  <td>' + c.upcoming_count + '</td>' +
          '  <td>' + c.total_appointments + '</td>' +
          '  <td><button type="button" class="btn btn-secondary btn-small" data-view-customer="' +
          c.customer_id +
          '">View history</button></td>' +
          '</tr>'
        );
      })
      .join('');
  }

  async function openCustomerHistoryModal(customerId) {
    const data = await AppointmentService.getCustomerByIdWithAppointments(customerId);
    if (!data) return;
    const upcoming = asArray(data.upcoming);
    const history = asArray(data.history);

    function rowList(items) {
      const rows = asArray(items);
      if (!rows.length) return '<div class="muted" style="font-size:11px;padding:8px 0">None</div>';
      return rows
        .map(
          (a) =>
            '<div class="manage-item">' +
            '  <div>' +
            '    <strong>' + Utils.formatAppointmentRef(a.appointment_id) + ' · ' + Utils.escapeHtml(a.service ? a.service.service_name : 'Service') + '</strong>' +
            '    <small>' + Utils.formatDateTime(a.start_at) + ' · ' + Utils.escapeHtml(a.employee ? a.employee.full_name : 'Employee') + ' · ' + Utils.formatSourceLabel(a.source) + '</small>' +
            '  </div>' +
            statusBadge(a.status) +
            '</div>'
        )
        .join('');
    }

    openModal(
      '<div class="modal-head">' +
      '  <h3>' + Utils.escapeHtml(displayName(data.customer, 'Customer')) + '</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:11px;margin:-4px 0 14px">' +
      Utils.escapeHtml(data.customer.phone) +
      (data.customer.email ? ' · ' + Utils.escapeHtml(data.customer.email) : '') +
      (data.customer.facebook_name ? ' · FB: ' + Utils.escapeHtml(data.customer.facebook_name) : '') +
      '</p>' +
      '<div class="eyebrow">UPCOMING APPOINTMENTS (' + upcoming.length + ')</div>' +
      rowList(upcoming) +
      '<div class="eyebrow" style="margin-top:16px">PAST &amp; CLOSED APPOINTMENTS (' + history.length + ')</div>' +
      rowList(history) +
      '<div class="modal-actions"><button type="button" class="btn btn-primary" data-close-modal>Close</button></div>'
    );
  }

  /* =========================================================================
   * Services, Employees, Schedules & Unavailability (CatalogService)
   * ========================================================================= */
  async function renderCatalog() {
    const [servicesResult, employeesResult, unavailsResult] = await Promise.all([
      CatalogService.getServices(false),
      CatalogService.getEmployees(false),
      CatalogService.getEmployeeUnavailabilities(null)
    ]);
    const services = asArray(servicesResult);
    const employees = asArray(employeesResult);
    const unavails = asArray(unavailsResult);
    const serviceAssignmentCounts = await Promise.all(
      services.map(async (service) =>
        (asArray(await CatalogService.getServiceEmployeeIds(service.service_id))?.length ?? 0)
      )
    );
    const employeeDetails = await Promise.all(
      employees.map(async (employee) => {
        const [serviceIdsResult, scheduleResult] = await Promise.all([
          CatalogService.getEmployeeServiceIds(employee.employee_id),
          CatalogService.getEmployeeSchedule(employee.employee_id)
        ]);
        return {
          employee,
          serviceIds: asArray(serviceIdsResult),
          schedule: asArray(scheduleResult)
        };
      })
    );
    const validEmployeeDetails = employeeDetails.filter((detail) => {
      if (detail && detail.employee) return true;
      console.error('Skipping employee details without an employee record.');
      return false;
    });
    const unavailabilityDetails = await Promise.all(
      unavails.map(async (unavailability) => ({
        unavailability,
        employee: await CatalogService.getEmployeeById(unavailability.employee_id)
      }))
    );

    const svcEl = document.getElementById('manageServices');
    if (!services.length) {
      svcEl.innerHTML =
        '<div class="empty-state"><strong>No services added yet.</strong>Click <strong>+ Add service</strong> to build the Beautanica menu.</div>';
    } else {
      svcEl.innerHTML = services
        .map(function (s, index) {
          const assignedCount = serviceAssignmentCounts[index];
          return (
            '<div class="manage-item">' +
            '  <div>' +
            '    <strong>' + Utils.escapeHtml(s.service_name) + (s.is_active ? '' : ' <span class="inactive-tag">(inactive)</span>') + '</strong>' +
            '    <small>' + Utils.escapeHtml(s.category || 'Nail Care') + ' · ' + Utils.formatPrice(s.price) + ' · ' + assignedCount + ' assigned staff</small>' +
            (s.description ? '<small>' + Utils.escapeHtml(s.description) + '</small>' : '') +
            '  </div>' +
            '  <div class="table-actions">' +
            '    <button type="button" class="btn btn-secondary btn-small" data-edit-service="' + s.service_id + '">Edit</button>' +
            '    <button type="button" class="btn ' + (s.is_active ? 'btn-danger' : 'btn-primary') + ' btn-small" data-toggle-service="' + s.service_id + '">' + (s.is_active ? 'Deactivate' : 'Activate') + '</button>' +
            '  </div>' +
            '</div>'
          );
        })
        .join('');
    }

    const empEl = document.getElementById('manageEmployees');
    if (!validEmployeeDetails.length) {
      empEl.innerHTML =
        '<div class="empty-state"><strong>No employees added yet.</strong>Click <strong>+ Add employee</strong> to register salon staff and set their schedules.</div>';
    } else {
      empEl.innerHTML = validEmployeeDetails
        .map(function (detail) {
          const e = detail.employee;
          const svcIds = detail.serviceIds;
          const sched = detail.schedule;
          const daysLabel = (sched?.length ?? 0)
            ? sched.map((r) => DAY_NAMES[r.day_of_week].slice(0, 3) + ' ' + Utils.formatTime(r.start_time) + '–' + Utils.formatTime(r.end_time)).join(', ')
            : 'No weekly schedule set yet';
          return (
            '<div class="manage-item">' +
            '  <div>' +
            '    <strong>' + Utils.escapeHtml(displayName(e, 'Employee')) + (e.is_active ? '' : ' <span class="inactive-tag">(inactive)</span>') + '</strong>' +
            '    <small>' + (e.phone ? Utils.escapeHtml(e.phone) + ' · ' : '') + (svcIds?.length ?? 0) + ' service(s) assigned</small>' +
            '    <small>' + Utils.escapeHtml(daysLabel) + '</small>' +
            '  </div>' +
            '  <div class="table-actions">' +
            '    <button type="button" class="btn btn-secondary btn-small" data-edit-emp="' + e.employee_id + '">Edit</button>' +
            '    <button type="button" class="btn btn-secondary btn-small" data-sched-emp="' + e.employee_id + '">Schedule</button>' +
            '    <button type="button" class="btn btn-secondary btn-small" data-unavail-emp="' + e.employee_id + '">Time off</button>' +
            '    <button type="button" class="btn ' + (e.is_active ? 'btn-danger' : 'btn-primary') + ' btn-small" data-toggle-emp="' + e.employee_id + '">' + (e.is_active ? 'Deactivate' : 'Activate') + '</button>' +
            '    <button type="button" class="btn btn-danger btn-small" data-delete-emp="' + e.employee_id + '" data-employee-name="' + Utils.escapeHtml(displayName(e, 'Employee')) + '">Remove</button>' +
            '  </div>' +
            '</div>'
          );
        })
        .join('');
    }

    const unavailEl = document.getElementById('manageUnavailabilities');
    if (!unavails.length) {
      unavailEl.innerHTML = '<div class="empty-state">No employee unavailability blocks scheduled.</div>';
    } else {
      unavailEl.innerHTML = unavails
        .map(function (detail) {
          const u = detail.unavailability;
          const emp = detail.employee;
          return (
            '<div class="manage-item">' +
            '  <div>' +
            '    <strong>' + Utils.escapeHtml(emp ? emp.full_name : 'Employee') + ' · ' + Utils.escapeHtml(u.reason) + '</strong>' +
            '    <small>' + Utils.formatDateTime(u.start_at) + ' → ' + Utils.formatDateTime(u.end_at) + '</small>' +
            '  </div>' +
            '  <button type="button" class="btn btn-danger btn-small" data-remove-unavail="' + u.unavailability_id + '">Remove</button>' +
            '</div>'
          );
        })
        .join('');
    }
  }

  /* --- Service Modal --- */
  async function openServiceModal(serviceId) {
    const [svc, allEmployeesResult] = await Promise.all([
      serviceId ? CatalogService.getServiceById(serviceId) : Promise.resolve(null),
      CatalogService.getEmployees(false)
    ]);
    const allEmployees = asArray(allEmployeesResult);
    const assignedIds = svc
      ? new Set(asArray(await CatalogService.getServiceEmployeeIds(svc.service_id)))
      : new Set();

    const empChecks = allEmployees.length
      ? allEmployees
          .map(
            (e) =>
              '<label class="check-pill">' +
              '  <input type="checkbox" name="svcEmp" value="' + e.employee_id + '"' + (assignedIds.has(Number(e.employee_id)) ? ' checked' : '') + ' />' +
              '  <span>' + Utils.escapeHtml(e.full_name) + '</span>' +
              '</label>'
          )
          .join('')
      : '<span class="hint">No employees registered yet. You can assign them after adding employees.</span>';
    const selectedCategory = svc ? svc.category || 'Nail Care' : 'Nail Care';
    const categoryOptions = SERVICE_CATEGORIES.map(function (category) {
      return '<option value="' + Utils.escapeHtml(category) + '"' +
        (category === selectedCategory ? ' selected' : '') + '>' +
        Utils.escapeHtml(category) + '</option>';
    }).join('');

    openModal(
      '<div class="modal-head">' +
      '  <h3>' + (svc ? 'Edit service' : 'Add service') + '</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<div class="field-grid">' +
      '  <div class="field full">' +
      '    <label for="mServiceName">SERVICE NAME *</label>' +
      '    <input id="mServiceName" maxlength="100" value="' + Utils.escapeHtml(svc ? svc.service_name : '') + '" placeholder="e.g. Hair Care &amp; Styling" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="mServiceCategory">CATEGORY *</label>' +
      '    <select id="mServiceCategory" required>' + categoryOptions + '</select>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="mServicePrice">PRICE (PHP) *</label>' +
      '    <input id="mServicePrice" type="number" min="0" step="0.01" value="' + (svc ? svc.price : '0') + '" />' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label for="mServiceDesc">DESCRIPTION</label>' +
      '    <textarea id="mServiceDesc" placeholder="Describe the service for customers...">' + Utils.escapeHtml(svc ? svc.description : '') + '</textarea>' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label>ASSIGNED EMPLOYEES (can perform this service)</label>' +
      '    <div class="check-grid">' + empChecks + '</div>' +
      '  </div>' +
      '</div>' +
      '<div id="mServiceError"></div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-primary" id="saveServiceBtn" data-service-id="' + (svc ? svc.service_id : '') + '">Save service</button>' +
      '</div>'
    );
  }

  /* --- Employee Modal --- */
  async function openEmployeeModal(employeeId) {
    const [emp, allServicesResult] = await Promise.all([
      employeeId ? CatalogService.getEmployeeById(employeeId) : Promise.resolve(null),
      CatalogService.getServices(false)
    ]);
    const allServices = asArray(allServicesResult);
    const assignedIds = emp
      ? new Set(asArray(await CatalogService.getEmployeeServiceIds(emp.employee_id)))
      : new Set();

    const svcChecks = allServices.length
      ? allServices
          .map(
            (s) =>
              '<label class="check-pill">' +
              '  <input type="checkbox" name="empSvc" value="' + s.service_id + '"' + (assignedIds.has(Number(s.service_id)) ? ' checked' : '') + ' />' +
              '  <span>' + Utils.escapeHtml(s.service_name) + '</span>' +
              '</label>'
          )
          .join('')
      : '<span class="hint">No services added yet. You can assign services later.</span>';

    openModal(
      '<div class="modal-head">' +
      '  <h3>' + (emp ? 'Edit employee' : 'Add employee') + '</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<div class="field-grid">' +
      '  <div class="field full">' +
      '    <label for="mEmpName">FULL NAME *</label>' +
      '    <input id="mEmpName" maxlength="100" value="' + Utils.escapeHtml(emp ? emp.full_name : '') + '" placeholder="Employee full name" />' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label for="mEmpPhone">MOBILE NUMBER <span class="muted">(optional)</span></label>' +
      '    <input id="mEmpPhone" maxlength="20" value="' + Utils.escapeHtml(emp ? emp.phone : '') + '" placeholder="09XX XXX XXXX" />' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label>SERVICES THIS EMPLOYEE CAN PERFORM</label>' +
      '    <div class="check-grid">' + svcChecks + '</div>' +
      '  </div>' +
      '</div>' +
      (!emp ? '<p class="hint">New employees receive a default 09:00–18:00 schedule every day. Adjust their hours with Schedule.</p>' : '') +
      '<div id="mEmpError"></div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-primary" id="saveEmployeeBtn" data-employee-id="' + (emp ? emp.employee_id : '') + '">Save employee</button>' +
      '</div>'
    );
  }

  /* --- Weekly Schedule Modal (employee_schedule) --- */
  async function openScheduleModal(employeeId) {
    const [emp, existingResult] = await Promise.all([
      CatalogService.getEmployeeById(employeeId),
      CatalogService.getEmployeeSchedule(employeeId)
    ]);
    const existing = asArray(existingResult);
    if (!emp) return;
    const byDay = {};
    existing.forEach((r) => {
      byDay[Number(r.day_of_week)] = r;
    });

    const rowsHtml = DAY_NAMES.map(function (dayName, dow) {
      const row = byDay[dow];
      const enabled = Boolean(row);
      const start = row ? row.start_time : '09:00';
      const end = row ? row.end_time : '18:00';
      return (
        '<div class="schedule-day-row" data-dow="' + dow + '">' +
        '  <label><input type="checkbox" class="sched-toggle"' + (enabled ? ' checked' : '') + ' /> ' + dayName + '</label>' +
        '  <input type="time" class="sched-start" value="' + start + '"' + (enabled ? '' : ' disabled') + ' />' +
        '  <input type="time" class="sched-end" value="' + end + '"' + (enabled ? '' : ' disabled') + ' />' +
        '</div>'
      );
    }).join('');

    openModal(
      '<div class="modal-head">' +
      '  <h3>Weekly schedule · ' + Utils.escapeHtml(displayName(emp, 'Employee')) + '</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:11px;margin:-4px 0 12px">Check working days and set shift start and end times.</p>' +
      '<div class="schedule-day-list" id="scheduleDayList">' + rowsHtml + '</div>' +
      '<div id="mSchedError"></div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-primary" id="saveScheduleBtn" data-employee-id="' + emp.employee_id + '">Save schedule</button>' +
      '</div>'
    );
  }

  /* --- Employee Unavailability Modal (employee_unavailability) --- */
  async function openUnavailabilityModal(preselectEmployeeId) {
    const employees = asArray(await CatalogService.getEmployees(false));
    if (!employees.length) {
      toast('Add an employee first.');
      return;
    }

    const today = Utils.todayISO();
    openModal(
      '<div class="modal-head">' +
      '  <h3>Add unavailability block</h3>' +
      '  <button type="button" class="icon-btn" data-close-modal>×</button>' +
      '</div>' +
      '<p class="muted" style="font-size:11px;margin:-4px 0 14px">Block off leave, breaks, or time away so no appointments can be scheduled during this period.</p>' +
      '<div class="field-grid">' +
      '  <div class="field full">' +
      '    <label for="uEmployee">EMPLOYEE *</label>' +
      '    <select id="uEmployee">' +
      employees
        .map(
          (e) =>
            '<option value="' +
            e.employee_id +
            '"' +
            (Number(e.employee_id) === Number(preselectEmployeeId) ? ' selected' : '') +
            '>' +
            Utils.escapeHtml(e.full_name) +
            '</option>'
        )
        .join('') +
      '    </select>' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="uStartDate">START DATE *</label>' +
      '    <input id="uStartDate" type="date" min="' + today + '" value="' + today + '" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="uStartTime">START TIME *</label>' +
      '    <input id="uStartTime" type="time" value="09:00" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="uEndDate">END DATE *</label>' +
      '    <input id="uEndDate" type="date" min="' + today + '" value="' + today + '" />' +
      '  </div>' +
      '  <div class="field">' +
      '    <label for="uEndTime">END TIME *</label>' +
      '    <input id="uEndTime" type="time" value="18:00" />' +
      '  </div>' +
      '  <div class="field full">' +
      '    <label for="uReason">REASON</label>' +
      '    <input id="uReason" maxlength="255" placeholder="e.g. Personal leave, lunch break, training" />' +
      '  </div>' +
      '</div>' +
      '<div id="uError"></div>' +
      '<div class="modal-actions">' +
      '  <button type="button" class="btn btn-secondary" data-close-modal>Cancel</button>' +
      '  <button type="button" class="btn btn-primary" id="saveUnavailBtn">Save unavailability</button>' +
      '</div>'
    );
  }

  /* =========================================================================
   * Staff Notifications
   * ========================================================================= */
  async function renderStaffNotifications() {
    const list = asArray(await NotificationService.getStaffNotifications());
    const container = document.getElementById('staffNotificationsList');
    if (!list.length) {
      container.innerHTML =
        '<div class="empty-state"><strong>No staff notifications yet.</strong>New online bookings, cancellations, and reschedule requests will notify staff here.</div>';
      return;
    }

    container.innerHTML = list
      .map(function (n) {
        return (
          '<div class="notif-item ' + (n.is_read ? '' : 'unread') + '">' +
          '  <div>' +
          '    <p>' + Utils.escapeHtml(n.message) + '</p>' +
          '    <small>' + Utils.formatDateTime(n.created_at) + '</small>' +
          '  </div>' +
          (n.is_read
            ? '<span class="muted" style="font-size:10px">Read</span>'
            : '<button type="button" class="btn btn-secondary btn-small" data-staff-mark-notif="' + n.notification_id + '">Mark read</button>') +
          '</div>'
        );
      })
      .join('');
  }

  /* =========================================================================
   * User Accounts (ADMIN ONLY)
   * ========================================================================= */
  async function renderAccountsTable() {
    const res = await AuthService.listUsers();
    const body = document.getElementById('accountsTable');
    const adminAccounts = document.getElementById('adminAccountsList');
    if (!res.ok) {
      body.innerHTML = '<tr><td colspan="6"><div class="empty-state">' + Utils.escapeHtml(res.error) + '</div></td></tr>';
      adminAccounts.innerHTML = '<div class="empty-state">' + Utils.escapeHtml(res.error) + '</div>';
      return;
    }
    const users = asArray(res.users);
    const admins = users.filter((user) => user.role === Enums.UserRole.ADMIN);
    adminAccounts.innerHTML = admins.length
      ? admins.map(function (user) {
          return (
            '<div class="manage-item">' +
            '  <div><strong>' + Utils.escapeHtml(displayName(user, 'Staff')) + '</strong>' +
            '    <small>' + Utils.escapeHtml(user.username) + (user.is_active ? ' · Active' : ' · Inactive') + '</small></div>' +
            '  ' + (Number(user.user_id) === Number(state.currentUser.user_id) ? '<span class="muted">(you)</span>' : '') +
            '</div>'
          );
        }).join('')
      : '<div class="empty-state">No admin accounts found.</div>';
    body.innerHTML = users
      .map(function (u) {
        const isSelf = Number(u.user_id) === Number(state.currentUser.user_id);
        return (
          '<tr>' +
          '  <td><strong>' + Utils.escapeHtml(displayName(u, 'Staff')) + '</strong>' + (isSelf ? ' <span class="muted">(you)</span>' : '') + '</td>' +
          '  <td>' + Utils.escapeHtml(u.username) + '</td>' +
          '  <td>' + statusBadge(u.role === Enums.UserRole.ADMIN ? 'CONFIRMED' : 'PENDING').replace(/>[^<]+</, '>' + u.role + '<') + '</td>' +
          '  <td>' + (u.is_active ? '<span class="status confirmed">ACTIVE</span>' : '<span class="status rejected">INACTIVE</span>') + '</td>' +
          '  <td>' + Utils.formatDate(u.created_at) + '</td>' +
          '  <td>' +
          (isSelf
            ? '<span class="muted">—</span>'
            : '<button type="button" class="btn ' + (u.is_active ? 'btn-danger' : 'btn-primary') + ' btn-small" data-toggle-user="' + u.user_id + '">' + (u.is_active ? 'Deactivate' : 'Activate') + '</button>') +
          '  </td>' +
          '</tr>'
        );
      })
      .join('');
  }

  /* =========================================================================
   * Event Wiring
   * ========================================================================= */
  async function bindEvents() {
    // First-time Admin Setup Form
    document.getElementById('setupAdminForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const form = e.currentTarget;
      await withBusyButton(e.submitter || form.querySelector('button[type="submit"]'), async function () {
        const pw = document.getElementById('setupPassword').value;
        const confirmPw = document.getElementById('setupConfirmPassword').value;
        if (pw !== confirmPw) {
          document.getElementById('setupError').innerHTML =
            '<div class="notice error">Passwords do not match.</div>';
          return;
        }
        const res = await AuthService.setupInitialAdmin({
          full_name: document.getElementById('setupFullName').value,
          username: document.getElementById('setupUsername').value,
          password: pw
        });
        if (!res.ok) {
          document.getElementById('setupError').innerHTML =
            '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
          return;
        }
        document.getElementById('setupError').innerHTML = '';
        form.reset();
        await refreshAuthGate();
        toast('Administrator account created. Welcome, ' + displayName(res.user, 'Administrator') + '!');
      }, 'Creating account…');
    });

    // Staff Login Form
    document.getElementById('loginForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const form = e.currentTarget;
      await withBusyButton(e.submitter || form.querySelector('button[type="submit"]'), async function () {
        const res = await AuthService.login(
          document.getElementById('loginUsername').value,
          document.getElementById('loginPassword').value
        );
        if (!res.ok) {
          document.getElementById('loginError').innerHTML =
            '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
          return;
        }
        document.getElementById('loginError').innerHTML = '';
        form.reset();
        await refreshAuthGate();
        toast('Signed in as ' + displayName(res.user, 'Staff') + '.');
      }, 'Signing in…');
    });

    // Logout
    document.getElementById('logoutBtn').addEventListener('click', async function (e) {
      await withBusyButton(e.currentTarget, async function () {
        await AuthService.logout();
        await refreshAuthGate();
        toast('Signed out.');
      }, 'Signing out…');
    });

    // Filters
    document.getElementById('adminSearch').addEventListener('input', async function () {
      await runSafely(renderAppointmentsTable);
    });
    document.getElementById('statusFilter').addEventListener('change', async function () {
      await runSafely(renderAppointmentsTable);
    });
    document.getElementById('sourceFilter').addEventListener('change', async function () {
      await runSafely(renderAppointmentsTable);
    });
    document.getElementById('rescheduleStatusFilter').addEventListener('change', async function () {
      await runSafely(renderRescheduleRequests);
    });
    document.getElementById('customerSearch').addEventListener('input', async function () {
      await runSafely(renderCustomersTable);
    });

    // Direct buttons
    document.getElementById('addServiceBtn').addEventListener('click', async function () {
      await runSafely(() => openServiceModal(null));
    });
    document.getElementById('addEmployeeBtn').addEventListener('click', async function () {
      await runSafely(() => openEmployeeModal(null));
    });
    document.getElementById('addUnavailGlobalBtn').addEventListener('click', async function () {
      await runSafely(() => openUnavailabilityModal(null));
    });
    document.getElementById('teammateAccountForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const form = e.currentTarget;
      const submitButton = e.submitter || form.querySelector('button[type="submit"]');
      await withBusyButton(submitButton, async function () {
        const res = await AuthService.createUser({
          full_name: document.getElementById('teammateFullName').value,
          username: document.getElementById('teammateUsername').value,
          password: document.getElementById('teammatePassword').value,
          role: document.getElementById('teammateRole').value
        });
        if (!res.ok) {
          document.getElementById('teammateAccountError').innerHTML =
            '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
          return;
        }
        document.getElementById('teammateAccountError').innerHTML = '';
        form.reset();
        await renderAccountsTable();
        toast('Teammate account created.');
      }, 'Creating account…');
    });
    document.getElementById('markAllStaffNotifBtn').addEventListener('click', async function (e) {
      await withBusyButton(e.currentTarget, async function () {
        await NotificationService.markAllStaffRead();
        await renderAllAdminViews();
        toast('All staff notifications marked as read.');
      }, 'Saving…');
    });

    // Delegated Click Handling
    document.addEventListener('click', async function (e) {
      await runSafely(async function () {
      const navBtn = e.target.closest('#adminNav button[data-admin-view]');
      if (navBtn) {
        await showAdminView(navBtn.dataset.adminView);
        return;
      }

      const jumpBtn = e.target.closest('[data-jump-view]');
      if (jumpBtn) {
        await showAdminView(jumpBtn.dataset.jumpView);
        return;
      }

      const walkinBtn = e.target.closest('[data-open-walkin]');
      if (walkinBtn) {
        await withBusyButton(walkinBtn, openWalkinModal, 'Loading…');
        return;
      }

      if (e.target.closest('#goToCatalogFromModal')) {
        closeModal();
        await showAdminView('catalog');
        return;
      }

      // Appointment actions
      const confirmBtn = e.target.closest('[data-appt-confirm]');
      if (confirmBtn) {
        await withBusyButton(
          confirmBtn,
          () => handleConfirmAppointment(Number(confirmBtn.dataset.apptConfirm)),
          'Saving…'
        );
        return;
      }

      const rejectBtn = e.target.closest('[data-appt-reject]');
      if (rejectBtn) {
        await withBusyButton(
          rejectBtn,
          () => openRejectModal(Number(rejectBtn.dataset.apptReject), ''),
          'Loading…'
        );
        return;
      }

      const submitReject = e.target.closest('#submitRejectBtn');
      if (submitReject) {
        await withBusyButton(submitReject, async function () {
          const id = Number(submitReject.dataset.appointmentId);
          const reason = document.getElementById('rejectReasonInput').value;
          const res = await AppointmentService.review(
            id,
            Enums.AppointmentStatus.REJECTED,
            state.currentUser,
            reason
          );
          if (!res.ok) {
            toast(res.error);
            return;
          }
          closeModal();
          await renderAllAdminViews();
          toast('Appointment rejected. Customer notified.');
        }, 'Rejecting…');
        return;
      }

      const completeBtn = e.target.closest('[data-appt-complete]');
      if (completeBtn) {
        await withBusyButton(completeBtn, async function () {
          const res = await AppointmentService.markCompleted(
            Number(completeBtn.dataset.apptComplete),
            state.currentUser
          );
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Appointment marked as COMPLETED.');
        }, 'Saving…');
        return;
      }

      const cancelBtn = e.target.closest('[data-appt-cancel]');
      if (cancelBtn) {
        await withBusyButton(
          cancelBtn,
          () => openStaffCancelModal(Number(cancelBtn.dataset.apptCancel)),
          'Loading…'
        );
        return;
      }

      const submitCancel = e.target.closest('#submitStaffCancelBtn');
      if (submitCancel) {
        const id = Number(submitCancel.dataset.appointmentId);
        const reason = document.getElementById('staffCancelReasonInput').value.trim();
        if (!reason) {
          toast('Please enter a cancellation reason.');
          return;
        }
        await withBusyButton(submitCancel, async function () {
          const res = await AppointmentService.cancel(id, reason, state.currentUser);
          if (!res.ok) {
            toast(res.error);
            return;
          }
          closeModal();
          await renderAllAdminViews();
          toast('Appointment cancelled. Customer notified.');
        }, 'Cancelling…');
        return;
      }

      const editBtn = e.target.closest('[data-appt-edit]');
      if (editBtn) {
        await withBusyButton(
          editBtn,
          () => openEditAppointmentModal(Number(editBtn.dataset.apptEdit)),
          'Loading…'
        );
        return;
      }

      const historyBtn = e.target.closest('[data-appt-history]');
      if (historyBtn) {
        await withBusyButton(
          historyBtn,
          () => openHistoryModal(Number(historyBtn.dataset.apptHistory)),
          'Loading…'
        );
        return;
      }

      const deleteBtn = e.target.closest('[data-appt-delete]');
      if (deleteBtn) {
        const id = Number(deleteBtn.dataset.apptDelete);
        if (!window.confirm('Permanently delete appointment ' + Utils.formatAppointmentRef(id) + ' and its logs?')) {
          return;
        }
        await withBusyButton(deleteBtn, async function () {
          const res = await AppointmentService.deleteAppointment(id, state.currentUser);
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Appointment deleted.');
        }, 'Deleting…');
        return;
      }

      // Walk-in slot select & save
      const wSlot = e.target.closest('#wSlotGrid [data-walkin-time]');
      if (wSlot && !wSlot.disabled) {
        state.walkinSelectedTime = wSlot.dataset.walkinTime;
        document.querySelectorAll('#wSlotGrid .slot-btn').forEach((b) =>
          b.classList.toggle('selected', b.dataset.walkinTime === state.walkinSelectedTime)
        );
        return;
      }
      if (e.target.closest('#saveWalkinBtn')) {
        await withBusyButton(e.target.closest('#saveWalkinBtn'), saveWalkinBooking, 'Saving…');
        return;
      }

      // Edit appointment slot select & save
      const eSlot = e.target.closest('#eSlotGrid [data-edit-time]');
      if (eSlot && !eSlot.disabled) {
        state.editSelectedTime = eSlot.dataset.editTime;
        document.querySelectorAll('#eSlotGrid .slot-btn').forEach((b) =>
          b.classList.toggle('selected', b.dataset.editTime === state.editSelectedTime)
        );
        return;
      }
      if (e.target.closest('#saveEditApptBtn')) {
        await withBusyButton(e.target.closest('#saveEditApptBtn'), saveEditAppointment, 'Saving…');
        return;
      }

      // Reschedule approve / reject
      const approveResched = e.target.closest('[data-resched-approve]');
      if (approveResched) {
        await withBusyButton(approveResched, async function () {
          const res = await RescheduleService.decide(
            Number(approveResched.dataset.reschedApprove),
            true,
            state.currentUser
          );
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Reschedule approved and appointment updated.');
        }, 'Saving…');
        return;
      }

      const rejectResched = e.target.closest('[data-resched-reject]');
      if (rejectResched) {
        await withBusyButton(rejectResched, async function () {
          const res = await RescheduleService.decide(
            Number(rejectResched.dataset.reschedReject),
            false,
            state.currentUser
          );
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Reschedule rejected. Original schedule retained.');
        }, 'Saving…');
        return;
      }

      // Customer history modal
      const viewCust = e.target.closest('[data-view-customer]');
      if (viewCust) {
        await withBusyButton(
          viewCust,
          () => openCustomerHistoryModal(Number(viewCust.dataset.viewCustomer)),
          'Loading…'
        );
        return;
      }

      // Service catalog actions
      const editSvc = e.target.closest('[data-edit-service]');
      if (editSvc) {
        await withBusyButton(
          editSvc,
          () => openServiceModal(Number(editSvc.dataset.editService)),
          'Loading…'
        );
        return;
      }
      const toggleSvc = e.target.closest('[data-toggle-service]');
      if (toggleSvc) {
        await withBusyButton(toggleSvc, async function () {
          const res = await CatalogService.toggleServiceActive(Number(toggleSvc.dataset.toggleService));
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Service status updated.');
        }, 'Saving…');
        return;
      }
      const saveSvc = e.target.closest('#saveServiceBtn');
      if (saveSvc) {
        await withBusyButton(saveSvc, async function () {
          const sid = saveSvc.dataset.serviceId ? Number(saveSvc.dataset.serviceId) : null;
          const empIds = Array.from(document.querySelectorAll('input[name="svcEmp"]:checked'))
            .map((i) => Number(i.value));
          const payload = {
            service_name: document.getElementById('mServiceName').value,
            category: document.getElementById('mServiceCategory').value,
            price: document.getElementById('mServicePrice').value,
            description: document.getElementById('mServiceDesc').value
          };
          const res = sid
            ? await CatalogService.updateService(sid, payload, empIds)
            : await CatalogService.addService(payload, empIds);
          if (!res.ok) {
            document.getElementById('mServiceError').innerHTML =
              '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
            return;
          }
          closeModal();
          await renderAllAdminViews();
          toast('Service saved.');
        }, 'Saving…');
        return;
      }

      // Employee actions
      const editEmp = e.target.closest('[data-edit-emp]');
      if (editEmp) {
        await withBusyButton(
          editEmp,
          () => openEmployeeModal(Number(editEmp.dataset.editEmp)),
          'Loading…'
        );
        return;
      }
      const schedEmp = e.target.closest('[data-sched-emp]');
      if (schedEmp) {
        await withBusyButton(
          schedEmp,
          () => openScheduleModal(Number(schedEmp.dataset.schedEmp)),
          'Loading…'
        );
        return;
      }
      const unavailEmp = e.target.closest('[data-unavail-emp]');
      if (unavailEmp) {
        await withBusyButton(
          unavailEmp,
          () => openUnavailabilityModal(Number(unavailEmp.dataset.unavailEmp)),
          'Loading…'
        );
        return;
      }
      const toggleEmp = e.target.closest('[data-toggle-emp]');
      if (toggleEmp) {
        await withBusyButton(toggleEmp, async function () {
          const res = await CatalogService.toggleEmployeeActive(Number(toggleEmp.dataset.toggleEmp));
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Employee status updated.');
        }, 'Saving…');
        return;
      }
      const deleteEmp = e.target.closest('[data-delete-emp]');
      if (deleteEmp) {
        const employeeName = deleteEmp.dataset.employeeName || 'this employee';
        if (!window.confirm('Permanently remove ' + employeeName + '? Employees with appointment history cannot be removed; deactivate them instead.')) {
          return;
        }
        await withBusyButton(deleteEmp, async function () {
          const res = await CatalogService.deleteEmployee(Number(deleteEmp.dataset.deleteEmp));
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Employee removed.');
        }, 'Removing…');
        return;
      }
      const saveEmp = e.target.closest('#saveEmployeeBtn');
      if (saveEmp) {
        await withBusyButton(saveEmp, async function () {
          const eid = saveEmp.dataset.employeeId ? Number(saveEmp.dataset.employeeId) : null;
          const svcIds = Array.from(document.querySelectorAll('input[name="empSvc"]:checked'))
            .map((i) => Number(i.value));
          const payload = {
            full_name: document.getElementById('mEmpName').value,
            phone: document.getElementById('mEmpPhone').value
          };
          const res = eid
            ? await CatalogService.updateEmployee(eid, payload, svcIds)
            : await CatalogService.addEmployee(payload, svcIds);
          if (!res.ok) {
            document.getElementById('mEmpError').innerHTML =
              '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
            return;
          }
          closeModal();
          await renderAllAdminViews();
          toast(eid ? 'Employee updated.' : 'Employee added with a default weekly schedule.');
        }, 'Saving…');
        return;
      }

      // Save Weekly Schedule
      const saveSched = e.target.closest('#saveScheduleBtn');
      if (saveSched) {
        await withBusyButton(saveSched, async function () {
          const eid = Number(saveSched.dataset.employeeId);
          const rows = [];
          document.querySelectorAll('#scheduleDayList .schedule-day-row').forEach(function (rowEl) {
            const checked = rowEl.querySelector('.sched-toggle').checked;
            if (checked) {
              rows.push({
                day_of_week: Number(rowEl.dataset.dow),
                start_time: rowEl.querySelector('.sched-start').value,
                end_time: rowEl.querySelector('.sched-end').value
              });
            }
          });
          const res = await CatalogService.setEmployeeSchedule(eid, rows);
          if (!res.ok) {
            document.getElementById('mSchedError').innerHTML =
              '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
            return;
          }
          closeModal();
          await renderAllAdminViews();
          toast('Employee weekly schedule saved.');
        }, 'Saving…');
        return;
      }

      // Save / Remove Unavailability
      const saveUnavail = e.target.closest('#saveUnavailBtn');
      if (saveUnavail) {
        await withBusyButton(saveUnavail, async function () {
        const eid = Number(document.getElementById('uEmployee').value);
        const startAt = Utils.toLocalDateTimeISO(
          document.getElementById('uStartDate').value,
          document.getElementById('uStartTime').value
        );
        const endAt = Utils.toLocalDateTimeISO(
          document.getElementById('uEndDate').value,
          document.getElementById('uEndTime').value
        );
        const res = await CatalogService.addUnavailability(eid, {
          start_at: startAt,
          end_at: endAt,
          reason: document.getElementById('uReason').value
        });
        if (!res.ok) {
          document.getElementById('uError').innerHTML =
            '<div class="notice error">' + Utils.escapeHtml(res.error) + '</div>';
          return;
        }
        closeModal();
        await renderAllAdminViews();
        toast('Unavailability block saved.');
        }, 'Saving…');
        return;
      }

      const removeUnavail = e.target.closest('[data-remove-unavail]');
      if (removeUnavail) {
        await withBusyButton(removeUnavail, async function () {
          const res = await CatalogService.removeUnavailability(Number(removeUnavail.dataset.removeUnavail));
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('Unavailability block removed.');
        }, 'Removing…');
        return;
      }

      // Staff notifications
      const markStaffNotif = e.target.closest('[data-staff-mark-notif]');
      if (markStaffNotif) {
        await withBusyButton(markStaffNotif, async function () {
          await NotificationService.markRead(Number(markStaffNotif.dataset.staffMarkNotif));
          await renderAllAdminViews();
        }, 'Saving…');
        return;
      }

      const toggleUser = e.target.closest('[data-toggle-user]');
      if (toggleUser) {
        await withBusyButton(toggleUser, async function () {
          const res = await AuthService.toggleUserActive(Number(toggleUser.dataset.toggleUser));
          if (!res.ok) {
            toast(res.error);
            return;
          }
          await renderAllAdminViews();
          toast('User account status updated.');
        }, 'Saving…');
        return;
      }

      // Close modal
      if (e.target.closest('[data-close-modal]') || e.target.id === 'modalBackdrop') {
        closeModal();
      }
      });
    });

    // Delegated Change Events inside Modals
    document.getElementById('modalBackdrop').addEventListener('change', async function (e) {
      await runSafely(async function () {
      const target = e.target;
      if (!target) return;

      if (target.id === 'wService') {
        updateWalkinAddOnVisibility();
        await populateWalkinEmployees();
        await renderWalkinSlots();
        return;
      }
      if (target.name === 'wAddOn') {
        updateWalkinAddOnVisibility();
        return;
      }
      if (target.id === 'wEmployee' || target.id === 'wDate') {
        await renderWalkinSlots();
        return;
      }
      if (target.id === 'eService') {
        await populateEditEmployees(null);
        await renderEditSlots(null);
        return;
      }
      if (target.id === 'eEmployee' || target.id === 'eDate') {
        await renderEditSlots(null);
        return;
      }
      if (target.classList.contains('sched-toggle')) {
        const row = target.closest('.schedule-day-row');
        if (row) {
          row.querySelector('.sched-start').disabled = !target.checked;
          row.querySelector('.sched-end').disabled = !target.checked;
        }
      }
      });
    });

    state.realtimeChannel = window.supabaseClient
      .channel('admin-portal-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'appointment' }, async function () {
        await runSafely(renderAllAdminViews);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'reschedule_request' }, async function () {
        await runSafely(renderAllAdminViews);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notification' }, async function () {
        await runSafely(renderAllAdminViews);
      })
      .subscribe(function (status) {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('Admin portal Realtime subscription status:', status);
        }
      });
  }

  /* =========================================================================
   * Bootstrap
   * ========================================================================= */
  document.addEventListener('DOMContentLoaded', async function () {
    await runSafely(async function () {
      await bindEvents();
      await refreshAuthGate();
    });
  });
})();
