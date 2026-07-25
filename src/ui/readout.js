/**
 * Ingestion readout — a small live table of the system's remaining worlds.
 *
 * It exists because the simulation is easy to misread as decoration. Seeing
 * "ICE GIANT — 3.1 rs — TIDAL DISRUPTION" tick over to "CAPTURED" while the
 * corresponding sphere smears into a stream is what turns the picture into an
 * explanation. Updated at 6 Hz — DOM writes are the only per-frame CPU cost in
 * the whole app, so they get their own budget.
 */
import { CONFIG } from '../config.js';

const UPDATE_INTERVAL = 1 / 6;

function stateOf(p) {
  if (p.alive < 1) return ['captured', 'st-gone'];
  if (p.disruption > 0.55) return ['tidal disruption', 'st-crit'];
  if (p.disruption > 0.02) return ['roche limit', 'st-warn'];
  if (p.radius < CONFIG.disk.outerRadius) return ['disk crossing', 'st-warn'];
  return ['inspiral', 'st-ok'];
}

export function createReadout(system, container) {
  const rows = system.planets.map(() => {
    const row = document.createElement('div');
    row.className = 'row';
    row.innerHTML = '<span class="nm"></span><span class="ds"></span><span class="st"></span>';
    container.appendChild(row);
    return {
      el: row,
      nm: row.querySelector('.nm'),
      ds: row.querySelector('.ds'),
      st: row.querySelector('.st'),
    };
  });

  let acc = 0;

  function update(dt) {
    acc += dt;
    if (acc < UPDATE_INTERVAL) return;
    acc = 0;

    system.planets.forEach((p, i) => {
      const r = rows[i];
      const [label, cls] = stateOf(p);
      r.nm.textContent = p.palette.name;
      r.ds.textContent = p.alive < 1 ? '—' : `${p.radius.toFixed(1)} rs`;
      r.st.textContent = label;
      r.st.className = `st ${cls}`;
    });
  }

  return { update };
}
