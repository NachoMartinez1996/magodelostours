/* Borradores de campos permitidos. El llamador define perfil y entidad,
   restablece el formulario al cambiar de perfil y confirma tras guardar. */
(() => {
  'use strict';
  const active = new WeakMap();
  function attach(container, scope, fields, sessionOnly = false) {
    active.get(container)?.detach();
    const key = 'pwa:draft:v1:' + JSON.stringify(scope);
    const controls = fields.map(name => container.elements?.namedItem(name) ||
      container.querySelector('#' + CSS.escape(name))).filter(el =>
      el && !el.disabled && !el.readOnly &&
      ['text','number','date','textarea','select-one'].includes(el.type));
    const status = document.createElement('small');
    status.setAttribute('role','status');
    status.className = 'pwa-draft-status';
    container.append(status);
    const read = () => Object.fromEntries(controls.map(el => [el.name || el.id, el.value]));
    const baseline = read();
    let store, previous;
    const warn = () => { status.textContent = 'No se pudo conservar el borrador. Mantené abierto el formulario.'; };
    const archived = document.createElement('div');
    const prefix = key + ':anterior:';
    function showArchived(id, raw) {
      const values = JSON.parse(raw).values;
      const details = document.createElement('details');
      const heading = document.createElement('summary');
      heading.textContent = 'Revisar borrador anterior';
      details.append(heading);
      for (const field of Object.keys(baseline)) {
        if (typeof values[field] !== 'string' || !values[field]) continue;
        const line = document.createElement('p');
        line.style.overflowWrap = 'anywhere';
        line.textContent = field + ': ' + values[field];
        details.append(line);
      }
      if (window.PWADialogs?.confirm) {
        const discard = document.createElement('button');
        discard.type = 'button';
        discard.textContent = 'Descartar borrador anterior';
        discard.onclick = async () => {
          if (!await window.PWADialogs.confirm('¿Descartar este borrador anterior?')) return;
          try {
            if (!details.isConnected || store.getItem(id) !== raw) return;
            store.removeItem(id);
            details.remove();
          } catch { warn(); }
        };
        details.append(discard);
      }
      archived.append(details);
      if (!archived.parentNode) container.append(archived);
    }
    try {
      store = sessionOnly ? sessionStorage : localStorage;
      for (const id of Object.keys(store).filter(id => id.startsWith(prefix))) {
        showArchived(id, store.getItem(id));
      }
      previous = store.getItem(key);
      if (previous) {
        const saved = JSON.parse(previous);
        if (JSON.stringify(saved.base) === JSON.stringify(baseline)) {
          for (const el of controls) {
            const value = saved.values[el.name || el.id];
            if (typeof value !== 'string' || (el.options && !Array.from(el.options).some(o=>o.value===value))) continue;
            el.value = value;
          }
          status.textContent = 'Borrador recuperado. Revisalo antes de guardar.';
        } else {
          // Conservar también si se guarda el formulario sin volver a editarlo.
          const id = prefix + crypto.randomUUID();
          store.setItem(id,previous);
          showArchived(id,previous);
          if (store.getItem(key) === previous) store.removeItem(key);
          previous = null;
          status.textContent = 'Cambió el original. Se conserva el borrador anterior por separado.';
        }
      }
    } catch { store = null; warn(); }
    function clear() {
      try {
        if (store.getItem(key) !== previous) return;
        store.removeItem(key);
        previous = null;
        status.textContent = '';
      } catch { warn(); }
    }
    function save(event) {
      if (!controls.includes(event.target)) return;
      try {
        if (store.getItem(key) !== previous) {
          status.textContent = 'Otra pestaña cambió el borrador. No se reemplazó.';
          return;
        }
        const values = read();
        if (JSON.stringify(values) === JSON.stringify(baseline)) return clear();
        const json = JSON.stringify({base:baseline,values});
        store.setItem(key,json);
        previous = json;
        status.textContent = sessionOnly ? 'Borrador en esta pestaña.' : 'Borrador guardado en este dispositivo.';
      } catch { warn(); }
    }
    function detach() {
      container.removeEventListener('input',save);
      container.removeEventListener('change',save);
      status.remove();
      archived.remove();
      active.delete(container);
    }
    container.addEventListener('input',save);
    container.addEventListener('change',save);
    const draft = {clear,detach};
    active.set(container,draft);
    return draft;
  }
  window.PWADrafts = {attach,clear:el=>active.get(el)?.clear(),detach:el=>active.get(el)?.detach()};
})();
