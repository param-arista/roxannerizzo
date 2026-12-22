/**
 * Contact form validation (sections/contact-feature.liquid).
 * Checks each field on blur and on submit, shows a message under the field,
 * and only lets the form post to Shopify once everything is valid.
 * Error texts come from the JSON block inside the form.
 *
 * Name, email, phone and message have their own rules. Any other field
 * (contact[Business name], a <select>, …) is checked only for being filled
 * in, and only when it has the `required` attribute. A booking date field
 * ([data-booking-date]) uses the check booking-form.js puts on it.
 */
(() => {
  const NAME_PATTERN = /^[\p{L}][\p{L}\s.'-]*$/u;
  const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const MESSAGE_MAX = 1000;
  const FORMS = '.contact-feature__form';

  const rules = {
    name(value, t) {
      if (!value) return t.nameRequired;
      if (value.length < 2 || !NAME_PATTERN.test(value)) return t.nameInvalid;
      return '';
    },
    email(value, t) {
      if (!value) return t.emailRequired;
      if (!EMAIL_PATTERN.test(value) || value.includes('..')) return t.emailInvalid;
      return '';
    },
    phone(value, t, field) {
      if (!value) return field.required ? t.phoneRequired || t.required || '' : ''; // optional unless required
      const digits = value.replace(/\D/g, '');
      if (!/^\+?[\d\s().-]+$/.test(value) || digits.length < 10 || digits.length > 15) return t.phoneInvalid;
      return '';
    },
    body(value, t) {
      if (value.length > MESSAGE_MAX) return t.messageTooLong;
      return '';
    },
  };

  // Every other required field: just has to be filled in
  const requiredRule = (value, t, field) => {
    if (value) return '';
    return field.dataset.errorRequired || t.required || t.nameRequired;
  };

  // contact[name] -> name, contact[Business name] -> Business name
  const keyOf = (field) => (field.name.match(/^contact\[([^\]]+)\]$/) || [])[1];
  // Booking date fields carry their own check (assets/booking-form.js)
  const bookingRule = (value, t, field) =>
    typeof field.validateBooking === 'function' ? field.validateBooking(value) : requiredRule(value, t, field);
  const ruleOf = (field) =>
    field.hasAttribute('data-booking-date')
      ? bookingRule
      : rules[keyOf(field)] || (field.required ? requiredRule : null);

  const init = (form) => {
    if (form.dataset.validateReady) return;
    form.dataset.validateReady = 'true';
    form.addEventListener('formdata', dropEmptyFields);

    let t = {};
    try {
      t = JSON.parse(form.querySelector('[data-contact-messages]').textContent);
    } catch (e) {
      return; // without messages, fall back to the browser's own validation
    }

    const summary = form.querySelector('[data-error-summary]');
    const submit = form.querySelector('[type="submit"]');
    const fields = [...form.querySelectorAll('input:not([type="hidden"]), textarea, select')].filter(ruleOf);

    const check = (field) => {
      const key = keyOf(field);
      const message = ruleOf(field)(field.value.trim(), t, field);
      const slot = form.querySelector(`[data-error-for="${CSS.escape(key)}"]`);
      field.classList.toggle('is-invalid', Boolean(message));
      if (message) field.setAttribute('aria-invalid', 'true');
      else field.removeAttribute('aria-invalid');
      if (slot) {
        slot.textContent = message;
        slot.hidden = !message;
      }
      return !message;
    };

    fields.forEach((field) => {
      // First check when the visitor leaves the field; after that, live
      field.addEventListener('blur', () => {
        if (field.value.trim() || field.dataset.touched) check(field);
        field.dataset.touched = 'true';
      });
      const recheck = () => {
        if (field.classList.contains('is-invalid')) {
          check(field);
          if (summary && !form.querySelector('.is-invalid')) summary.hidden = true;
        }
      };
      field.addEventListener('input', recheck);
      field.addEventListener('change', recheck); // <select>
    });

    // Capture phase + stopImmediatePropagation: Shopify's hCaptcha adds its
    // own submit listener to contact forms that always sends the form, so
    // an invalid form has to stop it from running at all.
    form.addEventListener(
      'submit',
      (event) => {
        const invalid = fields.filter((field) => !check(field));
        if (invalid.length) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (summary) {
            summary.textContent = t.summary;
            summary.hidden = false;
          }
          invalid[0].focus();
          return;
        }
        if (summary) summary.hidden = true;
        // Trim values and stop double submits
        fields.forEach((field) => {
          if (field.tagName !== 'SELECT') field.value = field.value.trim();
        });
        if (submit) {
          submit.disabled = true;
          submit.setAttribute('aria-busy', 'true');
          submit.dataset.label = submit.firstChild.textContent;
          submit.firstChild.textContent = t.sending + ' ';
        }
        // Let other scripts add their last fields (booking-form.js)
        form.dispatchEvent(new CustomEvent('contact:valid', { bubbles: true }));
      },
      true
    );
  };

  // Shopify's email lists every field it receives, blank ones too ("Phone:"
  // with nothing under it). Leave empty fields out of what is sent. Done on
  // the form data, not by disabling inputs, so the form stays editable if
  // the visitor closes the CAPTCHA and comes back.
  const dropEmptyFields = (event) => {
    const data = event.formData;
    const entries = [...data.entries()];
    const blank = ([key, value]) =>
      /^contact\[/.test(key) && key !== 'contact[email]' && typeof value === 'string' && !value.trim();
    if (!entries.some(blank)) return;
    new Set(entries.map(([key]) => key)).forEach((key) => data.delete(key));
    entries.filter((entry) => !blank(entry)).forEach(([key, value]) => data.append(key, value));
  };

  const initAll = () => document.querySelectorAll(FORMS).forEach(init);

  // Coming back to the page from the browser cache: re-enable the button
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    document.querySelectorAll(FORMS).forEach((form) => {
      const button = form.querySelector('[type="submit"][aria-busy]');
      if (!button) return;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      if (button.dataset.label) button.firstChild.textContent = button.dataset.label;
    });
  });

  document.addEventListener('shopify:section:load', initAll);
  initAll();
})();
