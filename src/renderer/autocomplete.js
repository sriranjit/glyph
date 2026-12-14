'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  /* ========================================================================
     Curated Syntax Dictionaries (SQL, Terminal/Shell, Java)
     ======================================================================== */
  const mkList = (items, kind, hint) => items.map((label) => ({ label, kind, hint: hint || '' }));

  const SQL_ITEMS = [
    ...mkList([
      'SELECT', 'SELECT DISTINCT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'IN', 'NOT IN',
      'BETWEEN', 'LIKE', 'ILIKE', 'IS NULL', 'IS NOT NULL', 'EXISTS', 'NOT EXISTS',
      'INNER JOIN', 'LEFT JOIN', 'LEFT OUTER JOIN', 'RIGHT JOIN', 'RIGHT OUTER JOIN',
      'FULL OUTER JOIN', 'CROSS JOIN', 'JOIN', 'ON', 'USING',
      'GROUP BY', 'HAVING', 'ORDER BY', 'ASC', 'DESC', 'NULLS FIRST', 'NULLS LAST',
      'LIMIT', 'OFFSET', 'FETCH FIRST', 'UNION', 'UNION ALL', 'INTERSECT', 'EXCEPT',
      'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM', 'TRUNCATE TABLE',
      'CREATE TABLE', 'CREATE TABLE IF NOT EXISTS', 'CREATE OR REPLACE VIEW', 'CREATE VIEW',
      'CREATE INDEX', 'CREATE UNIQUE INDEX', 'ALTER TABLE', 'ADD COLUMN', 'DROP COLUMN',
      'DROP TABLE', 'DROP TABLE IF EXISTS', 'DROP VIEW', 'DROP INDEX',
      'PRIMARY KEY', 'FOREIGN KEY', 'REFERENCES', 'UNIQUE', 'DEFAULT', 'CHECK', 'CONSTRAINT',
      'NOT NULL', 'AUTO_INCREMENT', 'SERIAL', 'GENERATED ALWAYS AS',
      'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'AS', 'DISTINCT', 'WITH', 'RECURSIVE',
      'OVER', 'PARTITION BY', 'RETURNING', 'ON CONFLICT', 'DO UPDATE SET', 'DO NOTHING',
      'BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT', 'EXPLAIN', 'EXPLAIN ANALYZE', 'GRANT', 'REVOKE'
    ], 'kw', 'SQL'),
    ...mkList([
      'COUNT()', 'SUM()', 'AVG()', 'MIN()', 'MAX()', 'COALESCE()', 'NULLIF()', 'IFNULL()',
      'CAST()', 'CONVERT()', 'ROW_NUMBER()', 'RANK()', 'DENSE_RANK()', 'NTILE()',
      'LAG()', 'LEAD()', 'FIRST_VALUE()', 'LAST_VALUE()', 'STRING_AGG()', 'GROUP_CONCAT()',
      'ARRAY_AGG()', 'JSON_AGG()', 'JSONB_BUILD_OBJECT()', 'JSON_EXTRACT()',
      'DATE_TRUNC()', 'DATE_PART()', 'EXTRACT()', 'NOW()', 'CURRENT_TIMESTAMP', 'CURRENT_DATE',
      'LOWER()', 'UPPER()', 'TRIM()', 'LTRIM()', 'RTRIM()', 'LENGTH()', 'SUBSTRING()',
      'REPLACE()', 'CONCAT()', 'CONCAT_WS()', 'SPLIT_PART()', 'ROUND()', 'FLOOR()', 'CEIL()', 'ABS()'
    ], 'fn', 'SQL fn'),
    ...mkList([
      'VARCHAR', 'CHAR', 'TEXT', 'INTEGER', 'INT', 'BIGINT', 'SMALLINT', 'NUMERIC',
      'DECIMAL', 'FLOAT', 'DOUBLE PRECISION', 'BOOLEAN', 'DATE', 'TIME', 'TIMESTAMP',
      'TIMESTAMPTZ', 'INTERVAL', 'UUID', 'JSON', 'JSONB', 'BYTEA', 'BLOB'
    ], 'type', 'SQL type')
  ];

  const TERMINAL_ITEMS = [
    ...mkList([
      'if', 'then', 'elif', 'else', 'fi', 'for', 'while', 'until', 'do', 'done',
      'case', 'esac', 'in', 'function', 'local', 'export', 'unset', 'readonly',
      'declare', 'return', 'exit', 'break', 'continue', 'source', 'alias', 'unalias',
      'echo', 'printf', 'read', 'set', 'shift', 'trap', 'eval', 'exec', 'test', 'true', 'false'
    ], 'kw', 'Shell'),
    ...mkList([
      'ls', 'cd', 'pwd', 'mkdir', 'rmdir', 'rm', 'cp', 'mv', 'touch', 'cat', 'tac',
      'head', 'tail', 'less', 'more', 'grep', 'egrep', 'fgrep', 'rg', 'find', 'fd',
      'locate', 'which', 'whereis', 'chmod', 'chown', 'chgrp', 'ln', 'stat', 'file',
      'du', 'df', 'free', 'top', 'htop', 'ps', 'pgrep', 'pkill', 'kill', 'killall',
      'nohup', 'jobs', 'bg', 'fg', 'sudo', 'su', 'whoami', 'id', 'uname', 'hostname',
      'uptime', 'dmesg', 'systemctl', 'journalctl', 'service', 'crontab',
      'apt', 'apt-get', 'dpkg', 'snap', 'yum', 'dnf', 'brew', 'pacman',
      'tar', 'gzip', 'gunzip', 'zip', 'unzip', 'curl', 'wget', 'ssh', 'scp', 'sftp', 'rsync',
      'ping', 'traceroute', 'dig', 'nslookup', 'netstat', 'ss', 'ip', 'ifconfig', 'lsof',
      'iptables', 'ufw', 'git', 'docker', 'docker-compose', 'kubectl', 'helm', 'terraform',
      'ansible', 'nginx', 'apache2', 'psql', 'mysql', 'sqlite3', 'redis-cli', 'mongosh',
      'node', 'npm', 'npx', 'yarn', 'pnpm', 'python3', 'pip', 'pip3', 'java', 'javac',
      'mvn', 'gradle', 'go', 'cargo', 'rustc', 'gcc', 'make', 'cmake',
      'awk', 'sed', 'cut', 'sort', 'uniq', 'wc', 'tr', 'tee', 'xargs', 'diff', 'patch',
      'jq', 'yq', 'openssl', 'base64', 'sha256sum', 'md5sum', 'env', 'printenv',
      'history', 'clear', 'date', 'cal', 'sleep', 'watch', 'timeout', 'screen', 'tmux'
    ], 'cmd', 'CLI'),
    ...mkList([
      '--help', '--version', '--verbose', '--quiet', '--force', '--recursive', '--all',
      '--format', '--output', '--input', '--file', '--config', '--port', '--host',
      '--user', '--password', '--dry-run', '--no-cache', '--watch', '--json', '--pretty',
      '--color', '--ignore-case', '--line-number', '--count', '--follow', '--lines',
      '--delete', '--prune', '--detach', '--interactive', '--tty', '--name', '--namespace',
      '--context', '--apply', '--status', '--restart', '--reload', '--enable', '--disable'
    ], 'flag', 'Flag')
  ];

  const JAVA_ITEMS = [
    ...mkList([
      'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
      'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
      'finally', 'float', 'for', 'if', 'implements', 'import', 'instanceof', 'int',
      'interface', 'long', 'native', 'new', 'null', 'package', 'private', 'protected',
      'public', 'record', 'return', 'sealed', 'permits', 'non-sealed', 'short', 'static',
      'strictfp', 'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient',
      'true', 'false', 'try', 'var', 'void', 'volatile', 'while', 'yield'
    ], 'kw', 'Java'),
    ...mkList([
      'String', 'StringBuilder', 'StringBuffer', 'Object', 'Integer', 'Long', 'Double',
      'Float', 'Boolean', 'Character', 'Byte', 'Short', 'Number', 'BigDecimal', 'BigInteger',
      'Math', 'System', 'Runtime', 'Thread', 'Runnable', 'Callable',
      'List', 'ArrayList', 'LinkedList', 'Set', 'HashSet', 'LinkedHashSet', 'TreeSet',
      'Map', 'HashMap', 'LinkedHashMap', 'TreeMap', 'ConcurrentHashMap',
      'Queue', 'Deque', 'ArrayDeque', 'PriorityQueue', 'Collection', 'Collections', 'Arrays',
      'Objects', 'Optional', 'Stream', 'Collectors', 'Comparator', 'Function', 'Predicate',
      'Consumer', 'Supplier', 'BiFunction', 'CompletableFuture', 'ExecutorService', 'Executors',
      'LocalDate', 'LocalTime', 'LocalDateTime', 'ZonedDateTime', 'Instant', 'Duration',
      'Period', 'DateTimeFormatter', 'Path', 'Paths', 'Files', 'File',
      'InputStream', 'OutputStream', 'BufferedReader', 'BufferedWriter', 'PrintWriter', 'Scanner',
      'Pattern', 'Matcher', 'UUID', 'Exception', 'RuntimeException', 'IllegalArgumentException',
      'IllegalStateException', 'NullPointerException', 'IOException',
      'UnsupportedOperationException', 'IndexOutOfBoundsException', 'Logger', 'LoggerFactory'
    ], 'type', 'Java type'),
    ...mkList([
      '@Override', '@Deprecated', '@SuppressWarnings', '@FunctionalInterface', '@SafeVarargs',
      '@Autowired', '@Service', '@Component', '@Repository', '@Controller', '@RestController',
      '@Configuration', '@Bean', '@Value', '@Qualifier', '@RequestMapping', '@GetMapping',
      '@PostMapping', '@PutMapping', '@DeleteMapping', '@PatchMapping', '@PathVariable',
      '@RequestParam', '@RequestBody', '@ResponseBody', '@ResponseStatus',
      '@Entity', '@Table', '@Id', '@GeneratedValue', '@Column', '@ManyToOne', '@OneToMany',
      '@OneToOne', '@ManyToMany', '@JoinColumn', '@Transactional',
      '@Test', '@BeforeEach', '@AfterEach', '@DisplayName',
      '@Data', '@Builder', '@Getter', '@Setter', '@NoArgsConstructor', '@AllArgsConstructor', '@Slf4j'
    ], 'ann', 'Annotation'),
    ...mkList([
      'System.out.println()',
      'System.err.println()',
      'public static void main(String[] args)',
      'public class ',
      'private final ',
      'private static final ',
      'throws Exception'
    ], 'snip', 'Snippet')
  ];

  const MAX_POPUP_ITEMS = 10;
  const WORD_WINDOW_HALF = 32000; // 64 KB window around caret -> < 0.8ms even on 60,000+ line files!

  let ed = null;
  let rt = null;
  let hooks = {};
  let popupEl = null;
  let isOpen = false;
  let items = [];
  let activeIdx = 0;
  let activeSurface = null; // 'code' | 'rich'
  let activeReplaceRange = null; // code: { start, end }, rich: { node, start, end }
  let lastTypingTs = 0;

  // Bounded document-word cache (avoids re-scanning on every consecutive keystroke!)
  let wordCacheKey = '';
  let wordCacheMap = new Map();

  function getConfig() {
    const cfg = typeof hooks.getConfig === 'function' ? hooks.getConfig() : null;
    if (!cfg) return { enabled: true, words: true, sql: true, terminal: true, java: true };
    return {
      enabled: cfg.enabled !== false,
      words: cfg.words !== false,
      sql: cfg.sql !== false,
      terminal: cfg.terminal !== false,
      java: cfg.java !== false
    };
  }

  function ensurePopup() {
    if (popupEl) return popupEl;
    popupEl = document.createElement('div');
    popupEl.className = 'ac-popup hide';
    popupEl.id = 'ac-popup';
    popupEl.setAttribute('role', 'listbox');
    popupEl.addEventListener('mousedown', (e) => {
      // Never steal focus from the editor when clicking a suggestion!
      e.preventDefault();
      const row = e.target.closest('.ac-item');
      if (!row) return;
      activeIdx = Number(row.dataset.acIdx) || 0;
      acceptSelected();
    });
    document.body.appendChild(popupEl);
    return popupEl;
  }

  function hide() {
    if (!isOpen && (!popupEl || popupEl.classList.contains('hide'))) return;
    isOpen = false;
    items = [];
    activeIdx = 0;
    activeSurface = null;
    activeReplaceRange = null;
    if (popupEl) {
      popupEl.classList.add('hide');
      popupEl.innerHTML = '';
    }
  }

  /** Extract unique words & counts from a bounded 64 KB window around caret (huge-file safe!) */
  function getDocumentWords(text, caretPos, currentWordStart, currentWordEnd) {
    if (!text) return [];
    const tabId = typeof hooks.getTabId === 'function' ? hooks.getTabId() : 'default';
    const winStart = Math.max(0, caretPos - WORD_WINDOW_HALF);
    const winEnd = Math.min(text.length, caretPos + WORD_WINDOW_HALF);
    const bucket = Math.floor(caretPos / 4096);
    const cacheKey = `${tabId}:${text.length}:${bucket}`;

    let counts = wordCacheMap;
    if (cacheKey !== wordCacheKey) {
      counts = new Map();
      const slice = (winStart === 0 && winEnd === text.length) ? text : text.slice(winStart, winEnd);
      const re = /[A-Za-z_][A-Za-z0-9_-]{2,48}/g;
      let m;
      let scanned = 0;
      while ((m = re.exec(slice)) !== null && scanned++ < 6000) {
        const w = m[0];
        counts.set(w, (counts.get(w) || 0) + 1);
      }
      wordCacheKey = cacheKey;
      wordCacheMap = counts;
    }

    const currentToken = text.slice(currentWordStart, currentWordEnd);
    const out = [];
    for (const [w, freq] of counts.entries()) {
      // Do not suggest the exact word being typed unless it appears elsewhere in the document!
      if (w === currentToken && freq <= 1) continue;
      out.push({ label: w, kind: 'word', hint: '', freq });
    }
    return out;
  }

  function extractCodePrefix(text, caretPos, langType) {
    const lineStart = text.lastIndexOf('\n', caretPos - 1) + 1;
    const before = text.slice(Math.max(lineStart, caretPos - 64), caretPos);
    let m = null;
    if (langType === 'java') {
      m = before.match(/(@[A-Za-z0-9_]*|[A-Za-z_][A-Za-z0-9_.]*)$/);
    } else if (langType === 'terminal') {
      m = before.match(/(--?[A-Za-z0-9_-]*|[A-Za-z_][A-Za-z0-9_.-]*)$/);
    } else if (langType === 'sql') {
      m = before.match(/([A-Za-z_][A-Za-z0-9_]*)$/);
    } else {
      m = before.match(/([A-Za-z_][A-Za-z0-9_-]*)$/);
    }
    if (!m) return { prefix: '', start: caretPos, end: caretPos, wordEnd: caretPos };
    const prefix = m[1];
    const start = caretPos - prefix.length;
    let wordEnd = caretPos;
    while (wordEnd < text.length && /[A-Za-z0-9_-]/.test(text[wordEnd])) wordEnd++;
    return { prefix, start, end: caretPos, wordEnd };
  }

  function rankSuggestions(prefix, candidates, force) {
    const q = prefix.toLowerCase();
    const seen = new Map();

    for (const item of candidates) {
      const label = item.label;
      const lower = label.toLowerCase();
      // Skip identical match when auto-triggered (unless user pressed Ctrl+Space)
      if (!force && q && lower === q && label === prefix) continue;

      let score = 0;
      if (!q) {
        score = item.kind === 'word' ? 10 : 50;
      } else if (label.startsWith(prefix)) {
        score = 120 - Math.min(40, label.length - prefix.length);
      } else if (lower.startsWith(q)) {
        score = 100 - Math.min(40, label.length - prefix.length);
      } else {
        // Match camelCase / word boundary or substring for longer prefixes
        const idx = lower.indexOf(q);
        if (idx > 0 && (q.length >= 2 || force)) {
          const prevCh = label[idx - 1];
          const isBoundary = prevCh === ' ' || prevCh === '_' || prevCh === '-' || prevCh === '.' || (label[idx] >= 'A' && label[idx] <= 'Z');
          score = isBoundary ? 72 - idx : 42 - idx;
        } else {
          continue;
        }
      }

      // Boost language-native syntax slightly ahead of generic document words
      if (item.kind !== 'word') score += 18;
      else if (item.freq > 1) score += Math.min(12, item.freq * 2);

      const dedupeKey = lower;
      const prev = seen.get(dedupeKey);
      if (!prev || score > prev.score || (score === prev.score && prev.kind === 'word' && item.kind !== 'word')) {
        seen.set(dedupeKey, { ...item, score });
      }
    }

    return [...seen.values()]
      .sort((a, b) => b.score - a.score || a.label.length - b.label.length || a.label.localeCompare(b.label))
      .slice(0, MAX_POPUP_ITEMS);
  }

  function highlightMatchHtml(label, prefix) {
    const esc = Glyph.Syntax.escHtml;
    if (!prefix) return esc(label);
    const idx = label.toLowerCase().indexOf(prefix.toLowerCase());
    if (idx < 0) return esc(label);
    return (
      esc(label.slice(0, idx)) +
      '<span class="ac-match">' + esc(label.slice(idx, idx + prefix.length)) + '</span>' +
      esc(label.slice(idx + prefix.length))
    );
  }

  function renderPopup(prefix, coords) {
    const pop = ensurePopup();
    if (!items.length || !coords) {
      hide();
      return;
    }
    const kindLabels = {
      kw: 'KW',
      fn: 'FN',
      type: 'TYPE',
      cmd: 'CMD',
      flag: 'FLAG',
      ann: 'ANN',
      snip: 'SNIP',
      word: 'WORD'
    };

    const rowsHtml = items
      .map(
        (it, idx) => `
        <div class="ac-item${idx === activeIdx ? ' active' : ''}" data-ac-idx="${idx}" role="option" aria-selected="${idx === activeIdx}">
          <span class="ac-kind ${it.kind}">${kindLabels[it.kind] || 'WORD'}</span>
          <span class="ac-label">${highlightMatchHtml(it.label, prefix)}</span>
          ${it.hint ? `<span class="ac-hint">${Glyph.Syntax.escHtml(it.hint)}</span>` : ''}
        </div>
      `
      )
      .join('');

    pop.innerHTML = rowsHtml + '<div class="ac-footer"><span>↑↓ Navigate · Tab / Enter Accept</span><span>Esc</span></div>';
    pop.classList.remove('hide');
    isOpen = true;

    // Position cleanly inside viewport using zero-layout arithmetic (NEVER forces synchronous 25,000+ line Blink layout after typing!)
    const popW = 260;
    const popH = Math.min(256, items.length * 29 + 34);
    const vw = global.innerWidth || 1200;
    const vh = global.innerHeight || 800;

    let left = coords.left;
    if (left + popW > vw - 12) left = Math.max(10, vw - popW - 12);
    let top = coords.bottom + 4;
    if (top + popH > vh - 28 && coords.top - popH - 6 > 10) {
      top = coords.top - popH - 4;
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function updateActiveRowDom() {
    if (!popupEl || !isOpen) return;
    popupEl.querySelectorAll('.ac-item').forEach((row, idx) => {
      const on = idx === activeIdx;
      row.classList.toggle('active', on);
      row.setAttribute('aria-selected', String(on));
      if (on) row.scrollIntoView({ block: 'nearest' });
    });
  }

  function acceptSelected() {
    if (!isOpen || !items.length || !activeReplaceRange) {
      hide();
      return false;
    }
    const chosen = items[activeIdx] || items[0];
    if (!chosen) {
      hide();
      return false;
    }
    const textToInsert = chosen.label;
    const caretBack = textToInsert.endsWith('()') ? 1 : 0;

    if (activeSurface === 'code' && ed) {
      const { start, end } = activeReplaceRange;
      const caretPos = start + textToInsert.length - caretBack;
      hide();
      Glyph.CodeEditor.replaceRange(start, end, textToInsert, caretPos, caretPos);
      return true;
    }

    if (activeSurface === 'rich' && rt) {
      const { node, start, end } = activeReplaceRange;
      hide();
      try {
        if (node && rt.contains(node) && node.nodeType === Node.TEXT_NODE) {
          const sel = global.getSelection();
          const r = document.createRange();
          r.setStart(node, Math.min(start, node.data.length));
          r.setEnd(node, Math.min(end, node.data.length));
          sel.removeAllRanges();
          sel.addRange(r);
          document.execCommand('insertText', false, textToInsert);
          if (typeof hooks.onRichAccepted === 'function') hooks.onRichAccepted();
          return true;
        }
      } catch {}
    }

    hide();
    return false;
  }

  function triggerCode(force = false) {
    if (!ed) return false;
    const cfg = getConfig();
    if (!cfg.enabled) { hide(); return false; }

    const s = ed.selectionStart || 0;
    const e = ed.selectionEnd || 0;
    if (s !== e) { hide(); return false; }

    const langType = typeof hooks.getType === 'function' ? hooks.getType() : 'plain';
    const { prefix, start, end, wordEnd } = extractCodePrefix(ed.value, s, langType);

    const isSpecialShort =
      (langType === 'java' && prefix.startsWith('@') && prefix.length >= 1) ||
      (langType === 'terminal' && prefix.startsWith('--') && prefix.length >= 2);
    const minLen = force ? ((langType === 'sql' || langType === 'terminal' || langType === 'java') ? 0 : 1) : (isSpecialShort ? 1 : 2);
    if (prefix.length < minLen) {
      hide();
      return false;
    }

    const candidates = [];
    if (langType === 'sql' && cfg.sql) candidates.push(...SQL_ITEMS);
    if (langType === 'terminal' && cfg.terminal) candidates.push(...TERMINAL_ITEMS);
    if (langType === 'java' && cfg.java) candidates.push(...JAVA_ITEMS);
    if (cfg.words && (prefix.length >= 2 || force)) {
      candidates.push(...getDocumentWords(ed.value, s, start, wordEnd));
    }

    if (!candidates.length) {
      hide();
      return false;
    }

    const ranked = rankSuggestions(prefix, candidates, force);
    if (!ranked.length) {
      hide();
      return false;
    }

    const coords = Glyph.CodeEditor.getCaretViewportCoords(s);
    if (!coords) {
      hide();
      return false;
    }

    items = ranked;
    activeIdx = 0;
    activeSurface = 'code';
    activeReplaceRange = { start, end };
    renderPopup(prefix, coords);
    return true;
  }

  function triggerRich(force = false) {
    if (!rt) return false;
    const cfg = getConfig();
    if (!cfg.enabled || !cfg.words) { hide(); return false; }

    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed || !rt.contains(sel.anchorNode)) {
      hide();
      return false;
    }
    const node = sel.anchorNode;
    if (node.nodeType !== Node.TEXT_NODE) {
      hide();
      return false;
    }
    const offset = sel.anchorOffset;
    const before = node.data.slice(Math.max(0, offset - 64), offset);
    const m = before.match(/([A-Za-z_][A-Za-z0-9_-]*)$/);
    const prefix = m ? m[1] : '';
    if (prefix.length < (force ? 1 : 2)) {
      hide();
      return false;
    }

    const start = offset - prefix.length;
    const fullText = rt.textContent || '';
    const candidates = getDocumentWords(fullText, Math.min(fullText.length, offset), 0, 0)
      .filter((w) => w.label.toLowerCase() !== prefix.toLowerCase() || w.freq > 1);
    const ranked = rankSuggestions(prefix, candidates, force);
    if (!ranked.length) {
      hide();
      return false;
    }

    const r = sel.getRangeAt(0).cloneRange();
    let rect = r.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const parentEl = node.parentElement;
      if (parentEl) rect = parentEl.getBoundingClientRect();
    }
    if (!rect || (rect.top === 0 && rect.bottom === 0)) {
      hide();
      return false;
    }

    items = ranked;
    activeIdx = 0;
    activeSurface = 'rich';
    activeReplaceRange = { node, start, end: offset };
    renderPopup(prefix, { left: rect.left, top: rect.top, bottom: rect.bottom || rect.top + 20, lineHeight: rect.height || 20 });
    return true;
  }

  function trigger(force = false) {
    if (typeof hooks.isTracker === 'function' && hooks.isTracker()) {
      hide();
      return false;
    }
    if (typeof hooks.isRich === 'function' && hooks.isRich()) {
      return triggerRich(force);
    }
    return triggerCode(force);
  }

  function handleKeyDownCapture(e, surface) {
    // Ctrl+Space manually triggers Auto-Suggest
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'Space') {
      const cfg = getConfig();
      if (cfg.enabled) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (surface === 'rich') triggerRich(true);
        else triggerCode(true);
        return;
      }
    }

    if (isOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopImmediatePropagation();
        activeIdx = (activeIdx + 1) % items.length;
        updateActiveRowDom();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        updateActiveRowDom();
        return;
      }
      if ((e.key === 'Tab' || e.key === 'Enter') && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        acceptSelected();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        hide();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
        hide();
        return;
      }
    }

    // Track real user typing keys (ignore programmatic value mutations / Ctrl+Z / Ctrl+V)
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace')) {
      lastTypingTs = Date.now();
    }
  }

  function shouldAutoTriggerFromInput(e) {
    if (e && typeof e.inputType === 'string' && e.inputType) {
      return e.inputType === 'insertText' || e.inputType === 'deleteContentBackward';
    }
    return Date.now() - lastTypingTs < 180;
  }

  function init(elements, callbacks) {
    ed = elements.ed;
    rt = elements.rt;
    hooks = callbacks || {};

    if (ed) {
      ed.addEventListener('keydown', (e) => handleKeyDownCapture(e, 'code'), true);
      ed.addEventListener('input', (e) => {
        if (!shouldAutoTriggerFromInput(e)) {
          if (isOpen) hide();
          return;
        }
        triggerCode(false);
      });
      ed.addEventListener('scroll', hide, { passive: true });
      ed.addEventListener('blur', () => setTimeout(hide, 120));
      ed.addEventListener('mousedown', hide);
    }

    if (rt) {
      rt.addEventListener('keydown', (e) => handleKeyDownCapture(e, 'rich'), true);
      rt.addEventListener('input', (e) => {
        if (!shouldAutoTriggerFromInput(e)) {
          if (isOpen) hide();
          return;
        }
        triggerRich(false);
      });
      rt.addEventListener('scroll', hide, { passive: true });
      rt.addEventListener('blur', () => setTimeout(hide, 120));
      rt.addEventListener('mousedown', hide);
    }

    document.addEventListener('mousedown', (e) => {
      if (isOpen && popupEl && !popupEl.contains(e.target)) {
        hide();
      }
    });
  }

  Glyph.AutoComplete = {
    init,
    trigger,
    acceptSelected,
    hide,
    isOpen: () => isOpen,
    getItems: () => items.slice(),
    SQL_ITEMS,
    TERMINAL_ITEMS,
    JAVA_ITEMS
  };
})(window);
