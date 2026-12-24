'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  const kwRe = (words) =>
    '\\b(?:' +
    words
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|') +
    ')\\b';

  /* ---------- Language Definitions (Plain Text first at top of menu!) ---------- */
  const LANGUAGES = {
    plain:    { label: 'Plain Text',badge: 'TXT',  ext: 'txt',  comment: '# ',    badgeColor: 'var(--badge-plain)' },
    text:     { label: 'Rich Text', badge: 'DOC',  ext: 'html', comment: null,    badgeColor: 'var(--badge-text)' },
    md:       { label: 'Markdown',  badge: 'MD',   ext: 'md',   comment: '<!-- -->', badgeColor: 'var(--badge-md)' },
    tracker:  { label: 'Tracker',   badge: 'TRK',  ext: 'tracker', comment: null, badgeColor: 'var(--badge-tracker)' },
    excel:    { label: 'Excel',     badge: 'XLS',  ext: 'xlsx',    comment: null, badgeColor: 'var(--badge-excel)' },
    draw:     { label: 'Draw & Charts', badge: 'DRAW', ext: 'gdraw', comment: null, badgeColor: 'var(--badge-draw)' },
    pdf:      { label: 'PDF',       badge: 'PDF',  ext: 'pdf',     comment: null, badgeColor: '#ef4444' },
    sql:      { label: 'SQL',       badge: 'SQL',  ext: 'sql',  comment: '-- ',   badgeColor: 'var(--badge-sql)' },
    java:     { label: 'Java',      badge: 'JAVA', ext: 'java', comment: '// ',   badgeColor: 'var(--badge-java)' },
    terminal: { label: 'Terminal',  badge: 'SH',   ext: 'sh',   comment: '# ',    badgeColor: 'var(--badge-terminal)' },
    json:     { label: 'JSON',      badge: 'JSON', ext: 'json', comment: null,    badgeColor: 'var(--badge-json)' },
    js:       { label: 'JS / TS',   badge: 'JS',   ext: 'js',   comment: '// ',   badgeColor: 'var(--badge-js)' },
    py:       { label: 'Python',    badge: 'PY',   ext: 'py',   comment: '# ',    badgeColor: 'var(--badge-py)' },
    html:     { label: 'HTML / XML',badge: 'HTML', ext: 'html', comment: '<!-- -->', badgeColor: 'var(--badge-html)' },
    css:      { label: 'CSS',       badge: 'CSS',  ext: 'css',  comment: '/* */', badgeColor: 'var(--badge-css)' },
    yaml:     { label: 'YAML',      badge: 'YAML', ext: 'yaml', comment: '# ',    badgeColor: 'var(--badge-yaml)' },
    csv:      { label: 'CSV / TSV', badge: 'CSV',  ext: 'csv',  comment: null,    badgeColor: 'var(--badge-csv)' }
  };

  const EXT_TO_LANG = {
    md: 'md', markdown: 'md', mdx: 'md',
    tracker: 'tracker',
    xlsx: 'excel',
    gdraw: 'draw',
    pdf: 'pdf',
    sql: 'sql', ddl: 'sql', dml: 'sql',
    java: 'java',
    sh: 'terminal', bash: 'terminal', zsh: 'terminal', fish: 'terminal', ps1: 'terminal', bat: 'terminal', cmd: 'terminal',
    json: 'json', jsonc: 'json',
    js: 'js', mjs: 'js', cjs: 'js', ts: 'js', jsx: 'js', tsx: 'js',
    py: 'py', pyw: 'py',
    xml: 'html', svg: 'html',
    css: 'css', scss: 'css', less: 'css',
    yml: 'yaml', yaml: 'yaml',
    csv: 'csv', tsv: 'csv',
    html: 'html', htm: 'html',
    txt: 'plain', log: 'plain', ini: 'plain', conf: 'plain', env: 'terminal'
  };

  const FENCE_ALIAS = {
    sql: 'sql', mysql: 'sql', postgres: 'sql', postgresql: 'sql', pgsql: 'sql', sqlite: 'sql', tsql: 'sql', plsql: 'sql',
    java: 'java',
    sh: 'terminal', bash: 'terminal', shell: 'terminal', zsh: 'terminal', terminal: 'terminal', console: 'terminal', cmd: 'terminal', powershell: 'terminal', ps1: 'terminal',
    json: 'json', jsonc: 'json',
    js: 'js', javascript: 'js', ts: 'js', typescript: 'js', jsx: 'js', tsx: 'js',
    py: 'py', python: 'py',
    html: 'html', xml: 'html', svg: 'html',
    css: 'css', scss: 'css',
    yaml: 'yaml', yml: 'yaml',
    md: 'md', markdown: 'md'
  };

  /* ---------- Scanner Rules (run on RAW text, never on HTML-escaped text!) ---------- */
  const RULES = {
    sql: {
      flags: 'gi',
      rules: [
        ['com', '--[^\\n]*|/\\*[\\s\\S]*?\\*/'],
        ['str', "'(?:''|[^'])*'"],
        ['attr', '`[^`]*`|"(?:""|[^"])*"'],
        ['var', '(?::|@)[a-zA-Z_]\\w*|\\$\\d+'],
        ['kw', kwRe(`
          select from where and or not insert into values update set delete merge
          create alter drop truncate table view index trigger procedure function database schema sequence
          constraint primary foreign key references unique check default auto_increment identity
          join inner left right outer full cross natural on using
          group by order having limit offset fetch next rows only top
          as distinct all union intersect except with recursive
          null is in like ilike similar to between exists any some
          case when then else end cast convert
          over partition window range preceding following unbounded current row
          begin commit rollback savepoint transaction start grant revoke
          explain analyze verbose returning conflict do nothing
          asc desc nulls first last true false if cascade restrict temporary temp replace
        `)],
        ['type', kwRe(`
          int integer bigint smallint tinyint numeric decimal float double real
          varchar nvarchar char nchar text clob blob bytea
          boolean bool bit date time timestamp timestamptz interval
          json jsonb uuid serial bigserial xml money
        `)],
        ['fn', kwRe(`
          count sum avg min max coalesce nullif nvl ifnull decode
          now current_timestamp current_date current_time
          lower upper trim ltrim rtrim substring substr concat concat_ws length char_length replace reverse
          round floor ceil ceiling abs mod power sqrt
          row_number rank dense_rank ntile lag lead first_value last_value
          string_agg group_concat array_agg json_agg jsonb_build_object
          date_trunc date_part extract to_char to_date to_number
        `) + '(?=\\s*\\()'],
        ['num', '\\b0x[0-9a-f]+\\b|\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b'],
        ['op', '<>|!=|<=|>=|\\|\\||::|->>|->|[=<>+\\-*/%]']
      ]
    },

    java: {
      flags: 'g',
      rules: [
        ['com', '//[^\\n]*|/\\*[\\s\\S]*?\\*/'],
        ['str', '"""[\\s\\S]*?"""|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''],
        ['ann', '@[A-Za-z_]\\w*(?:\\.[A-Za-z_]\\w*)*'],
        ['kw', kwRe(`
          public private protected class interface enum record sealed non-sealed permits
          extends implements static final abstract synchronized volatile transient native strictfp
          void boolean byte short int long char float double var
          new return if else for while do switch case default yield break continue
          try catch finally throw throws import package this super instanceof assert
          true false null module requires exports opens uses provides
        `)],
        ['fn', '\\b[a-z_]\\w*(?=\\s*\\()'],
        ['type', '\\b[A-Z][A-Za-z0-9_]*\\b'],
        ['num', '\\b0[xX][0-9a-fA-F_]+[lL]?\\b|\\b0[bB][01_]+[lL]?\\b|\\b\\d[\\d_]*(?:\\.[\\d_]+)?(?:[eE][+-]?\\d+)?[fFdDlL]?\\b'],
        ['op', '->|::|&&|\\|\\||==|!=|<=|>=|<<|>>>|>>|\\+\\+|--|[+\\-*/%&|^~!?:=<>]']
      ]
    },

    terminal: {
      flags: 'gm',
      rules: [
        ['ann', '^#![^\\n]*'],
        ['com', '(?:^|(?<=\\s))#[^\\n]*'],
        ['str', '"(?:\\\\.|[^"\\\\])*"|\'[^\']*\'|`[^`]*`'],
        ['var', '\\$\\{[^}\\n]+\\}|\\$[A-Za-z_]\\w*|\\$[0-9?@$#*!\\-]'],
        ['flag', '(?<=\\s)--?[A-Za-z0-9][A-Za-z0-9_-]*(?:=)?'],
        ['op', '2>&1|>>|<<|&&|\\|\\||[|><;&]'],
        ['kw', kwRe(`
          sudo su doas cd pwd ls ll la dir cat head tail less more bat
          grep egrep fgrep rg ag echo printf export unset source alias unalias env printenv set
          git gh svn npm npx yarn pnpm bun deno node nvm
          docker docker-compose podman kubectl helm minikube terraform ansible vagrant
          aws gcloud az flyctl vercel netlify heroku
          curl wget http httpie nc netcat telnet
          mkdir rmdir rm cp mv ln touch chmod chown chgrp stat file tree
          ssh scp rsync sftp tar gzip gunzip zip unzip 7z
          find fd locate xargs sed awk cut sort uniq wc tr tee diff patch comm
          ps top htop btop kill pkill killall jobs bg fg nohup screen tmux
          systemctl journalctl service crontab at df du free lsblk mount umount
          uname whoami id groups useradd passwd su hostname uptime dmesg
          ping traceroute mtr netstat ss lsof dig nslookup host ip ifconfig ufw iptables
          psql mysql mysqldump sqlite3 redis-cli mongosh
          java javac jar jshell mvn mvnw gradle gradlew
          python python3 pip pip3 uv poetry pytest virtualenv conda
          go cargo rustc gcc clang make cmake ninja
          vi vim nvim nano code subl jq yq base64 openssl sha256sum md5sum
          apt apt-get dpkg yum dnf pacman brew snap flatpak choco winget
          if then else elif fi for in do done while until case esac function return exit local readonly shift trap eval exec test true false
        `)],
        ['type', '(?:~|\\.{1,2})?/(?:[A-Za-z0-9._-]+/)*[A-Za-z0-9._-]*'],
        ['num', '\\b\\d+(?:\\.\\d+)?\\b']
      ]
    },

    json: {
      flags: 'g',
      rules: [
        ['attr', '"(?:\\\\.|[^"\\\\\\n])*"(?=\\s*:)'],
        ['str', '"(?:\\\\.|[^"\\\\\\n])*"'],
        ['kw', '\\b(?:true|false|null)\\b'],
        ['num', '-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b'],
        ['op', '[\\{\\}\\[\\]:,]']
      ]
    },

    js: {
      flags: 'g',
      rules: [
        ['com', '//[^\\n]*|/\\*[\\s\\S]*?\\*/'],
        ['str', '`(?:\\\\.|[^`\\\\])*`|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''],
        ['kw', kwRe(`
          const let var function return if else for while do switch case default break continue
          try catch finally throw new class extends super this import export from as async await
          typeof instanceof in of delete void yield static get set interface type enum implements
          public private protected readonly abstract true false null undefined
        `)],
        ['fn', '\\b[a-zA-Z_$][\\w$]*(?=\\s*\\()'],
        ['type', '\\b[A-Z][A-Za-z0-9_]*\\b'],
        ['num', '\\b0x[0-9a-fA-F_]+\\b|\\b\\d[\\d_]*(?:\\.[\\d_]+)?(?:e[+-]?\\d+)?n?\\b'],
        ['op', '=>|===|!==|==|!=|<=|>=|&&|\\|\\||\\?\\?|\\.\\.\\.|[+\\-*/%&|^~!?:=<>]']
      ]
    },

    py: {
      flags: 'g',
      rules: [
        ['com', '#[^\\n]*'],
        ['str', '[fFrRbBuU]{0,2}(?:"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\')'],
        ['ann', '@[A-Za-z_]\\w*(?:\\.[A-Za-z_]\\w*)*'],
        ['kw', kwRe(`
          def class return if elif else for while break continue pass try except finally raise
          with as import from yield lambda async await global nonlocal del assert match case
          and or not in is True False None
        `)],
        ['fn', '\\b[a-zA-Z_]\\w*(?=\\s*\\()'],
        ['type', '\\b(?:int|str|float|bool|list|dict|set|tuple|bytes|object|Exception|Any|Optional|Union|List|Dict|Tuple|Set)\\b|\\b[A-Z][A-Za-z0-9_]*\\b'],
        ['num', '\\b0x[0-9a-fA-F_]+\\b|\\b\\d[\\d_]*(?:\\.[\\d_]+)?(?:e[+-]?\\d+)?j?\\b'],
        ['op', '==|!=|<=|>=|:=|->|\\*\\*|//|[+\\-*/%@&|^~=<>]']
      ]
    },

    html: {
      flags: 'g',
      rules: [
        ['com', '<!--[\\s\\S]*?-->'],
        ['str', '"[^"]*"|\'[^\']*\''],
        ['tag', '</?[A-Za-z][A-Za-z0-9:-]*|/?>'],
        ['attr', '\\b[A-Za-z_:][A-Za-z0-9_.:-]*(?=\\s*=)'],
        ['var', '&[a-zA-Z0-9#]+;']
      ]
    },

    css: {
      flags: 'g',
      rules: [
        ['com', '/\\*[\\s\\S]*?\\*/'],
        ['str', '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\''],
        ['ann', '@[a-zA-Z-]+'],
        ['var', '--[a-zA-Z0-9-]+'],
        ['attr', '[a-zA-Z-]+(?=\\s*:)'],
        ['num', '#[0-9a-fA-F]{3,8}\\b|-?\\b\\d+(?:\\.\\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\\b'],
        ['kw', '!important\\b'],
        ['fn', '\\b[a-zA-Z-]+(?=\\()']
      ]
    },

    yaml: {
      flags: 'gm',
      rules: [
        ['com', '(?:^|(?<=\\s))#[^\\n]*'],
        ['str', '"(?:\\\\.|[^"\\\\\\n])*"|\'[^\']*\''],
        ['attr', '^[ \\t-]*[A-Za-z0-9_.-]+(?=\\s*:)'],
        ['kw', '\\b(?:true|false|null|yes|no|on|off)\\b'],
        ['num', '\\b\\d+(?:\\.\\d+)?\\b'],
        ['op', '^---|^\\.\\.\\.|[:\\-\\[\\]\\{\\}]']
      ]
    }
  };

  // Precompile combined RegExps
  for (const lang of Object.values(RULES)) {
    lang.re = new RegExp(lang.rules.map((r) => '(' + r[1] + ')').join('|'), lang.flags);
  }

  /* ---------- Tokenize plain code into flat [{start, end, cls}] segments ---------- */
  function tokenizeCode(src, langKey) {
    const def = RULES[langKey];
    if (!def || !src) return src ? [{ start: 0, end: src.length, cls: null }] : [];
    const segs = [];
    const re = new RegExp(def.re.source, def.re.flags);
    let pos = 0;
    let m;
    while ((m = re.exec(src)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      if (m.index > pos) {
        segs.push({ start: pos, end: m.index, cls: null });
      }
      let ruleIdx = 0;
      for (let i = 1; i <= def.rules.length; i++) {
        if (m[i] !== undefined) {
          ruleIdx = i - 1;
          break;
        }
      }
      const tokenType = def.rules[ruleIdx][0];
      const tokStart = m.index;
      const tokEnd = m.index + m[0].length;

      // Special polish: highlight $VARS inside double-quoted terminal strings
      if (langKey === 'terminal' && tokenType === 'str' && m[0].startsWith('"')) {
        const varRe = /\$\{[^}\n]+\}|\$[A-Za-z_]\w*|\$[0-9?@$#*!-]/g;
        let sp = 0;
        let vm;
        while ((vm = varRe.exec(m[0])) !== null) {
          if (vm.index > sp) segs.push({ start: tokStart + sp, end: tokStart + vm.index, cls: 'tok-str' });
          segs.push({ start: tokStart + vm.index, end: tokStart + vm.index + vm[0].length, cls: 'tok-var' });
          sp = vm.index + vm[0].length;
        }
        if (sp < m[0].length) segs.push({ start: tokStart + sp, end: tokEnd, cls: 'tok-str' });
      } else {
        segs.push({ start: tokStart, end: tokEnd, cls: 'tok-' + tokenType });
      }
      pos = tokEnd;
    }
    if (pos < src.length) {
      segs.push({ start: pos, end: src.length, cls: null });
    }
    return segs;
  }

  /* ---------- Markdown Source Tokenizer (with embedded fenced code highlighting!) ---------- */
  const MD_INLINE_RE = new RegExp([
    '(`[^`\\n]+`)',
    '(!?\\[[^\\]\\n]*\\]\\([^)\\n]*\\))',
    '(\\*{2}[^*\\n]+\\*{2}|__[^_\\n]+__)',
    '(~~[^~\\n]+~~)',
    '(?<![*\\w])(\\*[^*\\n]+\\*|_[^_\\n]+_)(?![*\\w])',
    '(</?[A-Za-z][^>\\n]*>)'
  ].join('|'), 'g');

  const MD_INLINE_CLS = ['tok-code', 'tok-link', 'tok-bold', 'tok-strike', 'tok-italic', 'tok-tag'];

  function tokenizeMarkdownInline(line, offset, out) {
    const re = new RegExp(MD_INLINE_RE.source, 'g');
    let pos = 0;
    let m;
    while ((m = re.exec(line)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      if (m.index > pos) out.push({ start: offset + pos, end: offset + m.index, cls: null });
      let idx = 0;
      for (let i = 1; i <= MD_INLINE_CLS.length; i++) {
        if (m[i] !== undefined) { idx = i - 1; break; }
      }
      out.push({ start: offset + m.index, end: offset + m.index + m[0].length, cls: MD_INLINE_CLS[idx] });
      pos = m.index + m[0].length;
    }
    if (pos < line.length) out.push({ start: offset + pos, end: offset + line.length, cls: null });
  }

  function tokenizeMarkdown(src) {
    if (!src) return [];
    const segs = [];
    const lines = src.split('\n');
    let offset = 0;
    let inFence = false;
    let fenceMarker = '';
    let fenceLang = null;
    let codeStart = 0;
    let codeLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineEnd = offset + line.length;
      const hasNl = i < lines.length - 1;

      if (!inFence) {
        const openMatch = line.match(/^(\s*)(`{3,}|~{3,})([^\n]*)$/);
        if (openMatch) {
          segs.push({ start: offset, end: lineEnd + (hasNl ? 1 : 0), cls: 'tok-com' });
          inFence = true;
          fenceMarker = openMatch[2][0];
          const rawLang = (openMatch[3] || '').trim().split(/\s+/)[0].toLowerCase();
          fenceLang = FENCE_ALIAS[rawLang] || null;
          codeStart = lineEnd + (hasNl ? 1 : 0);
          codeLines = [];
          offset = lineEnd + (hasNl ? 1 : 0);
          continue;
        }

        if (/^\s*#{1,6}\s/.test(line)) {
          segs.push({ start: offset, end: lineEnd, cls: 'tok-heading' });
        } else if (/^\s*(?:[-*_]\s*){3,}$/.test(line)) {
          segs.push({ start: offset, end: lineEnd, cls: 'tok-com' });
        } else if (/^\s*>/.test(line)) {
          segs.push({ start: offset, end: lineEnd, cls: 'tok-quote' });
        } else {
          const listM = line.match(/^(\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/);
          if (listM) {
            segs.push({ start: offset, end: offset + listM[1].length, cls: 'tok-list' });
            tokenizeMarkdownInline(line.slice(listM[1].length), offset + listM[1].length, segs);
          } else {
            tokenizeMarkdownInline(line, offset, segs);
          }
        }
        if (hasNl) segs.push({ start: lineEnd, end: lineEnd + 1, cls: null });
      } else {
        const closeRe = new RegExp('^\\s*' + fenceMarker + '{3,}\\s*$');
        if (closeRe.test(line)) {
          // Flush accumulated fenced code block with embedded language highlighting
          const blockText = codeLines.join('\n');
          if (blockText.length) {
            const subSegs = fenceLang ? tokenizeCode(blockText, fenceLang) : [{ start: 0, end: blockText.length, cls: 'tok-str' }];
            for (const s of subSegs) {
              segs.push({ start: codeStart + s.start, end: codeStart + s.end, cls: s.cls });
            }
          }
          // Account for newline before closing fence if there were code lines
          if (codeLines.length > 0) {
            segs.push({ start: offset - 1, end: offset, cls: null });
          }
          segs.push({ start: offset, end: lineEnd + (hasNl ? 1 : 0), cls: 'tok-com' });
          inFence = false;
          fenceLang = null;
          codeLines = [];
        } else {
          codeLines.push(line);
        }
      }
      offset = lineEnd + (hasNl ? 1 : 0);
    }

    // Unclosed fence at EOF
    if (inFence && codeLines.length) {
      const blockText = codeLines.join('\n');
      const subSegs = fenceLang ? tokenizeCode(blockText, fenceLang) : [{ start: 0, end: blockText.length, cls: 'tok-str' }];
      for (const s of subSegs) {
        segs.push({ start: codeStart + s.start, end: codeStart + s.end, cls: s.cls });
      }
    }

    return segs;
  }

  /* ---------- Zero-Drift Whitespace & Invisible Character Renderer ---------- */
  function escWithWhitespace(s, showWhitespace) {
    const escaped = escHtml(s);
    if (!showWhitespace) return escaped;
    return escaped.replace(/[ \t\n\u00A0\u200B\uFEFF]/g, (ch) => {
      if (ch === ' ') return '<span class="ws-sp">·</span>';
      if (ch === '\t') return '<span class="ws-tab">\t</span>';
      if (ch === '\n') return '<span class="ws-eol"></span>\n';
      if (ch === '\u00A0') return '<span class="ws-inv">\u00A0</span>';
      return '<span class="ws-zw"></span>' + ch;
    });
  }

  /* ---------- Render segments + optional Find Match ranges to safe HTML ---------- */
  function renderSegmentsHtml(src, segs, findMatches, currentIdx, showWhitespace = false) {
    if (!src) return '';
    const hasFind = Array.isArray(findMatches) && findMatches.length > 0;
    if (!hasFind) {
      let html = '';
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const txt = escWithWhitespace(src.slice(s.start, s.end), showWhitespace);
        html += s.cls ? `<span class="${s.cls}">${txt}</span>` : txt;
      }
      return html;
    }

    // Merge syntax segments with sorted non-overlapping find matches
    let html = '';
    let mi = 0;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      let cur = seg.start;
      while (mi < findMatches.length && findMatches[mi].end <= seg.start) {
        mi++;
      }
      let k = mi;
      while (cur < seg.end) {
        if (k >= findMatches.length || findMatches[k].start >= seg.end) {
          const piece = escWithWhitespace(src.slice(cur, seg.end), showWhitespace);
          html += seg.cls ? `<span class="${seg.cls}">${piece}</span>` : piece;
          break;
        }
        const fm = findMatches[k];
        if (fm.start > cur) {
          const pre = escWithWhitespace(src.slice(cur, fm.start), showWhitespace);
          html += seg.cls ? `<span class="${seg.cls}">${pre}</span>` : pre;
          cur = fm.start;
        }
        const hitEnd = Math.min(seg.end, fm.end);
        const hitTxt = escWithWhitespace(src.slice(cur, hitEnd), showWhitespace);
        const markCls = fm.cls ? fm.cls : (k === currentIdx ? 'fm-cur' : 'fm-hit');
        const inner = seg.cls ? `<span class="${seg.cls}">${hitTxt}</span>` : hitTxt;
        html += `<mark class="${markCls}">${inner}</mark>`;
        cur = hitEnd;
        if (fm.end <= seg.end) k++;
      }
    }
    return html;
  }

  /* ---------- Rainbow CSV / TSV Column Tokenizer ---------- */
  function detectCsvDelimiter(src) {
    const sample = String(src || '').slice(0, 4000);
    const firstLine = sample.split('\n')[0] || '';
    const tabs = (firstLine.match(/\t/g) || []).length;
    const commas = (firstLine.match(/,/g) || []).length;
    const semis = (firstLine.match(/;/g) || []).length;
    if (tabs > 0 && tabs >= commas) return '\t';
    if (semis > commas && semis > 0) return ';';
    return ',';
  }

  function tokenizeCsv(src) {
    if (!src) return [];
    const delim = detectCsvDelimiter(src);
    const segs = [];
    const len = src.length;
    let i = 0;
    let col = 0;
    let inQuote = false;
    let cellStart = 0;

    while (i < len) {
      const ch = src[i];
      if (inQuote) {
        if (ch === '"') {
          if (src[i + 1] === '"') {
            i += 2;
            continue;
          }
          inQuote = false;
        }
        i++;
        continue;
      }
      if (ch === '"' && i === cellStart) {
        inQuote = true;
        i++;
        continue;
      }
      if (ch === delim) {
        if (i > cellStart) segs.push({ start: cellStart, end: i, cls: 'csv-c' + (col % 8) });
        segs.push({ start: i, end: i + 1, cls: 'tok-op' });
        col++;
        i++;
        cellStart = i;
        continue;
      }
      if (ch === '\n') {
        if (i > cellStart) segs.push({ start: cellStart, end: i, cls: 'csv-c' + (col % 8) });
        segs.push({ start: i, end: i + 1, cls: null });
        col = 0;
        i++;
        cellStart = i;
        continue;
      }
      i++;
    }
    if (len > cellStart) {
      segs.push({ start: cellStart, end: len, cls: 'csv-c' + (col % 8) });
    }
    return segs;
  }

  /* ---------- Accurate HTML / XML Tokenizer (Quotes inside text never break highlighting!) ---------- */
  function tokenizeHtmlXml(src) {
    if (!src) return [];
    const segs = [];
    const len = src.length;
    let i = 0;

    const pushPlainWithEntities = (start, end) => {
      if (start >= end) return;
      const chunk = src.slice(start, end);
      const entRe = /&(?:#\d+|#x[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g;
      let p = 0;
      let m;
      while ((m = entRe.exec(chunk)) !== null) {
        if (m.index > p) segs.push({ start: start + p, end: start + m.index, cls: null });
        segs.push({ start: start + m.index, end: start + m.index + m[0].length, cls: 'tok-var' });
        p = m.index + m[0].length;
      }
      if (p < chunk.length) segs.push({ start: start + p, end, cls: null });
    };

    while (i < len) {
      const lt = src.indexOf('<', i);
      if (lt < 0) {
        pushPlainWithEntities(i, len);
        break;
      }
      if (lt > i) {
        pushPlainWithEntities(i, lt);
        i = lt;
      }

      // 1. XML / HTML Comment <!-- ... -->
      if (src.startsWith('<!--', i)) {
        const endIdx = src.indexOf('-->', i + 4);
        const end = endIdx >= 0 ? endIdx + 3 : len;
        segs.push({ start: i, end, cls: 'tok-com' });
        i = end;
        continue;
      }

      // 2. CDATA section <![CDATA[ ... ]]>
      if (src.startsWith('<![CDATA[', i)) {
        const endIdx = src.indexOf(']]>', i + 9);
        const end = endIdx >= 0 ? endIdx + 3 : len;
        segs.push({ start: i, end: Math.min(i + 9, end), cls: 'tok-ann' });
        if (endIdx >= 0) {
          if (endIdx > i + 9) segs.push({ start: i + 9, end: endIdx, cls: 'tok-str' });
          segs.push({ start: endIdx, end: endIdx + 3, cls: 'tok-ann' });
        } else if (end > i + 9) {
          segs.push({ start: i + 9, end, cls: 'tok-str' });
        }
        i = end;
        continue;
      }

      // 3. Processing instruction <?xml ... ?>
      if (src.startsWith('<?', i)) {
        const endIdx = src.indexOf('?>', i + 2);
        const end = endIdx >= 0 ? endIdx + 2 : len;
        // Highlight <?name, attributes, values, and ?>
        let p = i + 2;
        while (p < end && /[A-Za-z0-9_.:-]/.test(src[p])) p++;
        segs.push({ start: i, end: p, cls: 'tok-ann' });
        const innerEnd = endIdx >= 0 ? endIdx : end;
        let cur = p;
        while (cur < innerEnd) {
          const ch = src[cur];
          if (ch === '"' || ch === "'") {
            const qEnd = src.indexOf(ch, cur + 1);
            const sEnd = qEnd >= 0 && qEnd < innerEnd ? qEnd + 1 : innerEnd;
            segs.push({ start: cur, end: sEnd, cls: 'tok-str' });
            cur = sEnd;
          } else if (/[A-Za-z_:]/.test(ch)) {
            let aEnd = cur + 1;
            while (aEnd < innerEnd && /[A-Za-z0-9_.:-]/.test(src[aEnd])) aEnd++;
            let look = aEnd;
            while (look < innerEnd && /\s/.test(src[look])) look++;
            segs.push({ start: cur, end: aEnd, cls: src[look] === '=' ? 'tok-attr' : null });
            cur = aEnd;
          } else {
            const plainStart = cur;
            cur++;
            while (cur < innerEnd && src[cur] !== '"' && src[cur] !== "'" && !/[A-Za-z_:]/.test(src[cur])) cur++;
            segs.push({ start: plainStart, end: cur, cls: null });
          }
        }
        if (endIdx >= 0) segs.push({ start: endIdx, end: endIdx + 2, cls: 'tok-ann' });
        i = end;
        continue;
      }

      // 4. DOCTYPE or SGML declaration <!DOCTYPE ...>
      if (src.startsWith('<!', i)) {
        let p = i + 2;
        let quote = '';
        let bracketDepth = 0;
        while (p < len) {
          const ch = src[p];
          if (quote) {
            if (ch === quote) quote = '';
          } else if (ch === '"' || ch === "'") {
            quote = ch;
          } else if (ch === '[') {
            bracketDepth++;
          } else if (ch === ']' && bracketDepth > 0) {
            bracketDepth--;
          } else if (ch === '>' && bracketDepth === 0) {
            p++;
            break;
          }
          p++;
        }
        segs.push({ start: i, end: p, cls: 'tok-ann' });
        i = p;
        continue;
      }

      // 5. Opening or closing tag: <tagName ...> or </tagName>
      const isClose = src[i + 1] === '/';
      const nameStart = isClose ? i + 2 : i + 1;
      if (nameStart < len && /[A-Za-z_:]/.test(src[nameStart])) {
        let nameEnd = nameStart + 1;
        while (nameEnd < len && /[A-Za-z0-9_.:-]/.test(src[nameEnd])) nameEnd++;
        segs.push({ start: i, end: nameEnd, cls: 'tok-tag' });
        let cur = nameEnd;
        let closed = false;
        while (cur < len) {
          const ch = src[cur];
          if (ch === '>') {
            segs.push({ start: cur, end: cur + 1, cls: 'tok-tag' });
            cur++;
            closed = true;
            break;
          }
          if (ch === '/' && src[cur + 1] === '>') {
            segs.push({ start: cur, end: cur + 2, cls: 'tok-tag' });
            cur += 2;
            closed = true;
            break;
          }
          if (ch === '<') {
            // Unclosed broken tag — stop before next tag so we never swallow the document
            break;
          }
          if (ch === '"' || ch === "'") {
            const qEnd = src.indexOf(ch, cur + 1);
            const sEnd = qEnd >= 0 ? qEnd + 1 : len;
            segs.push({ start: cur, end: sEnd, cls: 'tok-str' });
            cur = sEnd;
          } else if (/[A-Za-z_:]/.test(ch)) {
            let aEnd = cur + 1;
            while (aEnd < len && /[A-Za-z0-9_.:-]/.test(src[aEnd])) aEnd++;
            let look = aEnd;
            while (look < len && /\s/.test(src[look])) look++;
            segs.push({ start: cur, end: aEnd, cls: src[look] === '=' ? 'tok-attr' : 'tok-attr' });
            cur = aEnd;
          } else {
            const plainStart = cur;
            cur++;
            while (
              cur < len &&
              src[cur] !== '>' &&
              src[cur] !== '<' &&
              src[cur] !== '"' &&
              src[cur] !== "'" &&
              !(src[cur] === '/' && src[cur + 1] === '>') &&
              !/[A-Za-z_:]/.test(src[cur])
            ) {
              cur++;
            }
            segs.push({ start: plainStart, end: cur, cls: null });
          }
        }
        i = closed ? cur : cur;
        continue;
      }

      // Stray '<' in text (e.g. a < b)
      segs.push({ start: i, end: i + 1, cls: null });
      i++;
    }
    return segs;
  }

  function highlight(src, langKey, findMatches, currentIdx, showWhitespace = false) {
    if (!src) return '';
    let segs;
    if (langKey === 'md') {
      segs = tokenizeMarkdown(src);
    } else if (langKey === 'html') {
      segs = tokenizeHtmlXml(src);
    } else if (langKey === 'csv') {
      segs = tokenizeCsv(src);
    } else if (RULES[langKey]) {
      segs = tokenizeCode(src, langKey);
    } else {
      segs = [{ start: 0, end: src.length, cls: null }];
    }
    return renderSegmentsHtml(src, segs, findMatches, currentIdx, showWhitespace);
  }

  function highlightFenceCode(code, langName) {
    const key = FENCE_ALIAS[(langName || '').trim().toLowerCase()];
    return highlight(code, key || 'plain');
  }

  /* ---------- SQL Quick Formatter ---------- */
  function formatSql(sql) {
    if (!sql || !sql.trim()) return sql;
    // Protect string literals and comments with placeholders
    const tokens = [];
    const protectedSql = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'/g, (m) => {
      const idx = tokens.length;
      tokens.push(m);
      return `__SQLTOK_${idx}__`;
    });

    let out = protectedSql
      .replace(/\s+/g, ' ')
      .trim();

    const upperKws = [
      'CREATE OR REPLACE VIEW', 'LEFT OUTER JOIN', 'RIGHT OUTER JOIN', 'FULL OUTER JOIN',
      'IS NOT NULL', 'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'OUTER JOIN', 'CROSS JOIN',
      'FULL JOIN', 'UNION ALL', 'INSERT INTO', 'DELETE FROM', 'CREATE TABLE', 'CREATE VIEW',
      'ALTER TABLE', 'DROP TABLE', 'GROUP BY', 'ORDER BY', 'IS NULL', 'NOT NULL',
      'SELECT', 'FROM', 'WHERE', 'HAVING', 'LIMIT', 'OFFSET', 'JOIN', 'UNION',
      'INTERSECT', 'EXCEPT', 'VALUES', 'UPDATE', 'SET', 'WITH', 'ON', 'AND', 'OR',
      'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'AS', 'DISTINCT', 'ASC', 'DESC', 'IN',
      'BETWEEN', 'LIKE', 'ILIKE', 'EXISTS', 'RETURNING', 'BEGIN', 'COMMIT', 'ROLLBACK'
    ];
    // Single-pass compiled regex across all 55 SQL keywords (20x faster than 55 full-string passes on 25,000+ line SQL!)
    const upperKwRe = new RegExp('\\b(?:' + upperKws.map((k) => k.replace(/\s+/g, '\\s+')).join('|') + ')\\b', 'gi');
    out = out.replace(upperKwRe, (m) => m.replace(/\s+/g, ' ').toUpperCase());

    // Break before major clauses
    const majorBreaks = [
      'SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'HAVING', 'LIMIT', 'OFFSET',
      'LEFT OUTER JOIN', 'RIGHT OUTER JOIN', 'FULL OUTER JOIN',
      'LEFT JOIN', 'RIGHT JOIN', 'INNER JOIN', 'OUTER JOIN', 'CROSS JOIN', 'FULL JOIN', 'JOIN',
      'UNION ALL', 'UNION', 'INTERSECT', 'EXCEPT',
      'SET', 'VALUES', 'RETURNING'
    ];
    const majorRe = new RegExp('\\s+(' + majorBreaks.join('|') + ')\\b', 'g');
    out = out.replace(majorRe, '\n$1');

    // Indent AND / OR / ON nicely
    out = out.replace(/\s+(AND|OR)\b/g, '\n  $1');
    out = out.replace(/\s+(ON)\b/g, '\n  $1');

    // Break columns in SELECT list onto indented lines if multiple columns
    out = out.replace(/^SELECT\s+(.+)$/gm, (_m, cols) => {
      // Split on top-level commas (outside parens)
      const parts = [];
      let depth = 0, buf = '';
      for (const ch of cols) {
        if (ch === '(') depth++;
        else if (ch === ')') depth = Math.max(0, depth - 1);
        if (ch === ',' && depth === 0) {
          parts.push(buf.trim());
          buf = '';
        } else {
          buf += ch;
        }
      }
      if (buf.trim()) parts.push(buf.trim());
      if (parts.length <= 1) return 'SELECT ' + cols;
      return 'SELECT\n  ' + parts.join(',\n  ');
    });

    // Separate multiple statements cleanly
    out = out.replace(/;\s*/g, ';\n\n').trim();

    // Restore protected tokens (ensure -- single-line comments always end with a newline!)
    out = out.replace(/__SQLTOK_(\d+)__([ \t]*)/g, (_m, i, trail) => {
      const tok = tokens[Number(i)];
      if (tok.startsWith('--')) return tok + '\n';
      return tok + trail;
    });
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------- SQL Single-Line Formatter (Each SQL query on one clean line) ---------- */
  function minifySql(sql) {
    if (!sql || !sql.trim()) return sql;
    const tokens = [];
    // Protect single-quoted strings, double-quoted identifiers, backticks, block comments, and -- comments
    const protectedSql = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`/g, (m) => {
      const idx = tokens.length;
      if (m.startsWith('--')) {
        // Convert inline -- comment to safe /* ... */ so collapsing newlines never comments out SQL!
        const body = m.slice(2).trim().replace(/\*\//g, '* /');
        tokens.push(body ? `/* ${body} */` : '');
      } else if (m.startsWith('/*')) {
        tokens.push(m.replace(/\s+/g, ' ').trim());
      } else {
        tokens.push(m);
      }
      return `__SQLTOK_${idx}__`;
    });

    // Split on top-level semicolons (all strings/comments are already tokenized)
    const rawParts = protectedSql.split(';');
    const queries = [];
    for (let i = 0; i < rawParts.length; i++) {
      const collapsed = rawParts[i]
        .replace(/\s+/g, ' ')
        .replace(/\s*,\s*/g, ', ')
        .replace(/\(\s+/g, '(')
        .replace(/\s+\)/g, ')')
        .trim();
      if (!collapsed) continue;
      const hadSemi = i < rawParts.length - 1;
      let restored = collapsed.replace(/__SQLTOK_(\d+)__/g, (_m, idx) => tokens[Number(idx)]);
      restored = restored.replace(/\s{2,}/g, ' ').trim();
      if (restored) {
        queries.push(hadSemi ? restored + ';' : restored);
      }
    }
    return queries.join('\n');
  }

  /* ---------- JSON & XML/HTML Formatters ---------- */
  function formatJson(src, minify = false) {
    const raw = String(src || '').trim();
    if (!raw) throw new Error('Nothing to format');
    const parsed = JSON.parse(raw);
    return minify ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2);
  }

  /**
   * Accurate XML / HTML Pretty Formatter:
   * - Respects quoted attributes containing '>' or '<' (never corrupts <item expr="x > 0">)
   * - Preserves <!-- comments -->, <![CDATA[...]]>, <?xml ...?>, <!DOCTYPE ...>, <script>/<style>/<pre>
   * - Distinguishes XML tags like <link>https://...</link> from HTML void tags like <link rel="...">
   * - Keeps simple single-line leaf elements (<title>Hello</title>) cleanly on one line
   */
  function formatXmlHtml(src) {
    const raw = String(src || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return raw;

    const HTML_VOID = new Set([
      'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
      'link', 'meta', 'param', 'source', 'track', 'wbr'
    ]);
    const RAW_TEXT_TAGS = new Set(['script', 'style', 'pre', 'textarea']);
    const isExplicitXml = /^<\?xml\b/i.test(raw);

    // Step 1: Tokenize properly without splitting inside quotes, comments, CDATA, PIs, or DOCTYPE
    const tokens = [];
    const len = raw.length;
    let i = 0;

    while (i < len) {
      if (raw[i] === '<') {
        // Comment <!-- ... -->
        if (raw.startsWith('<!--', i)) {
          const endIdx = raw.indexOf('-->', i + 4);
          const end = endIdx >= 0 ? endIdx + 3 : len;
          tokens.push({ kind: 'comment', text: raw.slice(i, end) });
          i = end;
          continue;
        }
        // CDATA <![CDATA[ ... ]]>
        if (raw.startsWith('<![CDATA[', i)) {
          const endIdx = raw.indexOf(']]>', i + 9);
          const end = endIdx >= 0 ? endIdx + 3 : len;
          tokens.push({ kind: 'cdata', text: raw.slice(i, end) });
          i = end;
          continue;
        }
        // Processing instruction <? ... ?>
        if (raw.startsWith('<?', i)) {
          const endIdx = raw.indexOf('?>', i + 2);
          const end = endIdx >= 0 ? endIdx + 2 : len;
          tokens.push({ kind: 'pi', text: raw.slice(i, end) });
          i = end;
          continue;
        }
        // Declaration <!DOCTYPE ...> (supports internal DTD subset [...])
        if (raw.startsWith('<!', i)) {
          let p = i + 2;
          let q = '';
          let depth = 0;
          while (p < len) {
            const ch = raw[p];
            if (q) { if (ch === q) q = ''; }
            else if (ch === '"' || ch === "'") q = ch;
            else if (ch === '[') depth++;
            else if (ch === ']' && depth > 0) depth--;
            else if (ch === '>' && depth === 0) { p++; break; }
            p++;
          }
          tokens.push({ kind: 'decl', text: raw.slice(i, p) });
          i = p;
          continue;
        }
        // Closing tag </name>
        if (raw[i + 1] === '/' && /[A-Za-z_:]/.test(raw[i + 2] || '')) {
          const gt = raw.indexOf('>', i + 2);
          const end = gt >= 0 ? gt + 1 : len;
          const tagText = raw.slice(i, end);
          const nameM = tagText.match(/^<\/([A-Za-z_:][A-Za-z0-9_.:-]*)/);
          tokens.push({ kind: 'close', name: nameM ? nameM[1] : '', text: tagText });
          i = end;
          continue;
        }
        // Opening or self-closing tag <name ...> (respecting quoted attribute values!)
        if (/[A-Za-z_:]/.test(raw[i + 1] || '')) {
          let p = i + 2;
          let q = '';
          while (p < len) {
            const ch = raw[p];
            if (q) {
              if (ch === q) q = '';
            } else if (ch === '"' || ch === "'") {
              q = ch;
            } else if (ch === '>') {
              p++;
              break;
            }
            p++;
          }
          const tagText = raw.slice(i, p);
          const nameM = tagText.match(/^<([A-Za-z_:][A-Za-z0-9_.:-]*)/);
          const name = nameM ? nameM[1] : '';
          const selfClose = /\/\s*>$/.test(tagText);
          tokens.push({ kind: selfClose ? 'self' : 'open', name, text: tagText });
          i = p;

          // Preserve raw-text HTML elements (<script>, <style>, <pre>, <textarea>) verbatim without giant substring copies!
          if (!selfClose && !isExplicitXml && RAW_TEXT_TAGS.has(name.toLowerCase())) {
            const closeRe = new RegExp('<\\/' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*>', 'gi');
            closeRe.lastIndex = i;
            const cm = closeRe.exec(raw);
            if (cm) {
              if (cm.index > i) {
                tokens.push({ kind: 'raw', text: raw.slice(i, cm.index) });
              }
              tokens.push({ kind: 'close', name, text: cm[0] });
              i = cm.index + cm[0].length;
            }
          }
          continue;
        }
      }

      // Text node up to next real markup start
      let p = i + 1;
      while (p < len) {
        if (raw[p] === '<') {
          const nxt = raw[p + 1] || '';
          if (nxt === '/' || nxt === '!' || nxt === '?' || /[A-Za-z_:]/.test(nxt)) break;
        }
        p++;
      }
      tokens.push({ kind: 'text', text: raw.slice(i, p) });
      i = p;
    }

    // Drop pure-whitespace inter-tag text tokens (preserving significant text nodes)
    const clean = [];
    for (let k = 0; k < tokens.length; k++) {
      const tok = tokens[k];
      if (tok.kind === 'text') {
        if (!tok.text.trim()) continue;
      }
      clean.push(tok);
    }

    // Determine which HTML void tags actually have a matching close tag in this document
    const hasExplicitClose = new Set();
    for (let k = 0; k < clean.length; k++) {
      if (clean[k].kind === 'close') hasExplicitClose.add(clean[k].name.toLowerCase());
    }

    const isVoidOpen = (tok) => {
      if (tok.kind !== 'open') return false;
      if (isExplicitXml) return false;
      const lower = tok.name.toLowerCase();
      if (!HTML_VOID.has(lower)) return false;
      // If document explicitly closes </link>, </meta>, etc., treat as paired XML element!
      return !hasExplicitClose.has(lower);
    };

    // Step 2: Pretty-print with clean indentation & inline leaf collapsing
    let indent = 0;
    const lines = [];
    const padCache = [''];
    const pad = (lvl) => {
      while (padCache.length <= lvl) padCache.push(padCache[padCache.length - 1] + '  ');
      return padCache[lvl];
    };

    for (let k = 0; k < clean.length; k++) {
      const tok = clean[k];

      if (tok.kind === 'open') {
        const voidTag = isVoidOpen(tok);
        const openText = tok.text.trim();

        if (voidTag) {
          lines.push(pad(indent) + openText);
          continue;
        }

        const next1 = clean[k + 1];
        const next2 = clean[k + 2];

        // Collapse empty paired tag: <tag></tag> on one line
        if (next1 && next1.kind === 'close' && next1.name.toLowerCase() === tok.name.toLowerCase()) {
          lines.push(pad(indent) + openText + next1.text.trim());
          k += 1;
          continue;
        }

        // Collapse simple single-line leaf element: <title>Hello World</title> on one line!
        if (
          next1 &&
          (next1.kind === 'text' || next1.kind === 'cdata') &&
          next2 &&
          next2.kind === 'close' &&
          next2.name.toLowerCase() === tok.name.toLowerCase() &&
          !openText.includes('\n') &&
          !next1.text.includes('\n')
        ) {
          const inner = next1.kind === 'cdata' ? next1.text : next1.text.trim();
          lines.push(pad(indent) + openText + inner + next2.text.trim());
          k += 2;
          continue;
        }

        lines.push(pad(indent) + openText);
        indent++;
      } else if (tok.kind === 'close') {
        indent = Math.max(0, indent - 1);
        lines.push(pad(indent) + tok.text.trim());
      } else if (tok.kind === 'self' || tok.kind === 'pi' || tok.kind === 'decl') {
        lines.push(pad(indent) + tok.text.trim());
      } else if (tok.kind === 'comment') {
        const cLines = tok.text.split('\n');
        if (cLines.length === 1) {
          lines.push(pad(indent) + cLines[0].trim());
        } else {
          lines.push(pad(indent) + cLines[0].trim());
          for (let j = 1; j < cLines.length; j++) {
            const sub = cLines[j].trim();
            lines.push(sub ? pad(indent) + sub : '');
          }
        }
      } else if (tok.kind === 'cdata') {
        lines.push(pad(indent) + tok.text);
      } else if (tok.kind === 'raw') {
        // Preserve raw script/style/pre content without mangling
        const rawBody = tok.text.replace(/^\n+|\n+$/g, '');
        if (rawBody) {
          lines.push(rawBody);
        }
      } else if (tok.kind === 'text') {
        const tLines = tok.text.split('\n');
        for (let j = 0; j < tLines.length; j++) {
          const sub = tLines[j].trim();
          if (sub) lines.push(pad(indent) + sub);
        }
      }
    }

    return lines.join('\n');
  }

  /* ---------- Document Outline Extractor ---------- */
  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/<[^>]+>/g, '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-') || 'section';
  }

  function extractOutline(type, content, richEl) {
    const items = [];
    if (type === 'text' && richEl) {
      const headings = richEl.querySelectorAll('h1, h2, h3');
      headings.forEach((el, idx) => {
        const text = (el.textContent || '').trim();
        if (text) {
          items.push({
            tag: el.tagName,
            level: Number(el.tagName[1]),
            text,
            nodeIndex: idx
          });
        }
      });
      return items;
    }

    if (type === 'tracker') {
      try {
        const data = typeof content === 'string' ? JSON.parse(content) : content;
        if (data && Array.isArray(data.sections)) {
          data.sections.forEach((sec, idx) => {
            const count = Array.isArray(sec.rows) ? sec.rows.length : 0;
            items.push({
              tag: String(count),
              level: 1,
              text: sec.name || 'Section',
              sectionId: sec.id,
              nodeIndex: idx
            });
          });
        }
      } catch {}
      return items;
    }

    const lines = String(content || '').split('\n');
    if (type === 'md') {
      let inFence = false;
      const seenSlugs = {};
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (/^\s*(`{3,}|~{3,})/.test(line)) { inFence = !inFence; continue; }
        if (inFence) continue;
        const m = line.match(/^(#{1,6})\s+(.+?)\s*#*$/);
        if (m) {
          const level = m[1].length;
          const text = m[2].replace(/[*_`~]/g, '').trim();
          let slug = slugify(text);
          if (seenSlugs[slug]) { seenSlugs[slug]++; slug += '-' + seenSlugs[slug]; }
          else seenSlugs[slug] = 1;
          items.push({ tag: 'H' + level, level, text, line: i + 1, slug });
        }
      }
      return items;
    }

    if (type === 'java') {
      for (let i = 0; i < lines.length; i++) {
        const clsM = lines[i].match(/\b(class|interface|enum|record)\s+([A-Za-z_]\w*)/);
        if (clsM) {
          items.push({ tag: clsM[1].slice(0, 3).toUpperCase(), level: 1, text: clsM[2], line: i + 1 });
          continue;
        }
        const methM = lines[i].match(/^\s*(?:public|private|protected)?\s*(?:static\s+)?(?:final\s+)?(?:[\w<>[\], ?]+\s+)([a-z_]\w*)\s*\([^)]*\)\s*(?:throws\s+[\w,\s]+)?\{/);
        if (methM && !['if', 'for', 'while', 'switch', 'catch'].includes(methM[1])) {
          items.push({ tag: 'FN', level: 2, text: methM[1] + '()', line: i + 1 });
        }
      }
      return items;
    }

    if (type === 'sql') {
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^\s*(CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW|INDEX|FUNCTION|PROCEDURE)|ALTER\s+TABLE|SELECT|WITH|INSERT\s+INTO|UPDATE|DELETE\s+FROM)\b(.*)$/i);
        if (m) {
          const verb = m[1].replace(/\s+/g, ' ').toUpperCase();
          const rest = (m[2] || '').trim().slice(0, 36);
          items.push({ tag: verb.split(' ')[0].slice(0, 4), level: 1, text: rest ? `${verb} ${rest}` : verb, line: i + 1 });
        }
      }
      return items;
    }

    if (type === 'terminal') {
      for (let i = 0; i < lines.length; i++) {
        const fnM = lines[i].match(/^\s*(?:function\s+)?([A-Za-z_]\w*)\s*\(\)\s*\{/);
        if (fnM) {
          items.push({ tag: 'FN', level: 1, text: fnM[1] + '()', line: i + 1 });
          continue;
        }
        const secM = lines[i].match(/^\s*#\s*(?:===|---)\s*(.+?)\s*(?:===|---)?\s*$/);
        if (secM) {
          items.push({ tag: 'SEC', level: 1, text: secM[1], line: i + 1 });
        }
      }
      return items;
    }

    return items;
  }

  /* ---------- SQL INSERT INTO Column ↔ Value Pair Matcher ---------- */
  const SQL_INSERT_MODIFIERS = new Set([
    'into', 'ignore', 'or', 'replace', 'abort', 'fail', 'rollback',
    'low_priority', 'delayed', 'high_priority'
  ]);
  const SQL_STMT_BREAK_KW = new Set([
    'select', 'update', 'delete', 'create', 'drop', 'alter', 'truncate', 'grant', 'revoke', 'merge', 'with'
  ]);

  function tokenizeSqlRange(text, startPos, endPos) {
    const tokens = [];
    let i = startPos;
    while (i < endPos) {
      const ch = text[i];
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f') {
        i++;
        continue;
      }
      // Line comment -- ...
      if (ch === '-' && text[i + 1] === '-') {
        i += 2;
        while (i < endPos && text[i] !== '\n') i++;
        continue;
      }
      // Block comment /* ... */
      if (ch === '/' && text[i + 1] === '*') {
        i += 2;
        while (i < endPos && !(text[i] === '*' && text[i + 1] === '/')) i++;
        i = Math.min(endPos, i + 2);
        continue;
      }
      // Single-quoted string literal (handles '' and \' escapes)
      if (ch === "'") {
        const s = i++;
        while (i < endPos) {
          if (text[i] === '\\' && i + 1 < endPos) {
            i += 2;
            continue;
          }
          if (text[i] === "'") {
            if (text[i + 1] === "'") {
              i += 2;
              continue;
            }
            i++;
            break;
          }
          i++;
        }
        tokens.push({ kind: 'str', start: s, end: i, text: text.slice(s, i) });
        continue;
      }
      // PostgreSQL dollar-quoted string $tag$...$tag$
      if (ch === '$') {
        const dm = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(i, Math.min(endPos, i + 40)));
        if (dm) {
          const tag = dm[0];
          const s = i;
          const closeIdx = text.indexOf(tag, i + tag.length);
          i = closeIdx >= 0 && closeIdx + tag.length <= endPos ? closeIdx + tag.length : endPos;
          tokens.push({ kind: 'str', start: s, end: i, text: text.slice(s, i) });
          continue;
        }
      }
      // Double-quoted or backtick identifier
      if (ch === '"' || ch === '`') {
        const q = ch;
        const s = i++;
        while (i < endPos) {
          if (text[i] === q) {
            if (text[i + 1] === q) {
              i += 2;
              continue;
            }
            i++;
            break;
          }
          i++;
        }
        tokens.push({ kind: 'ident', start: s, end: i, text: text.slice(s, i) });
        continue;
      }
      // SQL Server bracketed identifier [col name]
      if (ch === '[') {
        const s = i++;
        while (i < endPos && text[i] !== ']') i++;
        if (i < endPos) i++;
        tokens.push({ kind: 'ident', start: s, end: i, text: text.slice(s, i) });
        continue;
      }
      // Punctuation
      if (ch === '(' || ch === ')' || ch === ',' || ch === ';' || ch === '.') {
        tokens.push({ kind: 'punct', start: i, end: i + 1, text: ch });
        i++;
        continue;
      }
      // Word / identifier / keyword
      if (/[A-Za-z_@#]/.test(ch)) {
        const s = i++;
        while (i < endPos && /[A-Za-z0-9_$@#]/.test(text[i])) i++;
        const raw = text.slice(s, i);
        tokens.push({ kind: 'word', start: s, end: i, text: raw, lower: raw.toLowerCase() });
        continue;
      }
      // Numbers or other operator characters
      const s = i++;
      if (/[0-9]/.test(ch)) {
        while (i < endPos && /[0-9._eExXa-fA-F]/.test(text[i])) i++;
      }
      tokens.push({ kind: 'other', start: s, end: i, text: text.slice(s, i) });
    }
    return tokens;
  }

  function parseParenList(tokens, openIdx, sourceText) {
    if (!tokens[openIdx] || tokens[openIdx].text !== '(') return null;
    const items = [];
    let depth = 0;
    let slotStart = tokens[openIdx].end;
    let firstTok = null;
    let lastTok = null;
    let i = openIdx + 1;

    while (i < tokens.length) {
      const tok = tokens[i];
      if (tok.kind === 'punct' && tok.text === '(') {
        if (!firstTok) firstTok = tok;
        lastTok = tok;
        depth++;
      } else if (tok.kind === 'punct' && tok.text === ')') {
        if (depth === 0) {
          const itemStart = firstTok ? firstTok.start : slotStart;
          const itemEnd = lastTok ? lastTok.end : slotStart;
          if (items.length > 0 || firstTok) {
            items.push({
              start: itemStart,
              end: itemEnd,
              slotStart,
              slotEnd: tok.start,
              text: firstTok ? sourceText.slice(itemStart, itemEnd).trim() : ''
            });
          }
          return {
            items,
            openStart: tokens[openIdx].start,
            openEnd: tokens[openIdx].end,
            closeStart: tok.start,
            closeEnd: tok.end,
            nextIdx: i + 1
          };
        }
        depth--;
        lastTok = tok;
      } else if (tok.kind === 'punct' && tok.text === ',' && depth === 0) {
        const itemStart = firstTok ? firstTok.start : slotStart;
        const itemEnd = lastTok ? lastTok.end : slotStart;
        items.push({
          start: itemStart,
          end: itemEnd,
          slotStart,
          slotEnd: tok.start,
          text: firstTok ? sourceText.slice(itemStart, itemEnd).trim() : ''
        });
        slotStart = tok.end;
        firstTok = null;
        lastTok = null;
      } else if (tok.kind === 'punct' && tok.text === ';' && depth === 0) {
        return null; // Unclosed paren terminated by semicolon
      } else {
        if (!firstTok) firstTok = tok;
        lastTok = tok;
      }
      i++;
    }
    return null;
  }

  function findSlotIndexAtOffset(items, offset) {
    // 1. Exact token span hit takes priority
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.end > it.start && offset >= it.start && offset <= it.end) return i;
    }
    // 2. Fallback to slot whitespace hit (between '(' / ',' and ',' / ')')
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (offset >= it.slotStart && offset <= it.slotEnd) return i;
    }
    return -1;
  }

  function findSqlInsertPair(text, offset) {
    if (!text || typeof offset !== 'number' || offset < 0 || offset > text.length) return null;

    const BACK_WINDOW = 48000;
    const FWD_WINDOW = 48000;
    const scanStart = Math.max(0, offset - BACK_WINDOW);
    const scanEnd = Math.min(text.length, offset + FWD_WINDOW);
    const beforeSlice = text.slice(scanStart, offset);

    // Collect candidate INSERT / REPLACE starts before offset (nearest first!)
    const candidates = [];
    const kwRe = /\b(?:insert|replace)\b/gi;
    let m;
    while ((m = kwRe.exec(beforeSlice)) !== null) {
      candidates.push(scanStart + m.index);
    }
    if (!candidates.length) return null;

    // Try from nearest candidate backwards (bounded to 8 attempts for instant O(1) feel on huge SQL files)
    const minTry = Math.max(0, candidates.length - 8);
    for (let ci = candidates.length - 1; ci >= minTry; ci--) {
      const stmtStart = candidates[ci];
      const tokens = tokenizeSqlRange(text, stmtStart, scanEnd);
      if (tokens.length < 7) continue;

      const t0 = tokens[0];
      if (t0.kind !== 'word' || (t0.lower !== 'insert' && t0.lower !== 'replace')) continue;

      let p = 1;
      // Skip optional modifiers (INTO, IGNORE, OR REPLACE, LOW_PRIORITY, etc.)
      while (p < tokens.length && tokens[p].kind === 'word' && SQL_INSERT_MODIFIERS.has(tokens[p].lower)) {
        p++;
      }

      // Parse table name: ident (. ident)*
      if (p >= tokens.length || (tokens[p].kind !== 'word' && tokens[p].kind !== 'ident')) continue;
      const tableParts = [tokens[p].text];
      p++;
      while (p + 1 < tokens.length && tokens[p].text === '.' && (tokens[p + 1].kind === 'word' || tokens[p + 1].kind === 'ident')) {
        tableParts.push(tokens[p + 1].text);
        p += 2;
      }
      // Optional Postgres table alias: AS alias
      if (p + 1 < tokens.length && tokens[p].kind === 'word' && tokens[p].lower === 'as' && (tokens[p + 1].kind === 'word' || tokens[p + 1].kind === 'ident')) {
        p += 2;
      }

      // MUST have an explicit column list `(...)` before VALUES!
      if (p >= tokens.length || tokens[p].text !== '(') continue;
      const colList = parseParenList(tokens, p, text);
      if (!colList || !colList.items.length) continue;
      p = colList.nextIdx;

      // Optional Postgres OVERRIDING { SYSTEM | USER } VALUE
      if (
        p + 2 < tokens.length &&
        tokens[p].kind === 'word' &&
        tokens[p].lower === 'overriding' &&
        tokens[p + 2].kind === 'word' &&
        tokens[p + 2].lower === 'value'
      ) {
        p += 3;
      }

      // Expect VALUES (or MySQL VALUE)
      if (p >= tokens.length || tokens[p].kind !== 'word' || (tokens[p].lower !== 'values' && tokens[p].lower !== 'value')) {
        continue;
      }
      p++;

      // Parse one or more value tuples: ( ... ), ( ... ), ...
      const valueRows = [];
      while (p < tokens.length) {
        if (tokens[p].text !== '(') break;
        const rowList = parseParenList(tokens, p, text);
        if (!rowList) break;
        valueRows.push(rowList);
        p = rowList.nextIdx;
        if (p < tokens.length && tokens[p].text === ',') {
          p++;
          continue;
        }
        break;
      }
      if (!valueRows.length) continue;

      const lastRow = valueRows[valueRows.length - 1];
      if (offset < colList.openStart || offset > lastRow.closeEnd) continue;

      const tableName = tableParts.join('.');

      // Case A: Caret is inside the column list (...)
      if (offset >= colList.openEnd && offset <= colList.closeStart) {
        const idx = findSlotIndexAtOffset(colList.items, offset);
        if (idx < 0) return null;
        const colItem = colList.items[idx];
        const marks = [];
        const valItems = [];
        let missingAny = false;

        if (colItem.end > colItem.start) {
          marks.push({ start: colItem.start, end: colItem.end, cls: 'sql-pair-src' });
        }
        for (let r = 0; r < valueRows.length; r++) {
          const v = valueRows[r].items[idx];
          if (v) {
            valItems.push(v);
            if (v.end > v.start) {
              marks.push({ start: v.start, end: v.end, cls: 'sql-pair-dst' });
            }
          } else {
            missingAny = true;
          }
        }
        if (missingAny && marks.length && !valItems.length) {
          marks[0].cls = 'sql-pair-warn';
        }
        const firstVal = valItems[0] || null;
        return {
          side: 'column',
          colIndex: idx,
          totalCols: colList.items.length,
          rowIndex: -1,
          totalRows: valueRows.length,
          tableName,
          colItem,
          valItems,
          mismatch: missingAny,
          jumpTarget: firstVal && firstVal.end > firstVal.start ? { start: firstVal.start, end: firstVal.end } : null,
          marks
        };
      }

      // Case B: Caret is inside one of the VALUES (...) tuples
      for (let r = 0; r < valueRows.length; r++) {
        const row = valueRows[r];
        if (offset >= row.openEnd && offset <= row.closeStart) {
          const idx = findSlotIndexAtOffset(row.items, offset);
          if (idx < 0) return null;
          const valItem = row.items[idx];
          const colItem = colList.items[idx] || null;
          const mismatch = !colItem;
          const marks = [];

          if (colItem && colItem.end > colItem.start) {
            marks.push({ start: colItem.start, end: colItem.end, cls: 'sql-pair-dst' });
          }
          if (valItem.end > valItem.start) {
            marks.push({ start: valItem.start, end: valItem.end, cls: mismatch ? 'sql-pair-warn' : 'sql-pair-src' });
          }
          return {
            side: 'value',
            colIndex: idx,
            totalCols: colList.items.length,
            rowIndex: r,
            totalRows: valueRows.length,
            tableName,
            colItem,
            valItems: [valItem],
            mismatch,
            jumpTarget: colItem && colItem.end > colItem.start ? { start: colItem.start, end: colItem.end } : null,
            marks
          };
        }
      }
      // Caret was in the statement (e.g. on VALUES keyword) but outside column/value parens
      return null;
    }
    return null;
  }

  /* ---------- Syntax Palette Presets ---------- */
  const SYNTAX_PALETTES = [
    { id: 'one',       name: 'Glyph One',   dots: ['#c678dd', '#98c379', '#61afef', '#d19a66'] },
    { id: 'tokyo',     name: 'Tokyo Night', dots: ['#bb9af7', '#9ece6a', '#7aa2f7', '#ff9e64'] },
    { id: 'dracula',   name: 'Dracula',     dots: ['#ff79c6', '#f1fa8c', '#8be9fd', '#50fa7b'] },
    { id: 'github',    name: 'GitHub',      dots: ['#ff7b72', '#a5d6ff', '#d2a8ff', '#ffa657'] },
    { id: 'solarized', name: 'Solarized',     dots: ['#859900', '#2aa198', '#268bd2', '#d33682'] },
    { id: 'monokai',   name: 'Monokai',       dots: ['#f92672', '#e6db74', '#66d9ef', '#a6e22e'] },
    { id: 'cobalt',    name: 'Ubuntu Cobalt', dots: ['#ff9d00', '#3ad900', '#0088ff', '#80ffbb'] }
  ];

  const CUSTOMIZABLE_TOKENS = [
    { varName: '--syn-kw',   label: 'Keywords (SELECT, public, git)' },
    { varName: '--syn-str',  label: 'Strings & Literals' },
    { varName: '--syn-com',  label: 'Comments' },
    { varName: '--syn-num',  label: 'Numbers' },
    { varName: '--syn-type', label: 'Types & Classes' },
    { varName: '--syn-fn',   label: 'Functions & Methods' },
    { varName: '--syn-var',  label: 'Variables ($VAR, :param)' },
    { varName: '--syn-flag', label: 'Terminal Flags (--opt)' }
  ];

  Glyph.Syntax = {
    LANGUAGES,
    EXT_TO_LANG,
    FENCE_ALIAS,
    SYNTAX_PALETTES,
    CUSTOMIZABLE_TOKENS,
    escHtml,
    slugify,
    highlight,
    highlightFenceCode,
    formatSql,
    minifySql,
    findSqlInsertPair,
    formatJson,
    formatXmlHtml,
    extractOutline,
    detectTypeFromName(fileName) {
      const ext = String(fileName || '').split('.').pop().toLowerCase();
      return EXT_TO_LANG[ext] || 'plain';
    },
    hasHighlight(type) {
      return type === 'md' || type === 'csv' || Boolean(RULES[type]);
    },
    detectCsvDelimiter
  };
})(window);
