import { ChildProcess, execFileSync, spawn } from 'node:child_process';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;

interface ServerVmLog {
  id: number;
  timestamp: string;
  source: 'qemu' | 'kernel' | 'init' | 'user' | 'system';
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
}

let activeQemuProc: ChildProcess | null = null;
let activeQemuPid: number | null = null;
let lastExitCode: number | null = null;
let nextLogId = 1;
const serverVmLogs: ServerVmLog[] = [];

function pushServerLog(
  source: ServerVmLog['source'],
  level: ServerVmLog['level'],
  message: string
) {
  serverVmLogs.unshift({
    id: nextLogId++,
    timestamp: new Date().toTimeString().slice(0, 8),
    source,
    level,
    message,
  });
  if (serverVmLogs.length > 300) {
    serverVmLogs.length = 300;
  }
}

function findQemuBinary(): { path: string | null; version: string | null } {
  try {
    const resolved = execFileSync('which', ['qemu-system-aarch64'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    if (!resolved) return { path: null, version: null };
    const versionOut = execFileSync(resolved, ['--version'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')[0]
      .trim();
    return { path: resolved, version: versionOut || null };
  } catch {
    return { path: null, version: null };
  }
}

function isKvmAccessible(): boolean {
  try {
    fs.accessSync('/dev/kvm', fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe80')) return true;
    if (norm.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(norm.replace('::ffff:', ''));
    }
    return false;
  }
  return true;
}

async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid URL format');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP/HTTPS protocols are allowed');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local hosts are not permitted');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private IP addresses are not permitted');
    }
  } else {
    const resolved = await dns.lookup(hostname, { all: true });
    if (!resolved.length || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
      throw new Error('Host resolves to a restricted address');
    }
  }
  return parsed;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSafePageData(html: string, baseUrl: string) {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');

  const titleMatch = cleaned.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/<[^>]+>/g, '')) : baseUrl;

  const descMatch =
    cleaned.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    cleaned.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  const description = descMatch ? decodeEntities(descMatch[1]) : '';

  const headings: string[] = [];
  const headingRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hMatch: RegExpExecArray | null;
  while ((hMatch = headingRegex.exec(cleaned)) !== null && headings.length < 10) {
    const text = decodeEntities(hMatch[1].replace(/<[^>]+>/g, ''));
    if (text.length > 2) headings.push(text);
  }

  const paragraphs: string[] = [];
  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/gi;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(cleaned)) !== null && paragraphs.length < 16) {
    const text = decodeEntities(pMatch[1].replace(/<[^>]+>/g, ''));
    if (text.length > 24) paragraphs.push(text);
  }

  const links: { text: string; url: string }[] = [];
  const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let aMatch: RegExpExecArray | null;
  const seenUrls = new Set<string>();
  while ((aMatch = linkRegex.exec(cleaned)) !== null && links.length < 14) {
    try {
      const resolved = new URL(aMatch[1], baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
      const text = decodeEntities(aMatch[2].replace(/<[^>]+>/g, ''));
      if (text.length < 2 || seenUrls.has(resolved.href)) continue;
      seenUrls.add(resolved.href);
      links.push({ text: text.slice(0, 70), url: resolved.href });
    } catch {
      // Ignore malformed relative href
    }
  }

  return { title, description, headings, paragraphs, links };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/vm/capabilities', (_req, res) => {
    const qemu = findQemuBinary();
    const ndkHome = process.env.ANDROID_NDK_HOME || null;
    res.json({
      hostArch: process.arch,
      hostPlatform: process.platform,
      qemuInstalled: Boolean(qemu.path),
      qemuBinaryPath: qemu.path,
      qemuVersion: qemu.version,
      kvmAvailable: isKvmAccessible(),
      androidNdkInstalled: Boolean(ndkHome && fs.existsSync(ndkHome)),
      vmRunning: Boolean(activeQemuProc && activeQemuProc.exitCode === null && !activeQemuProc.killed),
      vmPid: activeQemuPid,
      lastExitCode,
    });
  });

  app.get('/api/vm/logs', (_req, res) => {
    const running = Boolean(activeQemuProc && activeQemuProc.exitCode === null && !activeQemuProc.killed);
    res.json({
      running,
      pid: running ? activeQemuPid : null,
      lastExitCode,
      logs: serverVmLogs,
    });
  });

  app.post('/api/vm/start', (req, res) => {
    const qemu = findQemuBinary();
    if (!qemu.path) {
      const msg =
        'qemu-system-aarch64 is not installed in this preview container. Real VM execution requires compiling and running the native Android APK via GitHub Actions or installing qemu-system-aarch64 on the host.';
      pushServerLog('qemu', 'error', msg);
      res.status(422).json({ error: msg });
      return;
    }

    if (activeQemuProc && activeQemuProc.exitCode === null && !activeQemuProc.killed) {
      res.status(409).json({ error: `QEMU process already running (PID ${activeQemuPid})`, pid: activeQemuPid });
      return;
    }

    const { cpuCores = 4, ramMb = 2048, diskPath, kernelPath, initrdPath, accelerator = 'tcg-software' } = req.body || {};
    if (!diskPath || typeof diskPath !== 'string' || !fs.existsSync(diskPath)) {
      const msg = `Cannot start QEMU: guest disk image not found on host (${diskPath || 'unspecified'}).`;
      pushServerLog('qemu', 'error', msg);
      res.status(422).json({ error: msg });
      return;
    }

    const useKvm = accelerator === 'kvm' && isKvmAccessible();
    const args = [
      '-machine',
      'virt,gic-version=3',
      '-accel',
      useKvm ? 'kvm' : 'tcg,thread=multi',
      '-cpu',
      useKvm ? 'host' : 'cortex-a57',
      '-smp',
      String(Math.min(8, Math.max(1, Number(cpuCores) || 4))),
      '-m',
      `${Math.max(256, Number(ramMb) || 2048)}M`,
      '-nographic',
      '-serial',
      'stdio',
      '-drive',
      `if=none,id=hd0,file=${diskPath},format=qcow2`,
      '-device',
      'virtio-blk-pci,drive=hd0',
    ];

    if (kernelPath && typeof kernelPath === 'string' && fs.existsSync(kernelPath)) {
      args.push('-kernel', kernelPath);
      if (initrdPath && typeof initrdPath === 'string' && fs.existsSync(initrdPath)) {
        args.push('-initrd', initrdPath);
      }
    }

    const proc = spawn(qemu.path, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    activeQemuProc = proc;
    activeQemuPid = proc.pid ?? null;
    lastExitCode = null;

    pushServerLog('qemu', 'info', `Spawned ${qemu.path} (PID ${activeQemuPid}) ${args.join(' ')}`);

    proc.stdout?.on('data', (chunk: Buffer) => {
      chunk
        .toString('utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((line) => pushServerLog('kernel', 'info', line));
    });

    proc.stderr?.on('data', (chunk: Buffer) => {
      chunk
        .toString('utf8')
        .split(/\r?\n/)
        .filter(Boolean)
        .forEach((line) => pushServerLog('qemu', 'warn', line));
    });

    proc.on('exit', (code) => {
      lastExitCode = code ?? -1;
      pushServerLog('qemu', code === 0 ? 'info' : 'error', `QEMU process exited with code ${lastExitCode}`);
      activeQemuProc = null;
      activeQemuPid = null;
    });

    res.json({ started: true, pid: activeQemuPid, args });
  });

  app.post('/api/vm/stop', (_req, res) => {
    if (!activeQemuProc || activeQemuProc.exitCode !== null) {
      res.status(400).json({ error: 'No active QEMU process is running.' });
      return;
    }
    const pid = activeQemuPid;
    activeQemuProc.kill('SIGTERM');
    pushServerLog('qemu', 'warn', `Sent SIGTERM to QEMU process PID ${pid}`);
    res.json({ stopped: true, pid });
  });

  app.post('/api/vm/command', (req, res) => {
    const cmd = typeof req.body?.command === 'string' ? req.body.command : '';
    if (!cmd.trim()) {
      res.status(400).json({ error: 'Command is required' });
      return;
    }
    if (!activeQemuProc || activeQemuProc.exitCode !== null || !activeQemuProc.stdin?.writable) {
      const msg = 'Cannot execute command: no live QEMU process is running.';
      pushServerLog('system', 'error', msg);
      res.status(409).json({ error: msg });
      return;
    }
    activeQemuProc.stdin.write(`${cmd}\n`);
    pushServerLog('user', 'info', `> ${cmd}`);
    res.json({ sent: true });
  });

  // Live Google-style search backed by Wikipedia + GitHub + DuckDuckGo public APIs
  app.get('/api/chrome/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Search query required' });
      return;
    }

    const isArabic = /[\u0600-\u06FF]/.test(q);
    const wikiHost = isArabic ? 'ar.wikipedia.org' : 'en.wikipedia.org';

    const results: {
      title: string;
      url: string;
      snippet: string;
      source: string;
    }[] = [];

    try {
      const [wikiResp, ddgResp, ghResp] = await Promise.allSettled([
        fetch(
          `https://${wikiHost}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
            q
          )}&format=json&srlimit=5`,
          { signal: AbortSignal.timeout(5000) }
        ).then((r) => r.json()),
        fetch(
          `https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`,
          { signal: AbortSignal.timeout(4500) }
        ).then((r) => r.json()),
        fetch(
          `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=3`,
          {
            headers: { 'User-Agent': 'DroidForge-Chrome-Emulator' },
            signal: AbortSignal.timeout(4500),
          }
        ).then((r) => r.json()),
      ]);

      if (ddgResp.status === 'fulfilled' && ddgResp.value?.AbstractText) {
        results.push({
          title: ddgResp.value.Heading || q,
          url: ddgResp.value.AbstractURL || `https://${wikiHost}/wiki/${encodeURIComponent(q)}`,
          snippet: ddgResp.value.AbstractText,
          source: ddgResp.value.AbstractSource || 'Instant Answer',
        });
      }

      if (wikiResp.status === 'fulfilled' && Array.isArray(wikiResp.value?.query?.search)) {
        for (const item of wikiResp.value.query.search) {
          const cleanSnippet = decodeEntities(String(item.snippet || '').replace(/<[^>]+>/g, ''));
          results.push({
            title: String(item.title),
            url: `https://${wikiHost}/wiki/${encodeURIComponent(String(item.title).replace(/ /g, '_'))}`,
            snippet: cleanSnippet,
            source: 'Wikipedia',
          });
        }
      }

      if (ghResp.status === 'fulfilled' && Array.isArray(ghResp.value?.items)) {
        for (const repo of ghResp.value.items) {
          results.push({
            title: String(repo.full_name),
            url: String(repo.html_url),
            snippet: String(repo.description || 'GitHub repository'),
            source: `GitHub · ★ ${repo.stargazers_count}`,
          });
        }
      }

      res.json({ query: q, results });
    } catch {
      res.status(502).json({ error: 'Failed to reach search providers', results: [] });
    }
  });

  // Safe server-side webpage reader for Chrome inside emulator
  app.get('/api/chrome/page', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'URL parameter required' });
      return;
    }

    try {
      const targetUrl = await validatePublicUrl(rawUrl);
      const response = await fetch(targetUrl.href, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(6500),
      });

      const finalParsed = await validatePublicUrl(response.url || targetUrl.href);
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        res.json({
          url: finalParsed.href,
          status: response.status,
          title: finalParsed.hostname,
          description: `Content-Type: ${contentType || 'unknown'}`,
          headings: [],
          paragraphs: ['Non-HTML resource loaded cleanly from remote server.'],
          links: [],
        });
        return;
      }

      const rawText = await response.text();
      const bounded = rawText.slice(0, 600_000);
      const extracted = extractSafePageData(bounded, finalParsed.href);

      res.json({
        url: finalParsed.href,
        status: response.status,
        ...extracted,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to load webpage',
      });
    }
  });

  // Sandboxed full visual HTML/CSS webpage proxy for Chrome inside emulator
  app.get('/api/chrome/frame', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).send('URL required');
      return;
    }

    try {
      const targetUrl = await validatePublicUrl(rawUrl);
      const response = await fetch(targetUrl.href, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 15; Pixel 9 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,*/*',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(7000),
      });

      const finalParsed = await validatePublicUrl(response.url || targetUrl.href);
      const contentType = response.headers.get('content-type') || 'text/html';
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        res.status(200).type('text/plain').send(`Loaded resource (${contentType}): ${finalParsed.href}`);
        return;
      }

      let html = (await response.text()).slice(0, 750_000);

      // Strip scripts, meta refresh, and inline event attributes; enforce script-src 'none' CSP
      html = html
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
        .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
        .replace(/<meta[^>]+http-equiv=["']?(?:content-security-policy|refresh)["']?[^>]*>/gi, '');

      // Rewrite anchor hrefs so navigating links inside Chrome keeps browsing inside /api/chrome/frame
      html = html.replace(/<a([^>]+?)href=["']([^"']+)["']/gi, (_m, attrs: string, href: string) => {
        try {
          if (href.startsWith('#')) return `<a${attrs}href="${href}"`;
          const resolved = new URL(href, finalParsed.href);
          if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
            return `<a${attrs}href="#"`;
          }
          return `<a${attrs}href="/api/chrome/frame?url=${encodeURIComponent(resolved.href)}"`;
        } catch {
          return `<a${attrs}href="#"`;
        }
      });

      const baseTag = `<base href="${finalParsed.href}">`;
      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${baseTag}`);
      } else {
        html = `<head>${baseTag}</head>\n${html}`;
      }

      res
        .status(200)
        .setHeader('Content-Type', 'text/html; charset=utf-8')
        .setHeader(
          'Content-Security-Policy',
          "default-src 'self' https: http: data: blob:; script-src 'none'; style-src 'self' https: http: 'unsafe-inline'; img-src * data: blob:;"
        )
        .send(html);
    } catch (err) {
      res
        .status(400)
        .setHeader('Content-Type', 'text/plain; charset=utf-8')
        .send(err instanceof Error ? err.message : 'Unable to load webpage');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DroidForge server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
