/**
 * Product page behaviour (loaded by main-product and product-recommendations):
 *   <media-gallery>            thumbnails, arrows and active-slide tracking for
 *                              the scroll-snap slides (which swipe without JS)
 *   <variant-picker>           re-renders price / stock / button for the chosen
 *                              options via the Section Rendering API
 *   <product-recommendations>  loads "You may also like" when scrolled near
 */
(() => {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scrollBehavior = () => (reducedMotion.matches ? 'auto' : 'smooth');

  /* ---------- Gallery: slide background = the image's own edge colors ----------
   * Section setting "Match image background". Each edge of the photo is read
   * on its own (top, bottom, left, right). When the photo leaves space above
   * and below it, the top half of the slide takes the top edge's color and
   * the bottom half the bottom edge's; space at the sides uses left/right.
   * So a photo with a grey wall on top and a white floor below blends in at
   * both ends. Images from another domain can't be read (tainted canvas):
   * they keep the section's image background color. */
  const SAMPLE = 64; // the photo is scaled down to 64×64 before reading
  const STRIP = 2; // rows/columns read at each edge

  const readEdges = (img) => {
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE;
    canvas.height = SAMPLE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, SAMPLE, SAMPLE);
    const { data } = ctx.getImageData(0, 0, SAMPLE, SAMPLE); // throws if cross-origin

    // Median of each channel: a stray shadow or logo pixel doesn't skew it
    const median = (values) => {
      values.sort((a, b) => a - b);
      return values[Math.floor(values.length / 2)];
    };
    const colorOf = (inStrip) => {
      const r = [];
      const g = [];
      const b = [];
      for (let y = 0; y < SAMPLE; y += 1) {
        for (let x = 0; x < SAMPLE; x += 1) {
          if (!inStrip(x, y)) continue;
          const i = (y * SAMPLE + x) * 4;
          if (data[i + 3] < 200) continue; // transparent pixel
          r.push(data[i]);
          g.push(data[i + 1]);
          b.push(data[i + 2]);
        }
      }
      return r.length ? `rgb(${median(r)} ${median(g)} ${median(b)})` : null;
    };

    return {
      top: colorOf((x, y) => y < STRIP),
      bottom: colorOf((x, y) => y >= SAMPLE - STRIP),
      left: colorOf((x) => x < STRIP),
      right: colorOf((x) => x >= SAMPLE - STRIP),
    };
  };

  // Space above/below or at the sides? Depends on the photo's shape vs the frame's
  const paintSlide = (img) => {
    const slide = img.closest('.product__slide');
    const edges = img._edges;
    if (!slide || !edges || !img.clientWidth || !img.clientHeight) return;
    const photoRatio = img.naturalWidth / img.naturalHeight;
    const frameRatio = img.clientWidth / img.clientHeight;
    const [first, second, direction] =
      photoRatio > frameRatio
        ? [edges.top, edges.bottom, 'to bottom'] // wider photo: space above and below
        : [edges.left, edges.right, 'to right']; // taller photo: space at the sides
    if (!first || !second) return;
    slide.style.backgroundColor = first;
    // Hard split at 50%: the seam sits behind the photo, so it never shows
    slide.style.backgroundImage =
      first === second ? '' : `linear-gradient(${direction}, ${first} 50%, ${second} 50%)`;
  };

  const matchSlideBackgrounds = (gallery) => {
    if (!gallery.closest('[data-match-media-bg]')) return;
    const images = [...gallery.querySelectorAll('.product__slide img')];
    images.forEach((img) => {
      const read = () => {
        try {
          img._edges = readEdges(img);
          paintSlide(img);
        } catch (error) {
          // cross-origin image: keep the default background
        }
      };
      if (img.complete && img.naturalWidth) read();
      else img.addEventListener('load', read, { once: true });
    });
    // The frame changes shape with the window (desktop ↔ phone): repaint
    const track = gallery.querySelector('[data-gallery-track]');
    if (track && 'ResizeObserver' in window) {
      new ResizeObserver(() => images.forEach(paintSlide)).observe(track);
    }
  };

  /* ---------- <media-gallery> ---------- */
  if (!customElements.get('media-gallery')) {
    customElements.define(
      'media-gallery',
      class extends HTMLElement {
        connectedCallback() {
          this.track = this.querySelector('[data-gallery-track]');
          this.slides = [...this.track.children];
          this.thumbs = this.querySelector('[data-gallery-thumbs]');
          this.prev = this.querySelector('[data-gallery-prev]');
          this.next = this.querySelector('[data-gallery-next]');
          matchSlideBackgrounds(this);
          if (this.slides.length < 2) return;

          if (this.thumbs) {
            this.thumbs.hidden = false;
            this.thumbs.addEventListener('click', (event) => {
              const thumb = event.target.closest('[data-media-id]');
              if (thumb) this.show(thumb.dataset.mediaId);
            });
          }
          [this.prev, this.next].forEach((button, i) => {
            if (!button) return;
            button.hidden = false;
            button.addEventListener('click', () => this.go(i === 0 ? -1 : 1));
          });

          this.observer = new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                if (entry.isIntersecting) this.setActive(entry.target);
              });
            },
            { root: this.track, threshold: 0.6 }
          );
          this.slides.forEach((slide) => this.observer.observe(slide));
        }

        disconnectedCallback() {
          this.observer?.disconnect();
        }

        get activeIndex() {
          const index = this.slides.findIndex((slide) => slide.classList.contains('is-active'));
          return index < 0 ? 0 : index;
        }

        // The arrows wrap around (last -> first), so they are never disabled:
        // a disabled button keeps focus and NVDA reads it as "unavailable".
        go(direction) {
          const count = this.slides.length;
          const index = (this.activeIndex + direction + count) % count;
          this.scrollTo(this.slides[index]);
          this.announce(index);
        }

        show(mediaId, { announce = true } = {}) {
          const slide = this.slides.find((s) => s.dataset.mediaId === String(mediaId));
          if (!slide) return;
          this.scrollTo(slide);
          if (announce) this.announce(this.slides.indexOf(slide));
        }

        announce(index) {
          const status = this.querySelector('[data-gallery-status]');
          if (!status) return;
          const text = (status.dataset.template || '')
            .replace('[index]', index + 1)
            .replace('[count]', this.slides.length);
          // Clear first so the same text is read again
          status.textContent = '';
          requestAnimationFrame(() => {
            status.textContent = text;
          });
        }

        scrollTo(slide) {
          this.track.scrollTo({ left: slide.offsetLeft - this.track.offsetLeft, behavior: scrollBehavior() });
          this.setActive(slide);
        }

        setActive(slide) {
          this.slides.forEach((s) => {
            const active = s === slide;
            s.classList.toggle('is-active', active);
            if (!active) s.querySelector('video')?.pause();
          });
          this.thumbs?.querySelectorAll('[data-media-id]').forEach((thumb) => {
            const active = thumb.dataset.mediaId === slide.dataset.mediaId;
            if (active) {
              thumb.setAttribute('aria-current', 'true');
              thumb.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: scrollBehavior() });
            } else {
              thumb.removeAttribute('aria-current');
            }
          });
        }
      }
    );
  }

  /* ---------- <variant-picker> ---------- */
  if (!customElements.get('variant-picker')) {
    customElements.define(
      'variant-picker',
      class extends HTMLElement {
        connectedCallback() {
          this.addEventListener('change', (event) => {
            if (event.target.matches('.option__input')) this.onChange(event.target);
          });
        }

        // Read the new variant and price once the swap is done ("Light selected. $49.00").
        announceVariant(section) {
          const status = section.querySelector('[data-variant-status]');
          const price = section.querySelector('.product__price .price');
          if (!status || !price) return;
          const variant = [...this.querySelectorAll('.option__input:checked')].map((el) => el.value).join(' / ');
          // Join the text pieces with spaces ("Sale price $45.00 Regular price $50.00")
          const walker = document.createTreeWalker(price, NodeFilter.SHOW_TEXT, {
            acceptNode: (node) =>
              node.parentElement.closest('[aria-hidden="true"]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
          });
          const parts = [];
          while (walker.nextNode()) parts.push(walker.currentNode.textContent.trim());
          const priceText = parts.filter(Boolean).join(' ');
          status.textContent = '';
          requestAnimationFrame(() => {
            status.textContent = (status.dataset.template || '')
              .replace('[variant]', variant)
              .replace('[price]', priceText);
          });
        }

        async onChange(input) {
          const sectionId = this.dataset.sectionId;
          // .product, not [data-section-id]: this element carries that attribute too.
          const section = this.closest('.product');
          const optionValues = [...this.querySelectorAll('.option__input:checked')].map((el) => el.dataset.valueId);
          const focusedId = input.id;

          this.controller?.abort();
          this.controller = new AbortController();
          section.classList.add('is-loading');

          try {
            const url = `${this.dataset.productUrl}?option_values=${optionValues.join(',')}&section_id=${sectionId}`;
            const response = await fetch(url, { signal: this.controller.signal });
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');

            // Swap every dynamic piece (price, picker state, stock, SKU, add button) by id.
            section.querySelectorAll('[data-swap]').forEach((el) => {
              const fresh = doc.getElementById(el.id);
              if (fresh) el.replaceWith(fresh);
            });
            document.getElementById(focusedId)?.focus();

            const picker = section.querySelector('variant-picker');
            const variantId = picker?.dataset.variantId;
            const idInput = document.getElementById(`VariantId-${sectionId}`);
            if (idInput) idInput.value = variantId || '';

            // Quick view stays on the current page's URL.
            if (variantId && this.dataset.updateUrl !== 'false') {
              const params = new URLSearchParams(window.location.search);
              params.set('variant', variantId);
              window.history.replaceState({}, '', `${window.location.pathname}?${params}`);
            }
            if (picker?.dataset.variantMediaId) {
              section.querySelector('media-gallery')?.show(picker.dataset.variantMediaId, { announce: false });
            }
            this.announceVariant(section);
          } catch (error) {
            if (error.name !== 'AbortError') window.location.assign(`${this.dataset.productUrl}`);
          } finally {
            section.classList.remove('is-loading');
          }
        }
      }
    );
  }

  /* ---------- <sticky-buy-bar> ---------- */
  // Phones only (CSS hides it from 750px): shows while the main buy buttons
  // are scrolled above the viewport. Its button submits the main form.
  if (!customElements.get('sticky-buy-bar')) {
    customElements.define(
      'sticky-buy-bar',
      class extends HTMLElement {
        connectedCallback() {
          const section = this.closest('.product');
          this.target = section?.querySelector('product-form');
          if (!this.target) return;
          this.hidden = false;
          this.observer = new IntersectionObserver(([entry]) => {
            const passed = !entry.isIntersecting && entry.boundingClientRect.top < 0;
            this.classList.toggle('is-visible', passed);
            this.inert = !passed;
          });
          this.observer.observe(this.target);
          this.inert = true;
        }

        disconnectedCallback() {
          this.observer?.disconnect();
        }
      }
    );
  }

  /* ---------- <product-recommendations> ---------- */
  if (!customElements.get('product-recommendations')) {
    customElements.define(
      'product-recommendations',
      class extends HTMLElement {
        connectedCallback() {
          if (this.querySelector('.featured-products__grid')) return; // already rendered (editor)
          this.observer = new IntersectionObserver(
            (entries) => {
              if (!entries[0].isIntersecting) return;
              this.observer.disconnect();
              this.load();
            },
            { rootMargin: '0px 0px 600px 0px' }
          );
          this.observer.observe(this);
        }

        disconnectedCallback() {
          this.observer?.disconnect();
        }

        async load() {
          try {
            const response = await fetch(this.dataset.url);
            const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
            const fresh = doc.querySelector('product-recommendations');
            if (fresh && fresh.innerHTML.trim()) this.innerHTML = fresh.innerHTML;
            else this.hidden = true;
          } catch (error) {
            this.hidden = true;
          }
        }
      }
    );
  }
})();
