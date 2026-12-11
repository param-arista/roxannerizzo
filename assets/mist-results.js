/**
 * <mist-compare>: before / after divider for sections/mist-results.liquid.
 *   - mouse: press and drag anywhere on the photo
 *   - touch: drag the round handle (a swipe on the photo still scrolls the
 *     carousel to the next face); a tap on the photo moves the divider there
 *   - keyboard / screen readers: the visually hidden range input
 * The divider position is the --pos custom property (0–100%).
 * On first hover / focus / touch the card's other stage photos start loading,
 * so switching 1 → 2 → 3 mists doesn't wait on the network.
 */
if (!customElements.get('mist-compare')) {
  class MistCompare extends HTMLElement {
    connectedCallback() {
      this.range = this.querySelector('[data-mist-range]');
      this.handle = this.querySelector('[data-mist-handle]');
      this.dragging = false;

      this.onRangeInput = () => this.set(Number(this.range.value));
      this.onPointerDown = (event) => {
        const onHandle = this.handle?.contains(event.target);
        if (event.pointerType !== 'mouse' && !onHandle) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        // Keep the carousel's own mouse drag from scrolling the track
        event.stopPropagation();
        event.preventDefault();
        this.dragging = true;
        this.setPointerCapture(event.pointerId);
        this.moveTo(event.clientX);
      };
      this.onPointerMove = (event) => {
        if (this.dragging) this.moveTo(event.clientX);
      };
      this.onPointerUp = () => {
        this.dragging = false;
      };
      this.onClick = (event) => {
        // Taps on touch screens (mouse is handled on pointerdown)
        if (event.pointerType === 'mouse' || this.handle?.contains(event.target)) return;
        this.moveTo(event.clientX);
      };
      this.warm = () => {
        const card = this.closest('.mist-card') || this;
        card.querySelectorAll('img[loading="lazy"]').forEach((img) => {
          img.loading = 'eager';
        });
        this.removeEventListener('pointerenter', this.warm);
        this.removeEventListener('focusin', this.warm);
        card.removeEventListener('change', this.warm);
      };

      this.range?.addEventListener('input', this.onRangeInput);
      this.addEventListener('pointerdown', this.onPointerDown);
      this.addEventListener('pointermove', this.onPointerMove);
      this.addEventListener('pointerup', this.onPointerUp);
      this.addEventListener('pointercancel', this.onPointerUp);
      this.addEventListener('click', this.onClick);
      this.addEventListener('pointerenter', this.warm);
      this.addEventListener('focusin', this.warm);
      (this.closest('.mist-card') || this).addEventListener('change', this.warm);
    }

    disconnectedCallback() {
      this.range?.removeEventListener('input', this.onRangeInput);
      this.removeEventListener('pointerdown', this.onPointerDown);
      this.removeEventListener('pointermove', this.onPointerMove);
      this.removeEventListener('pointerup', this.onPointerUp);
      this.removeEventListener('pointercancel', this.onPointerUp);
      this.removeEventListener('click', this.onClick);
      this.removeEventListener('pointerenter', this.warm);
      this.removeEventListener('focusin', this.warm);
    }

    moveTo(clientX) {
      const rect = this.getBoundingClientRect();
      if (!rect.width) return;
      this.set(((clientX - rect.left) / rect.width) * 100);
    }

    set(value) {
      const pos = Math.min(100, Math.max(0, value));
      this.style.setProperty('--pos', `${pos}%`);
      if (this.range && Number(this.range.value) !== Math.round(pos)) {
        this.range.value = String(Math.round(pos));
      }
    }
  }

  customElements.define('mist-compare', MistCompare);
}
