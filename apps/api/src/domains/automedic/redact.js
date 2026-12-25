'use strict';

/**
 * Hides secrets in log lines before they are stored or shown.
 * The same file lives in the Automedic-Pipeline repository (src/services/redact.js). Change both.
 */

const HIDDEN = '[hidden]';

// Formats their owners publish, as in the rules of gitleaks and GitHub secret scanning
const TOKENS =
  /\b(?:gh[opsur]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{20,}|xox[abeprs]-[\w-]{10,}|[rs]k_(?:live|test)_\w{10,}|whsec_[\w+/=]{16,}|sk-[\w-]{20,}|rnd_\w{16,}|vc[a-z]_\w{16,}|sb_secret_\w{16,}|npm_\w{30,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|SG\.[\w-]{16,}\.[\w-]{16,}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]*)/g;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----.*/g;
/** postgres://user:password@host */
const URL_PASSWORD = /(\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/]{0,100}:)[^\s@/]{1,200}@/gi;
/** API_SECRET=value, "password": "value" */
const NAMED = /(?<!unexpected )\b([\w.-]{0,60}(?:secret|token|passw(?:or)?d|pwd|api[_-]?key|private[_-]?key|access[_-]?key|credential)s?(?:[_-]\w{1,20})?["']?\s{0,3}[=:]\s{0,3}["']?)([^\s"',;]{4,})/gi;
const BEARER = /\b(authorization["']?\s*[:=]\s*["']?(?:bearer|basic|token)\s+|bearer\s+)[\w.~+/=-]{12,}/gi;

/** @param {string} text */
function redact(text) {
  return String(text ?? '')
    .replace(PRIVATE_KEY, HIDDEN)
    .replace(URL_PASSWORD, `$1${HIDDEN}@`)
    .replace(BEARER, `$1${HIDDEN}`)
    .replace(TOKENS, HIDDEN)
    .replace(NAMED, (all, name, value) => (/^(?:undefined|null|true|false|string|number|process\.env\S*|\[hidden\]|\$\{?\w+\}?)$/i.test(value) ? all : `${name}${HIDDEN}`));
}

module.exports = { redact };
