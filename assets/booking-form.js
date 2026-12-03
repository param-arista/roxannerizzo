/**
 * Booking form date rules (sections/booking-form.liquid).
 * Sets the date input's min / max from the visitor's own today, and gives
 * the field a `validateBooking(value)` that contact-form.js calls, so a
 * closed day gets a message under the field instead of being submitted:
 * notice period, how far ahead, closed weekdays, US federal holidays
 * (with observed Friday / Monday), optional extra days, other closed dates.
 * Once the form passes (contact-form.js's `contact:valid`), it adds
 * "Submitted on" and the date with its weekday for the admin email.
 */
(() => {
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.getMonth() === +m[2] - 1 ? d : null;
  };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const pretty = (d) => d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  // nth weekday of a month (n = -1: last)
  const nthWeekday = (year, month, weekday, n) => {
    if (n > 0) {
      const first = new Date(year, month, 1);
      return new Date(year, month, 1 + ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
    }
    const last = new Date(year, month + 1, 0);
    return new Date(year, month, last.getDate() - ((last.getDay() - weekday + 7) % 7));
  };

  // A Saturday holiday is observed on Friday, a Sunday one on Monday
  const observed = (d) => {
    if (d.getDay() === 6) return addDays(d, -1);
    if (d.getDay() === 0) return addDays(d, 1);
    return null;
  };

  const holidaysFor = (year, withExtra) => {
    const map = new Map();
    const add = (d, name, shift) => {
      map.set(iso(d), name);
      const alt = shift && observed(d);
      if (alt && !map.has(iso(alt))) map.set(iso(alt), `${name} (observed)`);
    };
    add(new Date(year, 0, 1), "New Year's Day", true);
    add(nthWeekday(year, 0, 1, 3), 'Martin Luther King Jr. Day');
    add(nthWeekday(year, 1, 1, 3), "Presidents' Day");
    add(nthWeekday(year, 4, 1, -1), 'Memorial Day');
    add(new Date(year, 5, 19), 'Juneteenth', true);
    add(new Date(year, 6, 4), 'Independence Day', true);
    add(nthWeekday(year, 8, 1, 1), 'Labor Day');
    add(nthWeekday(year, 9, 1, 2), 'Columbus Day');
    add(new Date(year, 10, 11), 'Veterans Day', true);
    const thanksgiving = nthWeekday(year, 10, 4, 4);
    add(thanksgiving, 'Thanksgiving');
    add(new Date(year, 11, 25), 'Christmas Day', true);
    if (withExtra) {
      add(addDays(thanksgiving, 1), 'the day after Thanksgiving');
      add(new Date(year, 11, 24), 'Christmas Eve');
      add(new Date(year, 11, 31), "New Year's Eve");
    }
    // Next year's New Year's Day on a Saturday is observed on 31 December
    const nextNewYear = new Date(year + 1, 0, 1);
    if (nextNewYear.getDay() === 6) map.set(`${year}-12-31`, "New Year's Day (observed)");
    return map;
  };

  const init = (field) => {
    if (field.dataset.bookingReady) return;
    field.dataset.bookingReady = 'true';

    const today = new Date();
    const minDays = parseInt(field.dataset.minDays, 10) || 0;
    const maxDays = parseInt(field.dataset.maxDays, 10) || 0;
    const min = addDays(today, minDays);
    const max = maxDays ? addDays(today, maxDays) : null;
    field.min = iso(min);
    if (max) field.max = iso(max);

    const closedDays = new Set(
      (field.dataset.closedDays || '')
        .split(',')
        .filter(Boolean)
        .map(Number)
    );
    const closedDates = new Set(
      (field.dataset.closedDates || '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    );
    const usHolidays = field.dataset.usHolidays === 'true';
    const usExtra = field.dataset.usExtraDays === 'true';
    const cache = new Map();
    const holidayName = (d) => {
      if (!usHolidays) return null;
      const year = d.getFullYear();
      if (!cache.has(year)) cache.set(year, holidaysFor(year, usExtra));
      return cache.get(year).get(iso(d)) || null;
    };

    field.validateBooking = (value) => {
      if (!value) return 'Please choose a date.';
      const d = parse(value);
      if (!d) return 'Please enter a valid date.';
      if (value < field.min) {
        return minDays > 0
          ? `Please choose a date from ${pretty(min)} onwards.`
          : 'Please choose today or a later date.';
      }
      if (field.max && value > field.max) return `We take bookings up to ${pretty(max)}.`;
      if (closedDays.has(d.getDay())) return `We're closed on ${DAY_NAMES[d.getDay()]}s — please choose another day.`;
      const holiday = holidayName(d);
      if (holiday) return `We're closed on ${holiday} — please choose another day.`;
      if (closedDates.has(value)) return "We're closed that day — please choose another day.";
      return '';
    };
  };

  // ---- Calendar: replaces the browser's date picker so closed days are
  // shown greyed out and can't be picked. The date input stays (visually
  // hidden) as the value contact-form.js checks and the form sends; without
  // this script the plain date input is used.
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const SHORT_DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const monthIndex = (d) => d.getFullYear() * 12 + d.getMonth();

  const calendar = (field) => {
    if (field.dataset.calendarReady || typeof field.validateBooking !== 'function') return;
    field.dataset.calendarReady = 'true';

    const id = field.id;
    const min = parse(field.min);
    const max = field.max ? parse(field.max) : null;
    const isOpenDay = (d) => !field.validateBooking(iso(d));

    // First day that can be booked: where the calendar opens
    let firstOpen = null;
    for (let d = min, i = 0; i < 400 && (!max || d <= max); d = addDays(d, 1), i++) {
      if (isOpenDay(d)) {
        firstOpen = d;
        break;
      }
    }

    const wrap = document.createElement('div');
    wrap.className = 'booking-cal';

    const button = document.createElement('button');
    button.type = 'button';
    button.id = `${id}-button`;
    button.className = 'field__input booking-cal__button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-describedby', field.getAttribute('aria-describedby') || '');
    const buttonText = document.createElement('span');
    button.appendChild(buttonText);
    button.insertAdjacentHTML(
      'beforeend',
      '<svg class="booking-cal__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>'
    );

    const panel = document.createElement('div');
    panel.className = 'booking-cal__panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Choose a date');
    panel.hidden = true;
    panel.innerHTML = `
      <div class="booking-cal__head">
        <button type="button" class="booking-cal__nav" data-step="-1" aria-label="Previous month">&#8249;</button>
        <p class="booking-cal__title" aria-live="polite"></p>
        <button type="button" class="booking-cal__nav" data-step="1" aria-label="Next month">&#8250;</button>
      </div>
      <table class="booking-cal__grid" role="grid">
        <thead><tr>${SHORT_DAYS.map((d, i) => `<th scope="col" abbr="${DAY_NAMES[i]}">${d}</th>`).join('')}</tr></thead>
        <tbody></tbody>
      </table>
      <p class="booking-cal__legend"><span class="booking-cal__swatch" aria-hidden="true"></span>Greyed-out days are closed</p>`;

    wrap.append(button, panel);
    field.insertAdjacentElement('afterend', wrap);
    field.classList.add('booking-cal__native');
    field.tabIndex = -1;
    field.setAttribute('aria-hidden', 'true');
    const label = field.form && field.form.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (label) label.htmlFor = button.id;

    const title = panel.querySelector('.booking-cal__title');
    const body = panel.querySelector('tbody');
    const prev = panel.querySelector('[data-step="-1"]');
    const next = panel.querySelector('[data-step="1"]');
    let view = startOfMonth(firstOpen || min);
    let focusDate = firstOpen || min;

    const showValue = () => {
      const d = parse(field.value);
      buttonText.textContent = d
        ? d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
        : 'Select a date';
      button.classList.toggle('is-empty', !d);
    };

    const render = () => {
      title.textContent = `${MONTHS[view.getMonth()]} ${view.getFullYear()}`;
      prev.disabled = monthIndex(view) <= monthIndex(min);
      next.disabled = Boolean(max) && monthIndex(view) >= monthIndex(max);
      const selected = field.value;
      const todayIso = iso(new Date());
      const lead = view.getDay();
      const days = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
      let html = '';
      for (let cell = 0; cell < Math.ceil((lead + days) / 7) * 7; cell++) {
        if (cell % 7 === 0) html += '<tr>';
        const day = cell - lead + 1;
        if (day < 1 || day > days) {
          html += '<td></td>';
        } else {
          const d = new Date(view.getFullYear(), view.getMonth(), day);
          const value = iso(d);
          const reason = field.validateBooking(value);
          const classes = ['booking-cal__day'];
          if (reason) classes.push('is-closed');
          if (value === selected) classes.push('is-selected');
          if (value === todayIso) classes.push('is-today');
          const name = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
          html += `<td><button type="button" class="${classes.join(' ')}" data-date="${value}" tabindex="${value === iso(focusDate) ? 0 : -1}"${reason ? ' aria-disabled="true"' : ''}${value === selected ? ' aria-selected="true"' : ''} aria-label="${name}${reason ? ', closed' : ''}"${reason ? ` title="${reason.replace(/"/g, '&quot;').replace(/ — .*$/, '')}"` : ''}>${day}</button></td>`;
        }
        if (cell % 7 === 6) html += '</tr>';
      }
      body.innerHTML = html;
    };

    const focusDay = () => {
      const target = body.querySelector(`[data-date="${iso(focusDate)}"]`);
      if (target) target.focus();
    };

    const onOutside = (event) => {
      if (!wrap.contains(event.target)) close(false);
    };

    const open = () => {
      const current = parse(field.value);
      focusDate = current || firstOpen || min;
      view = startOfMonth(focusDate);
      render();
      panel.hidden = false;
      button.setAttribute('aria-expanded', 'true');
      document.addEventListener('pointerdown', onOutside);
      focusDay();
    };

    function close(returnFocus = true) {
      if (panel.hidden) return;
      panel.hidden = true;
      button.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', onOutside);
      if (returnFocus) button.focus();
    }

    const choose = (value) => {
      field.value = value;
      showValue();
      // Let contact-form.js re-check the field
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new Event('change', { bubbles: true }));
      field.dispatchEvent(new Event('blur'));
      close();
    };

    const moveTo = (d) => {
      if (d < min || (max && d > max)) return;
      focusDate = d;
      if (monthIndex(d) !== monthIndex(view)) view = startOfMonth(d);
      render();
      focusDay();
    };

    button.addEventListener('click', () => (panel.hidden ? open() : close()));
    prev.addEventListener('click', () => {
      view = new Date(view.getFullYear(), view.getMonth() - 1, 1);
      render();
    });
    next.addEventListener('click', () => {
      view = new Date(view.getFullYear(), view.getMonth() + 1, 1);
      render();
    });
    body.addEventListener('click', (event) => {
      const day = event.target.closest('[data-date]');
      if (day && day.getAttribute('aria-disabled') !== 'true') choose(day.dataset.date);
    });
    panel.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
        return;
      }
      const day = event.target.closest('[data-date]');
      if (!day) return;
      const d = parse(day.dataset.date);
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
      if (event.key in steps) {
        event.preventDefault();
        moveTo(addDays(d, steps[event.key]));
      } else if (event.key === 'PageUp' || event.key === 'PageDown') {
        event.preventDefault();
        moveTo(new Date(d.getFullYear(), d.getMonth() + (event.key === 'PageUp' ? -1 : 1), d.getDate()));
      }
    });

    // contact-form.js focuses / marks the hidden input: pass it to the button
    field.addEventListener('focus', () => button.focus());
    new MutationObserver(() => {
      button.classList.toggle('is-invalid', field.classList.contains('is-invalid'));
      if (field.hasAttribute('aria-invalid')) button.setAttribute('aria-invalid', 'true');
      else button.removeAttribute('aria-invalid');
    }).observe(field, { attributes: true, attributeFilter: ['class', 'aria-invalid'] });

    showValue();
  };

  const hidden = (form, name, value, after) => {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    input.dataset.bookingAdded = 'true';
    if (after) after.insertAdjacentElement('afterend', input);
    else form.appendChild(input);
  };

  const restore = (form) => {
    form.querySelectorAll('[data-booking-added]').forEach((input) => input.remove());
    form.querySelectorAll('[data-booking-date][data-name]').forEach((field) => {
      field.name = field.dataset.name;
      delete field.dataset.name;
    });
  };

  // contact-form.js fires this once every field (the date included) has
  // passed: add what the email should show — the date with its weekday,
  // and when the request was sent (Shopify's own "New customer message on
  // …" line doesn't print the date).
  document.addEventListener('contact:valid', (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches('.booking-form__form')) return;
    const field = form.querySelector('[data-booking-date]');
    if (!field) return;

    restore(form);
    const d = parse(field.value.trim());
    if (d) {
      field.dataset.name = field.name;
      hidden(form, field.name, d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }), field);
      field.removeAttribute('name');
    }

    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' };
    let sent;
    try {
      sent = new Date().toLocaleString('en-US', { ...options, timeZone: field.dataset.timeZone || undefined });
    } catch (e) {
      sent = new Date().toLocaleString('en-US', options); // unknown zone: the visitor's own
    }
    hidden(form, 'contact[Submitted on]', sent);
  });

  // Back from the browser cache: put the date field back as it was
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) document.querySelectorAll('.booking-form__form').forEach(restore);
  });

  const initAll = () =>
    document.querySelectorAll('[data-booking-date]').forEach((field) => {
      init(field);
      calendar(field);
    });
  document.addEventListener('shopify:section:load', initAll);
  initAll();
})();
