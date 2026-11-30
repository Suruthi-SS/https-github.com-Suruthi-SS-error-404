
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const defaultTeam = [
  { name: 'Suruthi SS', username: 'Suruthi_SS' },
  { name: 'Tanishka V', username: 'TanishkaaV' },
  { name: 'S. Gaayathri', username: 'Gaayathri_Shamnugam' },
  { name: 'Nivashika K', username: 'Nivashika_04' }
];

const adminFile = path.join(root, 'admin.json');
const membersFile = path.join(root, 'members.json');

let team = [];
const sessions = new Map();
const loginAttempts = new Map();

const SESSION_DURATION = 8 * 60 * 60 * 1000;

async function loadTeam() {
  try {
    team = JSON.parse(await readFile(membersFile, 'utf8'));
    if (!Array.isArray(team)) throw new Error('Invalid member file');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    team = defaultTeam;
    await saveTeam();
  }
}

async function saveTeam() {
  const temporary = membersFile + '.tmp';
  await writeFile(temporary, JSON.stringify(team, null, 2));
  await rename(temporary, membersFile);
}

async function getMember(member) {
  const query = `query tracker($username: String!, $limit: Int!) {
    matchedUser(username: $username) {
      username
      submitStats { acSubmissionNum { difficulty count } }
    }
    recentAcSubmissionList(username: $username, limit: $limit) {
      titleSlug timestamp
    }
  }`;

  const response = await fetch('https://leetcode.com/graphql/', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'referer': 'https://leetcode.com/',
      'user-agent': 'Mozilla/5.0 Error404TeamTracker/1.0'
    },
    body: JSON.stringify({
      query,
      variables: { username: member.username, limit: 20 }
    }),
    signal: AbortSignal.timeout(12000)
  });

  if (!response.ok) {
    throw new Error(`LeetCode returned HTTP ${response.status}`);
  }

  const body = await response.json();

  if (body.errors?.length) {
    throw new Error(body.errors[0].message || 'LeetCode query failed');
  }

  const profile = body.data?.matchedUser;

  if (!profile) {
    throw new Error('Profile is unavailable or private.');
  }

  const all = profile.submitStats?.acSubmissionNum
    ?.find(x => x.difficulty === 'All')?.count;

  if (!Number.isFinite(Number(all))) {
    throw new Error('LeetCode did not return solved totals.');
  }

  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());

  const recent = body.data?.recentAcSubmissionList || [];

  const today = recent.filter(item => {
    const itemDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(Number(item.timestamp) * 1000));

    return itemDate === date;
  });

  const timestamps = recent
    .map(x => Number(x.timestamp))
    .filter(Number.isFinite);

  const oldestRecent = timestamps.length ? Math.min(...timestamps) : null;

  const truncatedToday = recent.length >= 20 &&
    oldestRecent !== null &&
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(oldestRecent * 1000)) === date;

  if (truncatedToday) {
    return {
      ...member,
      totalSolved: Number(all),
      todaySolved: null,
      todayProblemNumbers: [],
      todayDataAvailable: false
    };
  }

  const slugs = [...new Set(today.map(x => x.titleSlug).filter(Boolean))];

  const numbers = await Promise.all(slugs.map(async slug => {
    try {
      const q = await fetch('https://leetcode.com/graphql/', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'referer': 'https://leetcode.com/'
        },
        body: JSON.stringify({
          query: 'query question($titleSlug: String!) { question(titleSlug: $titleSlug) { questionId } }',
          variables: { titleSlug: slug }
        }),
        signal: AbortSignal.timeout(8000)
      });

      if (!q.ok) return null;

      const data = await q.json();
      const id = data.data?.question?.questionId;

      return id && /^\d+$/.test(id) ? Number(id) : null;
    } catch {
      return null;
    }
  }));

  const complete = numbers.every(Number.isInteger);

  return {
    ...member,
    totalSolved: Number(all),
    todaySolved: complete ? new Set(numbers).size : null,
    todayProblemNumbers: complete
      ? [...new Set(numbers)].sort((a, b) => a - b)
      : [],
    todayDataAvailable: complete
  };
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', chunk => {
      body += chunk;
      if (body.length > 16000) {
        reject(new Error('Request too large'));
        req.destroy();
      }
    });

    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });

    req.on('error', reject);
  });
}

function getCookie(req, name) {
  const cookies = (req.headers.cookie || '').split(';');

  for (const cookie of cookies) {
    const [key, ...value] = cookie.trim().split('=');
    if (key === name) return value.join('=');
  }

  return null;
}

function getSession(req) {
  const token = getCookie(req, 'error404_session');
  if (!token) return false;

  const session = sessions.get(token);

  if (!session || session.expires < Date.now()) {
    sessions.delete(token);
    return false;
  }

  session.expires = Date.now() + SESSION_DURATION;
  return token;
}

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;

  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

