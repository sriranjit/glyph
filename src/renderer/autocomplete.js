'use strict';

(function (global) {
  const Glyph = (global.Glyph = global.Glyph || {});

  /* ========================================================================
     Curated Syntax Dictionaries (SQL, Terminal/Shell, Java) — Popup Mode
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
  const FULL_SCAN_MAX_CHARS = 150000;
  const WORD_WINDOW_HALF = 32000; // 64 KB window around caret for > 150 KB huge files!
  const HUGE_LAYOUT_GUARD_CHARS = 400000;

  // Lightweight everyday English & technical fallback vocabulary (used ONLY when Document Words
  // gray-text completion is enabled and no matching word exists in the current or other open tabs)
  const COMMON_WORDS = [
    'about', 'above', 'access', 'account', 'action', 'active', 'actual', 'address', 'admin', 'after',
    'again', 'against', 'agent', 'agree', 'algorithm', 'alignment', 'already', 'always', 'amount', 'analysis',
    'another', 'answer', 'application', 'apply', 'approach', 'architecture', 'archive', 'argument', 'around', 'array',
    'article', 'assign', 'async', 'attach', 'attempt', 'attribute', 'authentication', 'authorization', 'automatic', 'available',
    'average', 'background', 'backup', 'balance', 'baseline', 'because', 'before', 'behavior', 'behind', 'believe',
    'below', 'benchmark', 'benefit', 'between', 'boolean', 'border', 'bottom', 'branch', 'browser', 'buffer',
    'build', 'bundle', 'button', 'cache', 'calculate', 'calendar', 'callback', 'cancel', 'candidate', 'capacity',
    'capture', 'category', 'center', 'certificate', 'challenge', 'change', 'channel', 'chapter', 'character', 'check',
    'checklist', 'checkpoint', 'children', 'choice', 'class', 'cleanup', 'clear', 'client', 'clipboard', 'close',
    'cluster', 'collapse', 'collection', 'color', 'column', 'combine', 'command', 'comment', 'commit', 'common',
    'communicate', 'community', 'compare', 'comparison', 'compatible', 'compile', 'complete', 'component', 'compress', 'compute',
    'condition', 'config', 'configuration', 'configure', 'confirm', 'conflict', 'connect', 'connection', 'consider', 'consistent',
    'console', 'constant', 'constraint', 'contact', 'contain', 'container', 'content', 'context', 'continue', 'contract',
    'control', 'convert', 'coordinate', 'correct', 'counter', 'create', 'credential', 'critical', 'current', 'cursor',
    'custom', 'customer', 'customize', 'dashboard', 'database', 'deadline', 'debug', 'decimal', 'decision', 'declare',
    'decode', 'default', 'define', 'definition', 'delay', 'delete', 'deliver', 'delivery', 'demand', 'department',
    'depend', 'dependency', 'deploy', 'deployment', 'describe', 'description', 'design', 'desktop', 'destination', 'detail',
    'detect', 'determine', 'develop', 'developer', 'development', 'device', 'diagram', 'dialog', 'dictionary', 'difference',
    'different', 'difficult', 'digital', 'dimension', 'direct', 'direction', 'directory', 'disable', 'discover', 'discuss',
    'discussion', 'display', 'distance', 'distribute', 'distribution', 'document', 'documentation', 'domain', 'download', 'draft',
    'dropdown', 'duplicate', 'duration', 'dynamic', 'editor', 'effect', 'effective', 'efficient', 'element', 'email',
    'enable', 'encode', 'encrypt', 'endpoint', 'engine', 'engineer', 'engineering', 'enhance', 'enough', 'ensure',
    'enter', 'enterprise', 'entity', 'entry', 'environment', 'equal', 'error', 'escape', 'essential', 'estimate',
    'evaluate', 'event', 'every', 'everyone', 'everything', 'exact', 'example', 'exception', 'exchange', 'exclude',
    'execute', 'execution', 'exercise', 'exist', 'existing', 'expand', 'expect', 'expected', 'experience', 'experiment',
    'explain', 'export', 'express', 'expression', 'extend', 'extension', 'external', 'extract', 'facility', 'factor',
    'failure', 'fallback', 'family', 'feature', 'feedback', 'fetch', 'field', 'figure', 'filename', 'filter',
    'final', 'finally', 'finance', 'finding', 'finish', 'firewall', 'first', 'fixed', 'flexible', 'floating',
    'focus', 'folder', 'folding', 'follow', 'following', 'footer', 'format', 'formatter', 'formula', 'forward',
    'foundation', 'framework', 'frequency', 'friend', 'frontend', 'function', 'functional', 'future', 'gateway', 'general',
    'generate', 'generator', 'generic', 'getting', 'global', 'governance', 'gradient', 'graphic', 'group', 'growth',
    'guarantee', 'guard', 'guide', 'guideline', 'handle', 'handler', 'hardware', 'header', 'heading', 'health',
    'height', 'hello', 'helper', 'hidden', 'hierarchy', 'highlight', 'history', 'horizontal', 'hostname', 'however',
    'identify', 'identity', 'ignore', 'image', 'immediately', 'impact', 'implement', 'implementation', 'import', 'important',
    'improve', 'improvement', 'incident', 'include', 'including', 'income', 'increase', 'increment', 'independent', 'index',
    'indicate', 'indicator', 'individual', 'industry', 'infinite', 'information', 'infrastructure', 'initial', 'initialize', 'inline',
    'input', 'insert', 'inside', 'insight', 'inspect', 'inspector', 'install', 'installation', 'instance', 'instant',
    'instead', 'instruction', 'integer', 'integrate', 'integration', 'integrity', 'intelligent', 'interactive', 'interest', 'interface',
    'internal', 'international', 'internet', 'interval', 'introduce', 'invalid', 'inventory', 'investigation', 'invoice', 'involve',
    'isolated', 'issue', 'iteration', 'javascript', 'journal', 'journey', 'keyboard', 'keyword', 'knowledge', 'label',
    'language', 'large', 'latest', 'launch', 'layer', 'layout', 'leader', 'learn', 'learning', 'legacy',
    'length', 'letter', 'level', 'library', 'license', 'lifecycle', 'lightweight', 'limit', 'limited', 'linear',
    'listener', 'literal', 'loading', 'local', 'localhost', 'location', 'locked', 'logger', 'logging', 'logic',
    'logical', 'login', 'logout', 'lookup', 'machine', 'macro', 'maintain', 'maintenance', 'major', 'manage',
    'management', 'manager', 'manual', 'mapping', 'margin', 'markdown', 'marker', 'market', 'master', 'match',
    'matching', 'material', 'matrix', 'maximum', 'meaning', 'measure', 'measurement', 'mechanism', 'media', 'medium',
    'meeting', 'member', 'memory', 'mention', 'merge', 'message', 'metadata', 'method', 'metric', 'micro',
    'middle', 'migrate', 'migration', 'milestone', 'millisecond', 'minimal', 'minimize', 'minimum', 'minute', 'mirror',
    'missing', 'mission', 'mobile', 'model', 'modern', 'modify', 'module', 'moment', 'monitor', 'monitoring',
    'month', 'morning', 'motion', 'mount', 'multiple', 'namespace', 'native', 'natural', 'navigate', 'navigation',
    'necessary', 'needed', 'negative', 'neither', 'nested', 'network', 'neutral', 'never', 'newline', 'normal',
    'normalize', 'north', 'notebook', 'notes', 'nothing', 'notice', 'notification', 'notify', 'number', 'numeric',
    'object', 'objective', 'observe', 'observer', 'obtain', 'obvious', 'occur', 'occurrence', 'offline', 'offset',
    'often', 'online', 'opacity', 'opening', 'operate', 'operation', 'operator', 'opinion', 'opportunity', 'optimize',
    'option', 'optional', 'order', 'organization', 'organize', 'origin', 'original', 'other', 'otherwise', 'outcome',
    'outline', 'output', 'outside', 'overall', 'overflow', 'overlay', 'override', 'overview', 'owner', 'package',
    'padding', 'pagination', 'palette', 'panel', 'paragraph', 'parallel', 'parameter', 'parent', 'parse', 'parser',
    'partial', 'particular', 'partner', 'password', 'paste', 'patch', 'pattern', 'pause', 'payload', 'payment',
    'pending', 'people', 'percent', 'percentage', 'perform', 'performance', 'perhaps', 'period', 'permanent', 'permission',
    'persist', 'persistence', 'person', 'personal', 'perspective', 'phase', 'phone', 'photo', 'phrase', 'physical',
    'picker', 'picture', 'piece', 'pipeline', 'pixel', 'place', 'placeholder', 'plain', 'planning', 'platform',
    'player', 'please', 'plugin', 'point', 'pointer', 'policy', 'polish', 'polling', 'popular', 'populate',
    'popup', 'portal', 'portion', 'position', 'positive', 'possible', 'possibly', 'postal', 'potential', 'power',
    'practice', 'precise', 'predict', 'prefer', 'preference', 'prefix', 'prepare', 'presence', 'present', 'presentation',
    'preserve', 'press', 'pretty', 'prevent', 'preview', 'previous', 'price', 'primary', 'principal', 'principle',
    'print', 'printer', 'priority', 'privacy', 'private', 'probably', 'problem', 'procedure', 'proceed', 'process',
    'processing', 'processor', 'produce', 'product', 'production', 'professional', 'profile', 'profit', 'program', 'programming',
    'progress', 'project', 'promise', 'promote', 'prompt', 'proper', 'properly', 'property', 'proposal', 'propose',
    'protect', 'protection', 'protocol', 'prototype', 'provide', 'provider', 'public', 'publish', 'purchase', 'purpose',
    'python', 'quality', 'quantity', 'quarter', 'query', 'question', 'queue', 'quick', 'quickly', 'quiet',
    'quote', 'radius', 'random', 'range', 'rapid', 'rather', 'ratio', 'reach', 'react', 'reaction',
    'reader', 'reading', 'readonly', 'ready', 'reality', 'realize', 'really', 'reason', 'reasonable', 'rebuild',
    'recall', 'receipt', 'receive', 'recent', 'recently', 'recognize', 'recommend', 'recommendation', 'record', 'recover',
    'recovery', 'recurse', 'recursive', 'redirect', 'reduce', 'refactor', 'refer', 'reference', 'refine', 'refinement',
    'reflect', 'refresh', 'region', 'register', 'registry', 'regular', 'reject', 'relate', 'related', 'relation',
    'relationship', 'relative', 'release', 'relevant', 'reliable', 'reload', 'remain', 'remaining', 'remember', 'remind',
    'reminder', 'remote', 'remove', 'rename', 'render', 'renderer', 'rendering', 'renew', 'repair', 'repeat',
    'replace', 'replacement', 'reply', 'report', 'reporting', 'repository', 'represent', 'request', 'require', 'required',
    'requirement', 'research', 'reserve', 'reset', 'resize', 'resolution', 'resolve', 'resource', 'respect', 'respond',
    'response', 'responsibility', 'responsive', 'restart', 'restore', 'restrict', 'restriction', 'result', 'resume', 'retail',
    'retain', 'retry', 'return', 'reveal', 'revenue', 'reverse', 'review', 'revise', 'revision', 'ribbon',
    'right', 'roadmap', 'robust', 'rollback', 'rotate', 'round', 'route', 'router', 'routine', 'rubber',
    'running', 'runtime', 'safety', 'salary', 'sample', 'sandbox', 'satisfy', 'saving', 'scale', 'scaling',
    'scanner', 'scenario', 'schedule', 'scheduler', 'schema', 'scheme', 'school', 'science', 'scope', 'score',
    'screen', 'screenshot', 'script', 'scroll', 'scrollbar', 'search', 'searching', 'season', 'second', 'secondary',
    'secret', 'section', 'sector', 'secure', 'security', 'segment', 'select', 'selected', 'selection', 'selector',
    'semantic', 'sender', 'senior', 'sense', 'sensitive', 'sentence', 'separate', 'separator', 'sequence', 'serial',
    'serialize', 'series', 'serious', 'server', 'service', 'session', 'setting', 'settings', 'settle', 'setup',
    'several', 'severe', 'shadow', 'shape', 'share', 'shared', 'sheet', 'shell', 'shift', 'shipping',
    'short', 'shortcut', 'should', 'shoulder', 'sidebar', 'signal', 'signature', 'significant', 'silent', 'similar',
    'simple', 'simply', 'simulate', 'since', 'single', 'situation', 'sizing', 'skeleton', 'skill', 'slide',
    'slider', 'slight', 'slightly', 'small', 'smart', 'smooth', 'smoothly', 'snapshot', 'snippet', 'social',
    'socket', 'software', 'solid', 'solution', 'solve', 'somebody', 'somehow', 'someone', 'something', 'sometimes',
    'somewhere', 'sorted', 'sorting', 'sound', 'source', 'south', 'space', 'spacing', 'speaker', 'special',
    'specific', 'specifically', 'specification', 'specify', 'speed', 'spell', 'spellcheck', 'spend', 'split', 'splitter',
    'sponsor', 'spread', 'spreadsheet', 'spring', 'sprint', 'square', 'stable', 'stack', 'staff', 'stage',
    'staging', 'standard', 'standby', 'start', 'starter', 'starting', 'startup', 'state', 'statement', 'static',
    'station', 'statistic', 'statistics', 'status', 'statusbar', 'steady', 'sticky', 'still', 'stock', 'storage',
    'store', 'story', 'straight', 'strategy', 'stream', 'streaming', 'street', 'strength', 'strict', 'strike',
    'string', 'strip', 'stroke', 'strong', 'structure', 'student', 'studio', 'study', 'stuff', 'style',
    'styling', 'subject', 'submit', 'subscribe', 'subscription', 'subset', 'substitute', 'subtle', 'subtract', 'succeed',
    'success', 'successful', 'successfully', 'sudden', 'suffix', 'suggest', 'suggestion', 'suitable', 'summary', 'summer',
    'super', 'supply', 'support', 'supported', 'suppose', 'surface', 'surprise', 'surround', 'survey', 'survive',
    'suspect', 'suspend', 'swatch', 'switch', 'switcher', 'symbol', 'symmetric', 'synchronize', 'syntax', 'system',
    'table', 'tablet', 'target', 'taskbar', 'tasks', 'technical', 'technique', 'technology', 'telephone', 'template',
    'temporary', 'tenant', 'terminal', 'terminate', 'terms', 'testing', 'textarea', 'thanks', 'theme', 'theory',
    'therefore', 'think', 'thinking', 'third', 'thorough', 'though', 'thought', 'thousand', 'thread', 'threat',
    'three', 'threshold', 'through', 'throughout', 'throw', 'thumb', 'thumbnail', 'ticket', 'tight', 'timeline',
    'timeout', 'timer', 'timestamp', 'title', 'titlebar', 'today', 'together', 'toggle', 'token', 'tokenizer',
    'tolerance', 'tomorrow', 'toolbar', 'toolkit', 'tooltip', 'topic', 'total', 'touch', 'toward', 'towards',
    'trace', 'track', 'tracker', 'tracking', 'trade', 'traffic', 'trail', 'trailing', 'train', 'training',
    'transaction', 'transfer', 'transform', 'transition', 'translate', 'translation', 'transparent', 'transport', 'travel', 'treat',
    'treatment', 'trend', 'trial', 'triangle', 'trigger', 'triple', 'trouble', 'troubleshoot', 'truck', 'trust',
    'truth', 'trying', 'tunnel', 'tutorial', 'twice', 'typing', 'typical', 'ultimate', 'unable', 'uncheck',
    'under', 'underline', 'understand', 'understanding', 'unfold', 'unicode', 'uniform', 'union', 'unique', 'unit',
    'universal', 'universe', 'university', 'unknown', 'unless', 'unlike', 'unlimited', 'unlock', 'unpin', 'unread',
    'unsaved', 'unselect', 'unsupported', 'until', 'unusual', 'unwrap', 'upcoming', 'update', 'updater', 'upgrade',
    'upload', 'upper', 'uppercase', 'upstream', 'usage', 'useful', 'username', 'users', 'using', 'usual',
    'usually', 'utility', 'utilities', 'valid', 'validate', 'validation', 'value', 'values', 'variable', 'variant',
    'variation', 'variety', 'various', 'vector', 'vendor', 'verify', 'version', 'vertical', 'video', 'viewer',
    'viewport', 'virtual', 'virtualize', 'visibility', 'visible', 'vision', 'visit', 'visitor', 'visual', 'voice',
    'volume', 'waiting', 'warning', 'watch', 'watcher', 'water', 'weather', 'website', 'weekend', 'weekly',
    'weight', 'welcome', 'western', 'whatever', 'wheel', 'whenever', 'where', 'whereas', 'wherever', 'whether',
    'which', 'while', 'white', 'whitespace', 'whole', 'whose', 'widget', 'width', 'window', 'windows',
    'winter', 'wireless', 'within', 'without', 'wonder', 'worker', 'workflow', 'working', 'workload', 'workspace',
    'world', 'worry', 'worth', 'would', 'wrapper', 'wrapping', 'write', 'writer', 'writing', 'written',
    'wrong', 'yearly', 'yellow', 'yesterday', 'yield', 'young', 'yourself'
  ];

  let ed = null;
  let rt = null;
  let hooks = {};

  // Popup state (SQL, Terminal, Java syntax ONLY)
  let popupEl = null;
  let isOpen = false;
  let items = [];
  let activeIdx = 0;
  let activeReplaceRange = null;

  // Inline gray ghost-text state (Document Words ONLY — NO popup!)
  let ghostEl = null;
  let ghostVisible = false;
  let ghostSuffix = '';
  let ghostFullWord = '';
  let ghostSurface = null; // 'code' | 'rich'
  let ghostRange = null;   // code: { pos }, rich: { node, offset }
  let cachedEdFontCss = null;

  let lastTypingTs = 0;

  function getConfig() {
    const cfg = typeof hooks.getConfig === 'function' ? hooks.getConfig() : null;
    if (!cfg) return { enabled: true, words: false, sql: true, terminal: true, java: true };
    return {
      enabled: cfg.enabled !== false,
      words: cfg.words === true,
      sql: cfg.sql !== false,
      terminal: cfg.terminal !== false,
      java: cfg.java !== false
    };
  }

  /* ========================================================================
     1. Popup UI (Syntax Auto-Suggest: SQL, Terminal, Java)
     ======================================================================== */
  function ensurePopup() {
    if (popupEl) return popupEl;
    popupEl = document.createElement('div');
    popupEl.className = 'ac-popup hide';
    popupEl.id = 'ac-popup';
    popupEl.setAttribute('role', 'listbox');
    popupEl.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const row = e.target.closest('.ac-item');
      if (!row) return;
      activeIdx = Number(row.dataset.acIdx) || 0;
      acceptSelected();
    });
    document.body.appendChild(popupEl);
    return popupEl;
  }

  function hidePopup() {
    if (!isOpen && (!popupEl || popupEl.classList.contains('hide'))) return;
    isOpen = false;
    items = [];
    activeIdx = 0;
    activeReplaceRange = null;
    if (popupEl) {
      popupEl.classList.add('hide');
      popupEl.innerHTML = '';
    }
  }

  /* ========================================================================
     2. Inline Gray Ghost-Text UI (Document Words — No Popup!)
     ======================================================================== */
  function ensureGhost() {
    if (ghostEl) return ghostEl;
    ghostEl = document.createElement('span');
    ghostEl.className = 'ac-ghost hide';
    ghostEl.id = 'ac-ghost';
    ghostEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(ghostEl);
    return ghostEl;
  }

  function hideGhost() {
    if (!ghostVisible && (!ghostEl || ghostEl.classList.contains('hide'))) return;
    ghostVisible = false;
    ghostSuffix = '';
    ghostFullWord = '';
    ghostSurface = null;
    ghostRange = null;
    if (ghostEl) {
      ghostEl.classList.add('hide');
      ghostEl.textContent = '';
    }
  }

  function hide() {
    hidePopup();
    hideGhost();
  }

  function applyCodeFontToGhost(g) {
    if (!ed) return;
    if (ed.value.length <= HUGE_LAYOUT_GUARD_CHARS || !cachedEdFontCss) {
      const cs = getComputedStyle(ed);
      cachedEdFontCss = {
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        lineHeight: cs.lineHeight,
        letterSpacing: cs.letterSpacing || '0px',
        fontVariantLigatures: cs.fontVariantLigatures || 'none'
      };
    }
    g.style.fontFamily = cachedEdFontCss.fontFamily;
    g.style.fontSize = cachedEdFontCss.fontSize;
    g.style.lineHeight = cachedEdFontCss.lineHeight;
    g.style.letterSpacing = cachedEdFontCss.letterSpacing;
    g.style.fontVariantLigatures = cachedEdFontCss.fontVariantLigatures;
  }

  /**
   * Find the best document-word completion for `prefix` (excluding the exact token spanning
   * [excludeStart, excludeEnd] unless it also appears elsewhere in the document!).
   * Fast on huge 25,000+ line files (bounded 64 KB window around caret).
   */
  function findBestDocumentWord(text, prefix, caretPos, excludeStart, excludeEnd) {
    if (!text || !prefix || prefix.length < 2) return '';
    const qLower = prefix.toLowerCase();
    const useWindow = text.length > FULL_SCAN_MAX_CHARS;
    const winStart = useWindow ? Math.max(0, caretPos - WORD_WINDOW_HALF) : 0;
    const winEnd = useWindow ? Math.min(text.length, caretPos + WORD_WINDOW_HALF) : text.length;
    const slice = useWindow ? text.slice(winStart, winEnd) : text;

    const candidates = new Map(); // word -> { word, freq, minDist }
    const re = /[A-Za-z_][A-Za-z0-9_-]{2,48}/g;
    let m;
    let scanned = 0;
    while ((m = re.exec(slice)) !== null && scanned++ < 10000) {
      const w = m[0];
      if (w.length <= prefix.length) continue;
      const absStart = winStart + m.index;
      const absEnd = absStart + w.length;
      // Exclude the exact word currently being typed at the cursor!
      if (excludeEnd > excludeStart && absStart < excludeEnd && absEnd > excludeStart) continue;

      const wLower = w.toLowerCase();
      if (!wLower.startsWith(qLower)) continue;

      const dist = Math.abs(absStart - caretPos);
      const prev = candidates.get(w);
      if (prev) {
        prev.freq++;
        if (dist < prev.minDist) prev.minDist = dist;
      } else {
        candidates.set(w, { word: w, freq: 1, minDist: dist });
      }
    }

    let best = null;
    let bestScore = -Infinity;
    for (const c of candidates.values()) {
      const exactCase = c.word.startsWith(prefix);
      let score = exactCase ? 100 : 70;
      score += Math.min(30, c.freq * 6);
      // Prefer nearby words slightly and avoid overly long words when a clean match exists
      score += Math.max(0, 20 - Math.log10(c.minDist + 10) * 5);
      score -= Math.min(18, (c.word.length - prefix.length) * 0.4);
      if (score > bestScore) {
        bestScore = score;
        best = c.word;
      }
    }
    if (best) return best;

    // Fallback 1: Scan words from other open tabs (if provided by host)
    if (typeof hooks.getOtherTabsText === 'function') {
      const otherText = hooks.getOtherTabsText();
      if (otherText) {
        const oRe = /[A-Za-z_][A-Za-z0-9_-]{2,48}/g;
        let om;
        let oscanned = 0;
        let oBest = '';
        let oScore = -Infinity;
        while ((om = oRe.exec(otherText)) !== null && oscanned++ < 4000) {
          const w = om[0];
          if (w.length <= prefix.length) continue;
          if (!w.toLowerCase().startsWith(qLower)) continue;
          const sc = (w.startsWith(prefix) ? 60 : 40) - Math.min(15, (w.length - prefix.length) * 0.5);
          if (sc > oScore) {
            oScore = sc;
            oBest = w;
          }
        }
        if (oBest) return oBest;
      }
    }

    // Fallback 2: Built-in common English / technical vocabulary so Plain Text tabs always get
    // immediate inline gray completions even on a brand-new empty document!
    if (/^[A-Za-z]+$/.test(prefix) && prefix.length >= 2) {
      let cBest = '';
      for (let i = 0; i < COMMON_WORDS.length; i++) {
        const w = COMMON_WORDS[i];
        if (w.length > prefix.length && w.startsWith(qLower)) {
          if (!cBest || w.length < cBest.length) cBest = w;
        }
      }
      if (cBest) {
        // Preserve user's prefix casing cleanly (e.g., "Config" -> "Configuration", "DOC" -> "DOCUMENT")
        const isAllCaps = prefix.length >= 2 && prefix === prefix.toUpperCase() && prefix !== prefix.toLowerCase();
        return prefix + (isAllCaps ? cBest.slice(prefix.length).toUpperCase() : cBest.slice(prefix.length));
      }
    }

    return '';
  }

  function showGhostCode(prefix, fullWord, pos) {
    const suffix = fullWord.slice(prefix.length);
    if (!suffix) { hideGhost(); return false; }
    const coords = Glyph.CodeEditor.getCaretViewportCoords(pos);
    if (!coords) { hideGhost(); return false; }

    const g = ensureGhost();
    applyCodeFontToGhost(g);
    g.textContent = suffix;
    g.style.left = Math.round(coords.left) + 'px';
    g.style.top = Math.round(coords.top) + 'px';
    g.classList.remove('hide');

    ghostVisible = true;
    ghostSuffix = suffix;
    ghostFullWord = fullWord;
    ghostSurface = 'code';
    ghostRange = { pos };
    return true;
  }

  function showGhostRich(prefix, fullWord, node, offset, rect) {
    const suffix = fullWord.slice(prefix.length);
    if (!suffix || !rect) { hideGhost(); return false; }

    const g = ensureGhost();
    const refEl = node.parentElement || rt;
    if (refEl) {
      const cs = getComputedStyle(refEl);
      g.style.fontFamily = cs.fontFamily;
      g.style.fontSize = cs.fontSize;
      g.style.lineHeight = cs.lineHeight;
      g.style.letterSpacing = cs.letterSpacing || '0px';
    }
    g.textContent = suffix;
    g.style.left = Math.round(rect.right) + 'px';
    g.style.top = Math.round(rect.top) + 'px';
    g.classList.remove('hide');

    ghostVisible = true;
    ghostSuffix = suffix;
    ghostFullWord = fullWord;
    ghostSurface = 'rich';
    ghostRange = { node, offset };
    return true;
  }

  function acceptGhost() {
    if (!ghostVisible || !ghostSuffix || !ghostRange) {
      hideGhost();
      return false;
    }
    const suffix = ghostSuffix;
    const surface = ghostSurface;
    const rangeInfo = ghostRange;
    hideGhost();

    if (surface === 'code' && ed) {
      const pos = ed.selectionStart || 0;
      const end = ed.selectionEnd || 0;
      if (pos !== end) return false;
      const nextPos = pos + suffix.length;
      Glyph.CodeEditor.replaceRange(pos, pos, suffix, nextPos, nextPos);
      return true;
    }

    if (surface === 'rich' && rt) {
      try {
        const { node, offset } = rangeInfo;
        if (node && rt.contains(node) && node.nodeType === Node.TEXT_NODE) {
          const sel = global.getSelection();
          const r = document.createRange();
          const clamped = Math.min(offset, node.data.length);
          r.setStart(node, clamped);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
          document.execCommand('insertText', false, suffix);
          if (typeof hooks.onRichAccepted === 'function') hooks.onRichAccepted();
          return true;
        }
      } catch {}
    }

    return false;
  }

  /* ========================================================================
     3. Prefix Extraction & Syntax Ranking (SQL, Terminal, Java)
     ======================================================================== */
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

  function rankSyntaxSuggestions(prefix, candidates, force) {
    const q = prefix.toLowerCase();
    const seen = new Map();

    for (const item of candidates) {
      const label = item.label;
      const lower = label.toLowerCase();
      if (!force && q && lower === q && label === prefix) continue;

      let score = 0;
      if (!q) {
        score = 50;
      } else if (label.startsWith(prefix)) {
        score = 120 - Math.min(40, label.length - prefix.length);
      } else if (lower.startsWith(q)) {
        score = 100 - Math.min(40, label.length - prefix.length);
      } else {
        const idx = lower.indexOf(q);
        if (idx > 0 && (q.length >= 2 || force)) {
          const prevCh = label[idx - 1];
          const isBoundary = prevCh === ' ' || prevCh === '_' || prevCh === '-' || prevCh === '.' || (label[idx] >= 'A' && label[idx] <= 'Z');
          score = isBoundary ? 72 - idx : 42 - idx;
        } else {
          continue;
        }
      }

      const dedupeKey = lower;
      const prev = seen.get(dedupeKey);
      if (!prev || score > prev.score) {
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
      hidePopup();
      return;
    }
    const kindLabels = {
      kw: 'KW', fn: 'FN', type: 'TYPE', cmd: 'CMD', flag: 'FLAG', ann: 'ANN', snip: 'SNIP'
    };

    const rowsHtml = items
      .map(
        (it, idx) => `
        <div class="ac-item${idx === activeIdx ? ' active' : ''}" data-ac-idx="${idx}" role="option" aria-selected="${idx === activeIdx}">
          <span class="ac-kind ${it.kind}">${kindLabels[it.kind] || 'SYN'}</span>
          <span class="ac-label">${highlightMatchHtml(it.label, prefix)}</span>
          ${it.hint ? `<span class="ac-hint">${Glyph.Syntax.escHtml(it.hint)}</span>` : ''}
        </div>
      `
      )
      .join('');

    pop.innerHTML = rowsHtml + '<div class="ac-footer"><span>↑↓ Navigate · Tab / Enter Accept</span><span>Esc</span></div>';
    pop.classList.remove('hide');
    isOpen = true;

    // Zero-layout positioning (never forces synchronous 25,000+ line Blink layout after typing!)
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
    if (!isOpen || !items.length || !activeReplaceRange || !ed) {
      hidePopup();
      return false;
    }
    const chosen = items[activeIdx] || items[0];
    if (!chosen) {
      hidePopup();
      return false;
    }
    const textToInsert = chosen.label;
    const caretBack = textToInsert.endsWith('()') ? 1 : 0;
    const { start, end } = activeReplaceRange;
    const caretPos = start + textToInsert.length - caretBack;
    hidePopup();
    hideGhost();
    Glyph.CodeEditor.replaceRange(start, end, textToInsert, caretPos, caretPos);
    return true;
  }

  /* ========================================================================
     4. Trigger Pipeline (Syntax Popup vs. Document Words Gray Ghost Text)
     ======================================================================== */
  function triggerCode(force = false) {
    if (!ed) return false;
    if (ed.readOnly) { hide(); return false; }
    const cfg = getConfig();
    const s = ed.selectionStart || 0;
    const e = ed.selectionEnd || 0;
    if (s !== e) { hide(); return false; }

    const langType = typeof hooks.getType === 'function' ? hooks.getType() : 'plain';
    const { prefix, start, end, wordEnd } = extractCodePrefix(ed.value, s, langType);

    // 1. Syntax Auto-Suggest Popup (SQL, Terminal, Java ONLY — enabled by default)
    const syntaxCandidates = [];
    if (cfg.enabled) {
      if (langType === 'sql' && cfg.sql) syntaxCandidates.push(...SQL_ITEMS);
      if (langType === 'terminal' && cfg.terminal) syntaxCandidates.push(...TERMINAL_ITEMS);
      if (langType === 'java' && cfg.java) syntaxCandidates.push(...JAVA_ITEMS);
    }

    if (syntaxCandidates.length > 0) {
      const isSpecialShort =
        (langType === 'java' && prefix.startsWith('@') && prefix.length >= 1) ||
        (langType === 'terminal' && prefix.startsWith('--') && prefix.length >= 2);
      const minLen = force ? 0 : (isSpecialShort ? 1 : 2);
      if (prefix.length >= minLen) {
        const ranked = rankSyntaxSuggestions(prefix, syntaxCandidates, force);
        if (ranked.length > 0) {
          const coords = Glyph.CodeEditor.getCaretViewportCoords(s);
          if (coords) {
            hideGhost();
            items = ranked;
            activeIdx = 0;
            activeReplaceRange = { start, end };
            renderPopup(prefix, coords);
            return true;
          }
        }
      }
    }
    hidePopup();

    // 2. Document Words Inline Gray Ghost Text (NO popup; disabled by default in config!)
    if (!cfg.words) {
      hideGhost();
      return false;
    }

    // Only display inline gray ghost text when cursor is at the END of a word (never mid-word!)
    const nextCh = ed.value[s] || '';
    const atWordEnd = !nextCh || !/[A-Za-z0-9_-]/.test(nextCh);
    if (!atWordEnd || !/^[A-Za-z_][A-Za-z0-9_-]*$/.test(prefix) || prefix.length < 2) {
      hideGhost();
      return false;
    }

    const bestWord = findBestDocumentWord(ed.value, prefix, s, start, wordEnd);
    if (!bestWord) {
      hideGhost();
      return false;
    }
    return showGhostCode(prefix, bestWord, s);
  }

  function triggerRich() {
    hidePopup();
    if (!rt || rt.contentEditable === 'false') { hideGhost(); return false; }
    const cfg = getConfig();
    if (!cfg.words) { hideGhost(); return false; }

    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed || !rt.contains(sel.anchorNode)) {
      hideGhost();
      return false;
    }
    const node = sel.anchorNode;
    if (node.nodeType !== Node.TEXT_NODE) {
      hideGhost();
      return false;
    }
    const offset = sel.anchorOffset;
    const nextCh = node.data[offset] || '';
    const atWordEnd = !nextCh || !/[A-Za-z0-9_-]/.test(nextCh);
    if (!atWordEnd) { hideGhost(); return false; }

    const before = node.data.slice(Math.max(0, offset - 64), offset);
    const m = before.match(/([A-Za-z_][A-Za-z0-9_-]*)$/);
    const prefix = m ? m[1] : '';
    if (prefix.length < 2) {
      hideGhost();
      return false;
    }

    // Compute exact offset of current token inside rt.textContent so we exclude ONLY the token being typed!
    let flatBeforeNode = 0;
    const walker = document.createTreeWalker(rt, NodeFilter.SHOW_TEXT);
    let n;
    let foundNode = false;
    const chunks = [];
    while ((n = walker.nextNode())) {
      if (n === node) foundNode = true;
      if (!foundNode) flatBeforeNode += n.data.length;
      chunks.push(n.data);
    }
    const fullText = chunks.join('\n');
    // Offset accounts for 1-char newline separators inserted between distinct text nodes
    let exactCaret = 0;
    const w2 = document.createTreeWalker(rt, NodeFilter.SHOW_TEXT);
    let idx = 0;
    while ((n = w2.nextNode())) {
      if (n === node) {
        exactCaret += offset;
        break;
      }
      exactCaret += n.data.length + 1;
      idx++;
    }
    const excludeStart = exactCaret - prefix.length;
    const excludeEnd = exactCaret;

    const bestWord = findBestDocumentWord(fullText, prefix, exactCaret, excludeStart, excludeEnd);
    if (!bestWord) {
      hideGhost();
      return false;
    }

    // Measure caret pixel rect right after the typed character!
    const r = document.createRange();
    if (offset > 0) {
      r.setStart(node, offset - 1);
      r.setEnd(node, offset);
    } else {
      r.setStart(node, 0);
      r.collapse(true);
    }
    let rect = r.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const parentEl = node.parentElement;
      if (parentEl) rect = parentEl.getBoundingClientRect();
    }
    if (!rect || (rect.top === 0 && rect.bottom === 0)) {
      hideGhost();
      return false;
    }

    return showGhostRich(prefix, bestWord, node, offset, rect);
  }

  function trigger(force = false) {
    if (typeof hooks.isTracker === 'function' && hooks.isTracker()) {
      hide();
      return false;
    }
    if (typeof hooks.isRich === 'function' && hooks.isRich()) {
      return triggerRich();
    }
    return triggerCode(force);
  }

  function handleKeyDownCapture(e, surface) {
    // Ctrl+Space manually invokes Syntax Popup (or Ghost Text if words enabled)
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'Space') {
      const cfg = getConfig();
      if (cfg.enabled || cfg.words) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (surface === 'rich') triggerRich();
        else triggerCode(true);
        return;
      }
    }

    // Syntax Popup keyboard navigation & acceptance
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
        hidePopup();
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
        hidePopup();
        return;
      }
    }

    // Inline Gray Ghost-Text acceptance (Tab) & dismissal (Esc / cursor motion)
    if (ghostVisible) {
      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        acceptGhost();
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        hideGhost();
        return;
      }
      if (e.key === 'Enter' || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Home' || e.key === 'End' || e.key === 'PageUp' || e.key === 'PageDown') {
        hideGhost();
        return;
      }
    }

    // Track real user typing keys (ignore Ctrl+Z, Ctrl+V, etc.)
    if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace')) {
      lastTypingTs = Date.now();
    }
  }

  function shouldAutoTriggerFromInput(e) {
    if (e && typeof e.inputType === 'string' && e.inputType) {
      return (
        e.inputType === 'insertText' ||
        e.inputType === 'insertCompositionText' ||
        e.inputType === 'insertFromComposition' ||
        e.inputType === 'insertReplacementText' ||
        e.inputType === 'deleteContentBackward'
      );
    }
    return Date.now() - lastTypingTs < 500;
  }

  function init(elements, callbacks) {
    ed = elements.ed;
    rt = elements.rt;
    hooks = callbacks || {};

    if (ed) {
      ed.addEventListener('keydown', (e) => handleKeyDownCapture(e, 'code'), true);
      ed.addEventListener('input', (e) => {
        if (!shouldAutoTriggerFromInput(e)) {
          hide();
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
          hide();
          return;
        }
        triggerRich();
      });
      rt.addEventListener('scroll', hide, { passive: true });
      rt.addEventListener('blur', () => setTimeout(hide, 120));
      rt.addEventListener('mousedown', hide);
    }

    document.addEventListener('mousedown', (e) => {
      if (isOpen && popupEl && !popupEl.contains(e.target)) {
        hidePopup();
      }
    });
  }

  Glyph.AutoComplete = {
    init,
    trigger,
    acceptSelected,
    acceptGhost,
    hide,
    hidePopup,
    hideGhost,
    isOpen: () => isOpen,
    hasGhost: () => ghostVisible,
    getGhostText: () => (ghostVisible ? ghostSuffix : ''),
    getGhostFullWord: () => (ghostVisible ? ghostFullWord : ''),
    getItems: () => items.slice(),
    SQL_ITEMS,
    TERMINAL_ITEMS,
    JAVA_ITEMS
  };
})(window);
