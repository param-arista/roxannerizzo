/**
 * Social grid (sections/social-grid.liquid).
 *
 * 1. Popup: clicking a post with an Instagram link opens a <dialog>.
 *    Left: the post's uploaded video (block setting "Video"), which starts
 *    by itself, with a mute button. Without a video:
 *    Instagram's embed of the post, cropped to just the picture /
 *    player (no account bar, no likes, no scrolling). A post without
 *    "Popup text" shows Instagram's caption under the post instead. Instagram does not
 *    let its player start by itself; the visitor presses play.
 *    Right, like an Instagram post page: account bar, the block's caption
 *    ("Popup text") and a "View on Instagram" button.
 *    Prev / next arrows (and the arrow keys) move between the posts.
 * 2. Thumbnails: a post with an Instagram link but no image
 *    shows the post's own picture, taken from the embed.
 *
 * Without JS the posts stay normal links to Instagram.
 */
(() => {
  // instagram.com/p/CODE, /reel/CODE, /reels/CODE, /tv/CODE (also /username/p/CODE)
  const POST_PATTERN = /instagram\.com\/(?:[^/?#]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/i;
  const EMBED_WIDTH = 540; // width the embed is laid out at, then scaled
  const EMBED_HEADER = 58; // embed's account bar above the picture (px at 540)

  const embedUrl = (href, captioned) => {
    const match = (href || '').match(POST_PATTERN);
    if (!match) return '';
    return `https://www.instagram.com/p/${match[1]}/embed/${captioned ? 'captioned/' : ''}`;
  };

  const makeIframe = (src, title) => {
    const iframe = document.createElement('iframe');
    iframe.src = src;
    iframe.title = title;
    iframe.allow = 'autoplay; encrypted-media; picture-in-picture; clipboard-write';
    iframe.setAttribute('allowtransparency', 'true');
    iframe.setAttribute('scrolling', 'no');
    iframe.style.setProperty('--embed-offset', `-${EMBED_HEADER}px`);
    return iframe;
  };

  // A 540px-wide embed scaled down to fit its box (grid tile / popup side)
  const setScale = (box) => box.style.setProperty('--embed-scale', box.clientWidth / EMBED_WIDTH);
  const resize = 'ResizeObserver' in window ? new ResizeObserver((entries) => entries.forEach((e) => setScale(e.target))) : null;
  const fitEmbed = (box) => {
    setScale(box);
    if (resize) resize.observe(box);
  };

  /* ---------- Thumbnails from the link ---------- */
  const initThumbs = (section) => {
    section.querySelectorAll('[data-social-thumb]').forEach((thumb) => {
      if (thumb.dataset.ready) return;
      const src = embedUrl(thumb.dataset.socialThumb);
      if (!src) return;
      thumb.dataset.ready = 'true';
      const iframe = makeIframe(src, '');
      iframe.loading = 'lazy';
      iframe.tabIndex = -1;
      iframe.setAttribute('aria-hidden', 'true');
      thumb.append(iframe);
      fitEmbed(thumb);
    });
  };

  /* ---------- Popup ---------- */
  const initPopup = (section) => {
    const dialog = section.querySelector('[data-social-modal]');
    if (!dialog || dialog.dataset.ready) return;
    dialog.dataset.ready = 'true';

    const frame = dialog.querySelector('[data-social-frame]');
    const caption = dialog.querySelector('[data-social-caption]');
    const captionRow = dialog.querySelector('[data-social-caption-row]');
    const ago = dialog.querySelector('[data-social-ago]');
    const openLink = dialog.querySelector('[data-social-open]');
    const prev = dialog.querySelector('[data-social-prev]');
    const next = dialog.querySelector('[data-social-next]');
    const body = dialog.querySelector('.social-modal__body');
    const mute = dialog.querySelector('[data-social-mute]');
    const videoOf = (link) => link.parentElement.querySelector('template[data-social-video]');
    const posts = [...section.querySelectorAll('[data-social-post]')].filter(
      (link) => videoOf(link) || embedUrl(link.href)
    );
    let current = -1;
    let opener = null;
    let muted = false; // kept while moving between posts

    const setMuted = (video, value) => {
      muted = value;
      video.muted = value;
      mute.setAttribute('aria-pressed', String(value));
      mute.setAttribute('aria-label', value ? 'Unmute' : 'Mute');
    };

    // Uploaded video: fills the left side and starts by itself
    const playVideo = (template) => {
      const video = template.content.querySelector('video').cloneNode(true);
      video.className = 'social-modal__video';
      video.loop = true;
      video.playsInline = true;
      video.removeAttribute('controls');
      frame.replaceChildren(video);
      frame.classList.remove('is-captioned');
      body.classList.add('is-video');
      body.style.setProperty('--media-ratio', template.dataset.ratio || 0.5625);
      frame.classList.add('is-loading');
      video.addEventListener('playing', () => frame.classList.remove('is-loading'), { once: true });

      // Opened by a click, so sound is allowed; if the browser still
      // refuses, it starts muted (the button turns the sound on)
      setMuted(video, muted);
      video.play().catch(() => {
        setMuted(video, true);
        video.play().catch(() => {});
      });
      mute.hidden = false;

      // Click on the video: pause / play
      video.addEventListener('click', () => (video.paused ? video.play() : video.pause()));
    };

    // Instagram's player. With own text: cropped to just the picture /
    // player. Without: with its caption under the post (the caption can
    // only come from Instagram's own player), scrolling.
    const showEmbed = (href, captioned) => {
      const iframe = makeIframe(embedUrl(href, captioned), 'Instagram post');
      iframe.className = 'social-modal__iframe';
      frame.replaceChildren(iframe);
      frame.scrollTop = 0;
      frame.classList.toggle('is-captioned', captioned);
      body.classList.remove('is-video');
      body.style.removeProperty('--media-ratio');
      frame.classList.add('is-loading');
      iframe.addEventListener('load', () => frame.classList.remove('is-loading'), { once: true });
      mute.hidden = true;
      fitEmbed(frame);
    };

    const show = (index) => {
      current = (index + posts.length) % posts.length;
      const link = posts[current];
      const text = link.parentElement.querySelector('template[data-social-text]');
      const video = videoOf(link);

      if (video) playVideo(video);
      else showEmbed(link.href, !text);

      // Right side only when the post has "Popup text"; otherwise the
      // popup is just the post (left side)
      caption.replaceChildren(...(text ? [text.content.cloneNode(true)] : []));
      captionRow.hidden = !text;
      body.classList.toggle('has-details', Boolean(text));

      // "7w" next to the name (block setting); empty = hidden
      ago.textContent = link.dataset.ago || '';
      ago.hidden = !link.dataset.ago;

      openLink.href = link.href;
      const single = posts.length < 2;
      prev.hidden = single;
      next.hidden = single;
    };

    mute.addEventListener('click', () => {
      const video = frame.querySelector('video');
      if (video) setMuted(video, !video.muted);
    });

    posts.forEach((link, index) => {
      link.addEventListener('click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return; // new tab wanted
        event.preventDefault();
        opener = link;
        dialog.showModal();
        document.documentElement.classList.add('social-modal-open');
        show(index);
      });
    });

    // Instagram's player reports its height; the captioned one uses it so
    // the whole caption fits (the side scrolls)
    window.addEventListener('message', (event) => {
      if (!/^https:\/\/([a-z0-9-]+\.)*instagram\.com$/.test(event.origin)) return;
      const iframe = frame.querySelector('iframe');
      if (!iframe || event.source !== iframe.contentWindow) return;
      let data = event.data;
      try {
        if (typeof data === 'string') data = JSON.parse(data);
      } catch (e) {
        return;
      }
      const height = data && data.type === 'MEASURE' && data.details && Number(data.details.height);
      if (!(height > EMBED_HEADER)) return;
      if (frame.classList.contains('is-captioned')) {
        // With caption: full height, the side scrolls
        iframe.style.setProperty('--embed-height', `${Math.ceil(height)}px`);
      } else {
        // Cropped player: give the left side the player's own shape (540
        // wide by its height minus the account bar), so nothing is cut off
        // at the bottom, whatever shape the post is
        body.style.setProperty('--media-ratio', (EMBED_WIDTH / (height - EMBED_HEADER)).toFixed(4));
      }
    });

    prev.addEventListener('click', () => show(current - 1));
    next.addEventListener('click', () => show(current + 1));
    dialog.querySelector('[data-social-close]').addEventListener('click', () => dialog.close());

    // Click on the dark backdrop closes
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });

    dialog.addEventListener('keydown', (event) => {
      if (posts.length < 2) return;
      if (event.key === 'ArrowLeft') show(current - 1);
      if (event.key === 'ArrowRight') show(current + 1);
    });

    // Closing stops the video and puts focus back on the post
    dialog.addEventListener('close', () => {
      frame.replaceChildren();
      document.documentElement.classList.remove('social-modal-open');
      if (opener) opener.focus();
    });
  };

  const initAll = () =>
    document.querySelectorAll('.social-grid').forEach((section) => {
      initThumbs(section);
      initPopup(section);
    });
  document.addEventListener('shopify:section:load', initAll);
  initAll();
})();