function cookieOptions() {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DURATION / 1000}${secure}`;
}

async function checkPassword(password) {
  const saved = JSON.parse(await readFile(adminFile, 'utf8'));

  if (!saved.salt || !saved.hash) return false;

  const expected = Buffer.from(saved.hash, 'hex');
  const actual = scryptSync(password, saved.salt, 64);

  return expected.length === actual.length &&
    timingSafeEqual(expected, actual);
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');

  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = url.pathname;

  try {
    if (pathname === '/api/team' && req.method === 'GET') {
      const members = await Promise.all(team.map(async member => {
        try {
          return { ...(await getMember(member)), error: null };
        } catch (error) {
          return {
            ...member,
            totalSolved: null,
            todaySolved: null,
            todayProblemNumbers: [],
            todayDataAvailable: false,
            error: error.message
          };
        }
      }));

      return sendJson(res, 200, {
        members,
        updatedAt: new Date().toISOString(),
        timeZone: 'Asia/Kolkata'
      });
    }

    if (pathname === '/api/admin/login' && req.method === 'POST') {
      if (!checkOrigin(req)) {
        return sendJson(res, 403, { error: 'Invalid request origin.' });
      }

      const ip = req.socket.remoteAddress || 'unknown';
      const attempt = loginAttempts.get(ip) || { count: 0, blockedUntil: 0 };

      if (attempt.blockedUntil > Date.now()) {
        return sendJson(res, 429, {
          error: 'Too many attempts. Try again later.'
        });
      }

      const { password } = await readBody(req);

      if (typeof password !== 'string' || password.length > 200) {
        return sendJson(res, 400, { error: 'Invalid password.' });
      }

      if (!await checkPassword(password)) {
        attempt.count++;

        if (attempt.count >= 5) {
          attempt.count = 0;
          attempt.blockedUntil = Date.now() + 15 * 60 * 1000;
        }

        loginAttempts.set(ip, attempt);

        return sendJson(res, 401, { error: 'Incorrect password.' });
      }

      loginAttempts.delete(ip);

      const token = randomBytes(32).toString('hex');

      sessions.set(token, {
        expires: Date.now() + SESSION_DURATION
      });

      res.setHeader(
        'Set-Cookie',
        `error404_session=${token}; ${cookieOptions()}`
      );

      return sendJson(res, 200, { success: true });
    }

    if (pathname === '/api/admin/session' && req.method === 'GET') {
      return sendJson(res, 200, {
        authenticated: Boolean(getSession(req))
      });
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
      if (!checkOrigin(req)) {
        return sendJson(res, 403, { error: 'Invalid request origin.' });
      }

      const token = getCookie(req, 'error404_session');
      if (token) sessions.delete(token);

      res.setHeader(
        'Set-Cookie',
        'error404_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'
      );

      return sendJson(res, 200, { success: true });
    }

    if (pathname.startsWith('/api/admin/')) {
      if (!getSession(req)) {
        return sendJson(res, 401, { error: 'Please log in as admin.' });
      }

      if (req.method !== 'GET' && !checkOrigin(req)) {
        return sendJson(res, 403, { error: 'Invalid request origin.' });
      }

      if (pathname === '/api/admin/members' && req.method === 'GET') {
        return sendJson(res, 200, { members: team });
      }

      if (pathname === '/api/admin/members' && req.method === 'POST') {
        const { name, username } = await readBody(req);

        if (
          typeof name !== 'string' ||
          typeof username !== 'string' ||
          name.trim().length < 1 ||
          name.trim().length > 60 ||
          !/^[A-Za-z0-9_-]{1,50}$/.test(username.trim())
        ) {
          return sendJson(res, 400, {
            error: 'Enter a valid name and LeetCode username.'
          });
        }

        const cleanName = name.trim();
        const cleanUsername = username.trim();

        if (team.length >= 50) {
          return sendJson(res, 400, { error: 'Team member limit reached.' });
        }

        if (team.some(m =>
          m.username.toLowerCase() === cleanUsername.toLowerCase()
        )) {
          return sendJson(res, 409, { error: 'This member already exists.' });
        }

        team.push({ name: cleanName, username: cleanUsername });
        await saveTeam();

        return sendJson(res, 201, { success: true, members: team });
      }

      const match = pathname.match(/^\/api\/admin\/members\/([^/]+)$/);

      if (match && req.method === 'DELETE') {
        const username = decodeURIComponent(match[1]);
        const originalLength = team.length;

        team = team.filter(m => m.username !== username);

        if (team.length === originalLength) {
          return sendJson(res, 404, { error: 'Member not found.' });
        }

        await saveTeam();

        return sendJson(res, 200, { success: true, members: team });
      }

      return sendJson(res, 404, { error: 'Admin route not found.' });
    }

    const publicFiles = new Set([
      'index.html',
      'app.js',
      'styles.css',
      'admin.html',
      'admin.js',
      'admin.css'
    ]);

    const file = pathname === '/' ? 'index.html' : pathname.slice(1);

    if (!publicFiles.has(file)) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }

    const content = await readFile(path.join(root, file));

    const contentType = file.endsWith('.css')
      ? 'text/css; charset=utf-8'
      : file.endsWith('.js')
        ? 'text/javascript; charset=utf-8'
        : 'text/html; charset=utf-8';

    res.writeHead(200, { 'content-type': contentType });
    return res.end(content);

  } catch (error) {
    console.error(error);

    if (!res.headersSent) {
      return sendJson(res, 500, {
        error: 'Server error. Please try again.'
      });
    }

    res.end();
  }
});

await loadTeam();

server.listen(PORT, HOST, () => {
  console.log(`Error 404 tracker available at http://${HOST}:${PORT}`);
});
