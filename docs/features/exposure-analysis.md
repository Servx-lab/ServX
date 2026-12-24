# Exposure Analysis

Finds what a domain shows to the internet, checks it, and lists what to fix. Server: `apps/api/src/domains/exposure`. Page: `apps/web/src/pages/ExposureAnalysis.tsx`.

## What a scan does

| Step | File | Rules follow |
|---|---|---|
| Finds hosts from the public certificate logs (Cert Spotter, crt.sh) and common names, and drops guesses when the domain answers for every name | `discovery.ts` | subfinder, dnsx |
| Checks HTTPS, the certificate, redirects, security headers, cookies, CORS and outside scripts | `web.ts` | [MDN HTTP Observatory](https://developer.mozilla.org/en-US/observatory/docs/tests_and_scoring) |
| Checks SPF, DMARC, DNSSEC and CAA | `dns.ts` | checkdmarc |
| Checks for names that point to a service nobody holds any more | `dns.ts` | [can-i-take-over-xyz](https://github.com/EdOverflow/can-i-take-over-xyz) |
| Checks whether storage buckets used by the pages list their files to strangers | `web.ts` | |
| Tries sensitive ports, only on servers in the user's own DigitalOcean account. Other addresses are looked up in Shodan when `SHODAN_API_KEY` is set | `ports.ts` | naabu |

## Rules worth knowing

- `net.ts` refuses private and reserved addresses when it connects, so a domain that points at `127.0.0.1` or a cloud metadata address cannot be used to reach ServX's own network. Every request to a scanned host must go through it.
- A check that could not run returns `null`, never an empty list. Its earlier findings stay open and its category reads "Not checked".
- The score is half the average and half the weakest asset (`scoring.ts`). The page shows the same severity weights.
- One scan at a time per user, 20 an hour, 60 hosts per scan. These are kept in memory, which is right for one API server.
- Shodan's free InternetDB is not used: its terms exclude commercial products.
