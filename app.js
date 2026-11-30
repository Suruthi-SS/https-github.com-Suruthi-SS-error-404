
const membersEl = document.querySelector('#members');
const refreshButton = document.querySelector('#refresh');
const copyButton = document.querySelector('#copy-report');

const format = n => Number(n).toLocaleString('en-IN');

const initials = name =>
  name.replace(/[^A-Za-z ]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map(x => x[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

const escapeHtml = value =>
  String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

let latestMembers = [];

function card(member) {
  const el = document.createElement('article');
  el.className = 'member';

  const today = member.todayDataAvailable
    ? (member.todayProblemNumbers.length
        ? member.todayProblemNumbers.map(n =>
            `<span class="pill">#${n}</span>`
          ).join('')
        : '<span class="empty">No problems solved today</span>')
    : '<span class="empty">Today’s problem list unavailable</span>';

  el.innerHTML = `
    <div class="member-top">
      <div class="avatar">${initials(member.name)}</div>
      <div>
        <div class="member-name">${escapeHtml(member.name)}</div>
        <div class="username">@${escapeHtml(member.username)}</div>
      </div>
    </div>

    <div class="stats">
      <div>
        <strong>${member.totalSolved === null
          ? '<span class="shimmer">—</span>'
          : format(member.totalSolved)}</strong>
        <label>TOTAL SOLVED</label>
      </div>
      <div>
        <strong>${member.todaySolved === null
          ? '<span class="shimmer">—</span>'
          : format(member.todaySolved)}</strong>
        <label>SOLVED TODAY</label>
      </div>
    </div>

    <div class="problems">
      <span class="problems-label">TODAY</span>
      ${member.error
        ? `<span class="error">${escapeHtml(member.error)}</span>`
        : today}
    </div>
  `;

  return el;
}

async function copyDailyReport() {
  if (latestMembers.length !== 4 ||
      latestMembers.some(member =>
        !member.todayDataAvailable ||
        member.todaySolved === null
      )) {
    alert('Daily report is not fully available yet. Please refresh and try again.');
    return;
  }

  const lines = latestMembers.map(member => {
    const numbers = member.todayProblemNumbers.join(',');
    return `${member.name}-${member.todaySolved}(${numbers})`;
  });

  const total = latestMembers.reduce(
    (sum, member) => sum + member.todaySolved, 0
  );

  const report = [
    '--𓆩 𝓔𝓡𝓡𝓞𝓡 404 𓆪--',
    ...lines,
    '',
    `Total problems solved:${total}`
  ].join('\n');

  try {
    await navigator.clipboard.writeText(report);
    copyButton.textContent = '✓ Copied!';
    setTimeout(() => {
      copyButton.textContent = 'Copy Daily Report';
    }, 2000);
  } catch (error) {
    alert('Unable to copy. Please use the website over HTTPS or localhost.');
  }
}

async function load() {
  refreshButton.disabled = true;
  refreshButton.innerHTML = '<span class="spinner"></span> Updating';

  membersEl.replaceChildren(
    ...Array.from({ length: 4 }, (_, i) => {
      const el = document.createElement('article');
      el.className = 'member';
      el.innerHTML = `
        <div class="member-top">
          <div class="avatar">${['SS', 'TV', 'SG', 'NK'][i]}</div>
          <div>
            <div class="member-name">${['Suruthi SS', 'Tanishka V', 'S. Gaayathri', 'Nivashika K'][i]}</div>
            <div class="username">Loading public profile…</div>
          </div>
        </div>
        <div class="stats">
          <div><strong class="shimmer">—</strong><label>TOTAL SOLVED</label></div>
          <div><strong class="shimmer">—</strong><label>SOLVED TODAY</label></div>
        </div>
        <div class="problems">
          <span class="problems-label">TODAY</span>
          <span class="empty">Waiting for LeetCode…</span>
        </div>
      `;
      return el;
    })
  );

  try {
    const response = await fetch('/api/team', { cache: 'no-store' });

    if (!response.ok) {
      throw new Error('Could not reach the tracker server.');
    }

    const data = await response.json();
    latestMembers = data.members;

    membersEl.replaceChildren(...data.members.map(card));

    const available = data.members.filter(m => m.totalSolved !== null);

    document.querySelector('#team-total').textContent =
      available.length === 4
        ? format(available.reduce((sum, m) => sum + m.totalSolved, 0))
        : '—';

    const todayAvailable = data.members.filter(m => m.todaySolved !== null);

    document.querySelector('#team-today').textContent =
      todayAvailable.length === 4
        ? format(todayAvailable.reduce((sum, m) => sum + m.todaySolved, 0))
        : '—';

    document.querySelector('#team-dots').innerHTML =
      data.members.map(m =>
        `<span title="${escapeHtml(m.name)}">${initials(m.name)}</span>`
      ).join('');

    document.querySelector('#updated').textContent =
      `UPDATED ${new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(data.updatedAt))} IST`;

    document.querySelector('#today-date').textContent =
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      }).format(new Date()).toUpperCase();

  } catch (error) {
    latestMembers = [];

    membersEl.innerHTML = `
      <article class="member">
        <span class="error">${escapeHtml(error.message)} Start the tracker server and refresh.</span>
      </article>
    `;

    document.querySelector('#team-total').textContent = '—';
    document.querySelector('#team-today').textContent = '—';
    document.querySelector('#updated').textContent = 'DATA UNAVAILABLE';

  } finally {
    refreshButton.disabled = false;
    refreshButton.innerHTML = '<span>↻</span> Refresh';
  }
}

refreshButton.addEventListener('click', load);
copyButton.addEventListener('click', copyDailyReport);

load();
setInterval(load, 5 * 60 * 1000);
