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

  const initAll = () => document.querySelectorAll('[data-booking-date]').forEach(init);
  document.addEventListener('shopify:section:load', initAll);
  initAll();
})();
