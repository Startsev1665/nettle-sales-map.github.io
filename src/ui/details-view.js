import { mountSheetGesture } from './sheet-gesture.js';
import { animateCount, mountLiquidHover, mountTilt3D } from './motion.js';
import { t, getLocale } from '../i18n/index.js';
import { products } from '../config.js';

function image(src, className = '') {
  const img = document.createElement('img');
  img.alt = '';
  img.className = className;
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.loading = 'lazy';
  img.addEventListener('error', () => { img.hidden = true; });
  img.src = src;
  return img;
}

function externalLink(url, label) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = label;
  return link;
}

function facts(entries) {
  return entries.filter(([, value]) => value).flatMap(([label, value]) => {
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    return [term, description];
  });
}

function recordPhotos(record) {
  if (!record) return [];
  if (Array.isArray(record.photos) && record.photos.length) return record.photos;
  return record.photo ? [record.photo] : [];
}

function projectRow(record) {
  const item = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  const photos = recordPhotos(record);
  button.className = photos.length ? 'group-project has-photo' : 'group-project';
  button.dataset.project = record.id;

  if (photos.length) {
    const cover = document.createElement('span');
    cover.className = 'group-project-cover';
    cover.append(image(photos[0], 'group-project-photo'));
    if (photos.length > 1) {
      const badge = document.createElement('span');
      badge.className = 'group-photo-count';
      badge.textContent = `+${photos.length - 1}`;
      cover.append(badge);
    }
    button.append(cover);
  }

  const row = document.createElement('span');
  row.className = 'group-project-row';
  const copy = document.createElement('span');
  copy.className = 'group-project-copy';
  const name = document.createElement('strong');
  name.textContent = record.customerName || t('unknown');
  copy.append(name);
  const meta = document.createElement('span');
  meta.className = 'group-project-meta';
  for (const label of [record.city, record.deliveryPeriod.raw, record.segment].filter(Boolean)) {
    const tag = document.createElement('span');
    tag.textContent = label;
    meta.append(tag);
  }
  for (const product of products) {
    const count = record.products[product.id];
    if (count > 0) {
      const pill = document.createElement('span');
      pill.className = `product-pill ${product.id}`;
      const dot = document.createElement('i');
      dot.className = `dot ${product.id}`;
      pill.append(dot, document.createTextNode(`${product.id === 'nb' ? 'NB' : 'ND'} × ${count}`));
      meta.append(pill);
    }
  }
  copy.append(meta);
  const arrow = document.createElement('span');
  arrow.className = 'group-project-arrow';
  arrow.setAttribute('aria-hidden', 'true');
  arrow.textContent = '›';
  row.append(copy, arrow);
  button.append(row);
  item.append(button);
  return item;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

export function mountDetails(element, { onClose, onBack, onSelect, onNavigate, onEdit, onDelete, onAddNote, onDeleteNote, panorama, shader }) {
  const get = id => element.querySelector(`#${id}`);
  const title = get('project_panel_title');
  const list = get('group_projects');
  const back = get('back_to_group');
  const previous = get('previous_project');
  const next = get('next_project');
  const body = element.querySelector('.detail-body');
  const copyAddressBtn = get('copy_address');
  const shareProjectBtn = get('share_project');
  const managerCardActions = get('manager_card_actions');
  const editBtn = get('edit_project');
  const deleteBtn = get('delete_project');
  const notesSection = get('manager_notes_section');
  const noteForm = get('note_form');
  const noteInput = get('note_input');
  const notesList = get('manager_notes_list');
  const notesCountBadge = get('notes_count_badge');
  const photoWrap = get('project_photo_wrap');
  const photoBtn = get('project_photo_btn');
  const photoPrev = get('photo_prev');
  const photoNext = get('photo_next');
  const photoCounter = get('photo_counter');
  const photoThumbs = get('project_photo_thumbs');
  const lightbox = document.querySelector('#photo_lightbox');
  const lightboxImg = document.querySelector('#lightbox_img');
  const lightboxCaption = document.querySelector('#lightbox_caption');
  const lightboxCounter = document.querySelector('#lightbox_counter');
  const lightboxPrev = document.querySelector('#lightbox_prev');
  const lightboxNext = document.querySelector('#lightbox_next');
  const closeLightboxBtn = document.querySelector('#close_lightbox');

  const gesture = mountSheetGesture(element, onClose);
  const groupHover = mountLiquidHover(list, '.group-project');
  const headingEl = element.querySelector('.project-heading');
  const scrollProgress = get('detail_scroll_progress');
  const stopEquipTilt = mountTilt3D(get('project_equipment'), { maxDeg: 3 });
  const stopLightboxTilt = mountTilt3D(lightboxImg, { maxDeg: 2.5 });
  const events = new AbortController();
  const listen = (target, type, listener) => target?.addEventListener(type, listener, { signal: events.signal });
  const put = (id, value) => { get(id).textContent = value; };
  const optionalText = (id, value) => { put(id, value); get(id).hidden = !value; };

  let lastRecord, lastGroup, lastLocale, lastMode, lastNotes, lastFocus, closing, listScroll = 0;
  let activePhotos = [];
  let activePhotoIndex = 0;
  const contentAnimations = [];
  const copyTimers = new WeakMap();
  let visible = false;
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  function cancelContentAnimations() {
    for (const animation of contentAnimations) animation.cancel();
    contentAnimations.length = 0;
  }

  function flashCopied(button, defaultKey) {
    const label = button.querySelector('span');
    if (!label) return;
    clearTimeout(copyTimers.get(button));
    button.classList.add('is-copied');
    label.textContent = t('copied');
    const timer = setTimeout(() => {
      button.classList.remove('is-copied');
      label.textContent = t(defaultKey);
    }, 1600);
    copyTimers.set(button, timer);
  }

  function updateScrollShadow() {
    const top = element.scrollTop;
    const maxScroll = Math.max(0, element.scrollHeight - element.clientHeight);
    element.classList.toggle('is-scrolled', top > 4);
    if (scrollProgress) {
      const ratio = maxScroll > 12 ? Math.min(1, top / maxScroll) : 0;
      scrollProgress.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
    if (headingEl && !reducedMotion()) {
      headingEl.style.setProperty('--heading-parallax', `${(Math.min(140, top) * 0.36).toFixed(1)}px`);
    }
  }

  function syncLightboxPhoto() {
    if (!lightbox || !activePhotos.length) return;
    const src = activePhotos[activePhotoIndex];
    lightboxImg.src = src;
    lightboxImg.alt = lastRecord?.customerName || '';
    lightboxCaption.textContent = [lastRecord?.customerName, lastRecord?.city].filter(Boolean).join(' · ');
    const multi = activePhotos.length > 1;
    if (lightboxPrev) lightboxPrev.hidden = !multi;
    if (lightboxNext) lightboxNext.hidden = !multi;
    if (lightboxCounter) {
      lightboxCounter.hidden = !multi;
      lightboxCounter.textContent = `${activePhotoIndex + 1} / ${activePhotos.length}`;
    }
  }

  function showPhotoAt(index) {
    if (!activePhotos.length) return;
    activePhotoIndex = ((index % activePhotos.length) + activePhotos.length) % activePhotos.length;
    const src = activePhotos[activePhotoIndex];
    const photo = get('project_photo');
    if (photo && photo.getAttribute('src') !== src) {
      const replacement = image(src, 'project-photo');
      replacement.id = photo.id;
      replacement.addEventListener('load', () => {
        if (replacement.isConnected) replacement.classList.add('project-photo-ready');
      }, { once: true });
      replacement.addEventListener('error', () => {
        if (activePhotos.length === 1) {
          if (photoWrap) photoWrap.hidden = true;
          if (lastRecord?.coordinates) void panorama?.show(lastRecord.coordinates);
        }
      }, { once: true });
      photo.replaceWith(replacement);
    }
    const multi = activePhotos.length > 1;
    if (photoPrev) photoPrev.hidden = !multi;
    if (photoNext) photoNext.hidden = !multi;
    if (photoCounter) {
      photoCounter.hidden = !multi;
      photoCounter.textContent = `${activePhotoIndex + 1} / ${activePhotos.length}`;
    }
    if (photoThumbs) {
      for (const btn of photoThumbs.querySelectorAll('[data-photo-index]')) {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.photoIndex) === activePhotoIndex));
      }
    }
    if (lightbox?.open) syncLightboxPhoto();
  }

  function openLightbox() {
    if (!lightbox || !activePhotos.length) return;
    syncLightboxPhoto();
    if (typeof lightbox.showModal === 'function' && !lightbox.open) lightbox.showModal();
  }

  function closeLightbox() {
    if (lightbox?.open) lightbox.close();
  }

  listen(element, 'scroll', updateScrollShadow);
  listen(get('close_details'), 'click', onClose);
  listen(back, 'click', onBack);
  listen(previous, 'click', () => onNavigate(-1));
  listen(next, 'click', () => onNavigate(1));
  listen(photoPrev, 'click', () => showPhotoAt(activePhotoIndex - 1));
  listen(photoNext, 'click', () => showPhotoAt(activePhotoIndex + 1));
  listen(lightboxPrev, 'click', () => showPhotoAt(activePhotoIndex - 1));
  listen(lightboxNext, 'click', () => showPhotoAt(activePhotoIndex + 1));
  listen(photoThumbs, 'click', event => {
    const btn = event.target.closest('[data-photo-index]');
    if (btn) showPhotoAt(Number(btn.dataset.photoIndex));
  });
  listen(lightbox, 'keydown', event => {
    if (activePhotos.length < 2) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); showPhotoAt(activePhotoIndex - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); showPhotoAt(activePhotoIndex + 1); }
  });
  listen(editBtn, 'click', () => { if (lastRecord) onEdit?.(lastRecord); });
  listen(deleteBtn, 'click', () => { if (lastRecord) onDelete?.(lastRecord); });
  listen(noteForm, 'submit', event => {
    event.preventDefault();
    if (!lastRecord || lastMode !== 'manager') return;
    const text = noteInput.value.trim();
    if (!text) return;
    noteInput.value = '';
    onAddNote?.(lastRecord.id, text);
  });
  listen(noteInput, 'keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      noteForm?.requestSubmit();
    }
  });
  listen(notesList, 'click', event => {
    const btn = event.target.closest('[data-delete-note]');
    if (btn && lastRecord && lastMode === 'manager') onDeleteNote?.(lastRecord.id, btn.dataset.deleteNote);
  });
  listen(photoBtn, 'click', openLightbox);
  listen(closeLightboxBtn, 'click', closeLightbox);
  listen(lightbox, 'click', event => { if (event.target === lightbox) closeLightbox(); });

  listen(copyAddressBtn, 'click', async () => {
    const address = lastRecord?.address || lastRecord?.city;
    if (!address) return;
    try {
      await copyText(address);
      flashCopied(copyAddressBtn, 'copyAddress');
    } catch {}
  });

  listen(shareProjectBtn, 'click', async () => {
    if (!lastRecord) return;
    const url = new URL(window.location.href);
    url.searchParams.set('project', lastRecord.id);
    try {
      await copyText(url.href);
      flashCopied(shareProjectBtn, 'shareProject');
    } catch {}
  });

  listen(list, 'click', event => {
    const button = event.target.closest('[data-project]');
    if (button) { listScroll = element.scrollTop; onSelect(button.dataset.project); }
  });

  function renderProject(record) {
    const nb = record.products?.nb || 0;
    const nd = record.products?.nd || 0;
    shader?.setProductMix(nb + nd > 0 ? nb / (nb + nd) : 0.5);
    title.textContent = record.customerName || t('unknown');
    const longName = get('long_name');
    longName.hidden = record.customerName.length <= 165;
    title.classList.toggle('project-title-long', !longName.hidden);
    put('full_name', record.customerName);
    optionalText('project_context', t('projectDetails'));
    optionalText('project_subtitle', [...new Set([record.city, record.region, record.deliveryPeriod.raw].filter(Boolean))].join(' · '));

    activePhotos = recordPhotos(record);
    activePhotoIndex = 0;
    const photo = get('project_photo');
    if (activePhotos.length) {
      panorama?.clear();
      if (photoThumbs) {
        photoThumbs.hidden = activePhotos.length < 2;
        photoThumbs.replaceChildren(...(activePhotos.length > 1 ? activePhotos.map((url, idx) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'photo-thumb';
          btn.dataset.photoIndex = String(idx);
          btn.setAttribute('aria-pressed', String(idx === 0));
          btn.append(image(url, 'photo-thumb-img'));
          return btn;
        }) : []));
      }
      if (photoWrap) photoWrap.hidden = false;
      showPhotoAt(0);
    } else {
      if (photoWrap) photoWrap.hidden = true;
      if (photoThumbs) { photoThumbs.hidden = true; photoThumbs.replaceChildren(); }
      photo.removeAttribute('src');
      if (!record.coordinates) panorama?.clear();
    }

    get('client_links').replaceChildren(...record.clientLinks.map((url, index) => {
      const label = index ? new URL(url).hostname + ' ↗' : t('clientWebsite');
      return externalLink(url, label);
    }));
    const location = get('open_location');
    location.hidden = !record.coordinates;
    if (record.coordinates) location.href = `https://yandex.ru/maps/?pt=${record.coordinates[1]},${record.coordinates[0]}&z=15&l=map`;
    else location.removeAttribute('href');

    if (copyAddressBtn) {
      copyAddressBtn.hidden = !(record.address || record.city);
      copyAddressBtn.classList.remove('is-copied');
      const label = copyAddressBtn.querySelector('span');
      if (label) label.textContent = t('copyAddress');
    }
    if (shareProjectBtn) {
      shareProjectBtn.classList.remove('is-copied');
      const label = shareProjectBtn.querySelector('span');
      if (label) label.textContent = t('shareProject');
    }

    get('project_description_section').hidden = !record.description && !record.content;
    get('project_description_section').querySelector('h3').textContent = t(record.description ? 'projectDescription' : 'content');
    put('project_description', record.description || record.content);
    const equipment = facts(products.map(({ id, label }) => [label, record.products[id]]));
    get('project_equipment_section').hidden = !equipment.length;
    get('project_equipment').replaceChildren(...equipment);
    for (const dd of get('project_equipment').querySelectorAll('dd')) {
      const value = Number(dd.textContent);
      if (Number.isFinite(value) && value > 0) {
        dd.textContent = '0';
        animateCount(dd, value, { duration: 480 });
      }
    }
    get('project_facts').replaceChildren(...facts([
      [t('projectAddress'), record.address],
      [t('segments'), record.segment],
      ...(lastMode === 'manager' ? [[t('partner').replace(/:$/, ''), record.partner]] : []),
      [t('content'), record.description && record.content],
      ...(lastMode === 'manager' ? [[t('usage'), record.usage === 'unknown' ? record.usageLabel : t(record.usage)]] : []),
    ]));
    get('project_materials_section').hidden = !record.links.length;
    get('info_links').replaceChildren(...record.links.map(url => externalLink(url, new URL(url).hostname.replace(/^www\./, '') + ' ↗')));
  }

  function renderNotes(notes, mode) {
    if (!notesSection) return;
    const show = mode === 'manager' && Boolean(lastRecord);
    notesSection.hidden = !show;
    if (!show) {
      notesList?.replaceChildren();
      return;
    }
    if (noteInput) noteInput.placeholder = t('notePlaceholder');
    const items = Array.isArray(notes) ? notes : [];
    if (notesCountBadge) {
      notesCountBadge.textContent = String(items.length);
      notesCountBadge.hidden = items.length === 0;
    }
    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'manager-notes-empty';
      empty.textContent = t('noNotesYet');
      notesList.replaceChildren(empty);
      return;
    }
    const fmt = new Intl.DateTimeFormat(getLocale() === 'en' ? 'en-US' : 'ru-RU', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    notesList.replaceChildren(...items.map(note => {
      const li = document.createElement('li');
      li.className = 'manager-note-item';
      const bodyEl = document.createElement('p');
      bodyEl.className = 'manager-note-text';
      bodyEl.textContent = note.text;
      const foot = document.createElement('div');
      foot.className = 'manager-note-foot';
      const time = document.createElement('time');
      try { time.textContent = fmt.format(new Date(note.createdAt)); } catch { time.textContent = ''; }
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'manager-note-delete';
      del.dataset.deleteNote = note.id;
      del.setAttribute('aria-label', t('deleteNote'));
      del.textContent = '×';
      foot.append(time, del);
      li.append(bodyEl, foot);
      return li;
    }));
  }

  return {
    update(record, group, { mode = 'client', notes = [] } = {}) {
      const locale = getLocale();
      if (record === lastRecord && group === lastGroup && locale === lastLocale && mode === lastMode && notes === lastNotes) return;
      const previousRecord = lastRecord;
      const changedGroup = group !== lastGroup;
      const viewChanged = changedGroup || record !== lastRecord;
      const notesOnlyChanged = !viewChanged && locale === lastLocale && mode === lastMode && notes !== lastNotes;
      lastRecord = record; lastGroup = group; lastLocale = locale; lastMode = mode; lastNotes = notes;
      if (notesOnlyChanged) {
        renderNotes(notes, mode);
        return;
      }
      if (!record && !group) {
        if (!visible) return;
        visible = false;
        closeLightbox();
        panorama?.clear();
        cancelContentAnimations();
        gesture.reset();
        element.classList.remove('is-scrolled');
        if (element.contains(document.activeElement)) {
          const fallback = document.querySelector('#fit_results');
          (lastFocus?.isConnected && lastFocus !== document.body ? lastFocus : fallback)?.focus({ preventScroll: true });
        }
        element.inert = true;
        const finishClose = () => { element.classList.add('hidden'); closing?.cancel(); closing = null; };
        if (reducedMotion()) finishClose();
        else {
          const exit = matchMedia('(max-width: 650px)').matches ? '0 14px' : '14px 0';
          closing = element.animate([{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: exit }], {
            duration: 180, easing: 'ease-in', fill: 'forwards',
          });
          closing.finished.then(finishClose, () => {});
        }
        return;
      }

      const wasVisible = visible;
      if (!wasVisible) lastFocus = document.activeElement;
      if (changedGroup) listScroll = 0;
      const index = group?.records.findIndex(item => item.id === record?.id) ?? -1;
      back.hidden = index < 0;
      get('project_navigation').hidden = index < 0 || group.records.length < 2;
      if (index >= 0) {
        previous.disabled = index === 0;
        next.disabled = index === group.records.length - 1;
        put('project_position', `${index + 1} / ${group.records.length}`);
      }
      list.hidden = Boolean(record);
      get('project_detail').hidden = !record;
      if (managerCardActions) managerCardActions.hidden = mode !== 'manager' || !record;

      if (record) {
        renderProject(record);
        renderNotes(notes, mode);
      } else {
        renderNotes([], mode);
        shader?.setProductMix(0.5);
        panorama?.clear();
        get('long_name').hidden = true;
        title.classList.remove('project-title-long');
        const first = group.records[0];
        const area = [first.city, first.region].find(name => name && group.records.every(item => item.city === name || item.region === name));
        title.textContent = area || t(group.identical ? 'sameLocation' : 'clusterPreview');
        optionalText('project_context', area ? t(group.identical ? 'sameLocation' : 'clusterPreview') : '');
        optionalText('project_subtitle', t('groupedProjects', { count: group.records.length }));
        list.replaceChildren(...group.records.map(projectRow));
        groupHover.ensure();
      }
      visible = true;
      closing?.cancel(); closing = null;
      element.inert = false;
      element.classList.remove('hidden');
      if (record && !recordPhotos(record).length && record.coordinates) {
        requestAnimationFrame(() => {
          if (lastRecord === record && visible) void panorama?.show(record.coordinates);
        });
      }
      if (!viewChanged) return;
      get('long_name').open = false;
      cancelContentAnimations();
      element.scrollTop = record ? 0 : listScroll;
      updateScrollShadow();
      const row = !record && previousRecord && list.querySelector(`[data-project="${previousRecord.id}"]`);
      (row || title).focus({ preventScroll: true });
      if (reducedMotion()) return;

      const easing = 'cubic-bezier(.16, 1, .3, 1)';
      if (record) {
        const titleEl = get('project_panel_title');
        contentAnimations.push(titleEl.animate(
          [
            { opacity: 0, translate: '0 14px', clipPath: 'inset(0 0 100% 0)' },
            { opacity: 1, translate: '0 0', clipPath: 'inset(0 0 0% 0)' },
          ],
          { duration: 420, easing, fill: 'backwards' },
        ));
        const blocks = [
          get('project_context'),
          get('project_subtitle'),
          get('project_photo_wrap'),
          get('project_panorama'),
          element.querySelector('.project-actions'),
          get('project_description_section'),
          get('project_equipment_section'),
          get('project_facts')?.closest('.project-section'),
          get('project_materials_section'),
        ].filter(el => el && !el.hidden);

        blocks.forEach((block, i) => {
          contentAnimations.push(block.animate(
            [{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }],
            { duration: 400, delay: 40 + i * 38, easing, fill: 'backwards' },
          ));
        });
      } else if (wasVisible) {
        const previousIndex = group?.records.findIndex(item => item.id === previousRecord?.id) ?? -1;
        const backwards = !record || (previousIndex >= 0 && index < previousIndex);
        const offset = backwards ? -14 : 14;
        contentAnimations.push(body.animate(
          [{ opacity: .45, translate: `${offset}px 0` }, { opacity: 1, translate: '0 0' }],
          { duration: 280, easing },
        ));
      }
      if (!record && changedGroup && listScroll === 0) {
        for (const [idx, item] of [...list.children].slice(0, 6).entries()) {
          contentAnimations.push(item.animate(
            [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
            { duration: 320, delay: 34 * idx, easing, fill: 'backwards' },
          ));
        }
      }
    },
    destroy() {
      closeLightbox();
      stopEquipTilt();
      stopLightboxTilt();
      groupHover.destroy();
      panorama?.destroy();
      events.abort();
      closing?.cancel();
      cancelContentAnimations();
      gesture.destroy();
    },
  };
}
