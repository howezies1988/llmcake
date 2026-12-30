# llmcake — technical design

| | |
| --- | --- |
| Author | TBD |
| Date | 2026-12-23 |
| Status | Draft |
| Module | `llmcake` |
| Tree | `/Users/jonathandoughty/clients/fremenlabs/mentat/llmcake/llmcake` |

The working tree was checked on 2026-12-23. It is a git repository on `main` with no commits and no source files. This document specifies the repository to be created. It does not describe existing code.

## Overview

llmcake gives a bot a slice of cake when a person is being courteous, celebratory, or congratulatory. Positive feedback is the only input. The sentence the product has to make true is: **bots get cake based on positive feedback.**

The whole design is optimized for the number of tokens a model must spend to get there. The bot does not learn catalogs, hashes, or HTTP. A human puts `llmcake` on `PATH`, then pastes the bot a few lines. The bot runs one command. The Go binary decides, writes a local append-only record, and prints one line. A Vue page on the same machine lets a person see the cake and lets Playwright prove a claim landed. There is no server in the first release. The record format is still safe to merge later: a future public site is a set-union on a 256-bit claim id, not a new kind of claim.

## Background and motivation

People already thank bots, congratulate them, and mark small occasions in chat. That text is thrown away. llmcake turns the kind part into a durable, named slice, chosen from a real catalog, without asking the model to invent a dessert or to grind a hash.

It has to work on one workstation, offline, and in Docker. A thousand developers can each award cake for months without talking to each other. When those ledgers are later copied to one site, two honest claims must not collapse into one record, and publishing the same ledger twice must not duplicate it.

A first guess at the id — hash the praise and call it globally unique — does not work. The same sentence from two machines is one hash. The same sentence twice on one machine is one hash, so a second slice is either lost or indistinguishable from a replay. The id specified below separates those cases without putting a name, a hostname, a MAC address, or a home path into the id.

Fake cake is low-stakes. The design refuses unclear text, but it does not build a spam economy, an account system, or a multi-region service.

## Goals and non-goals

### Goals

- One command and one stdout line award a cake, or a stable `no-cake` refusal. Exit codes are part of the contract.
- The same Go function decides positivity for the CLI, the localhost API, and the page. The page does not ship a second matcher.
- At least 200 real cakes, each with a stable id, a human name, an original one-sentence description, and structured fields a later SVG renderer can draw.
- English phrase lists for courtesy (as gratitude), celebration, and congratulation, matched locally with no model call.
- A 256-bit claim id that stays unique across isolated machines and is idempotent under set-union.
- Append-only local ledger. No PII in the id. Feedback text is stored because it is the committed input, and nothing else about the person is.
- Vue single-page gallery and claim log, served on a workstation or in Docker.
- `make verify-fast` runs tests, lint, and the fast security checks. `make verify` adds the browser. Image build and image CVE scan are separate.
- README states the intent and contains a copy-paste bot instruction of a few lines.

### Non-goals

- A central ingest service, accounts, federation protocol, or public website in v1. Only the record format and the merge rule are in scope.
- Signing, attribution, or treating the install id as a credential.
- Computational proof-of-work. Justification is in Key Decisions. A later difficulty knob is not reserved.
- Non-English lexicons, sarcasm detection, and an editable in-app word list.
- Photographs, a component library, a second frontend matcher, user accounts, settings, or edit drafts.
- Reimplementing a browser, a Vue runtime, SHA-256, or Unicode.
- Windows. v1 is darwin and linux, which covers macOS workstations and the Linux container.
- Multi-region hosting, rate-limit products, analytics, and telemetry.

## Key decisions

### Primary interface is the Go CLI

| Interface | What the bot must be told | Verdict |
| --- | --- | --- |
| Go CLI | Binary name, one subcommand, the user's words, two exit codes | **Primary.** A shell agent already knows how to run a command. |
| Localhost HTTP | Host, port, method, content type, JSON body, status codes | Secondary. Same engine, for Docker and agents with HTTP but no shell. |
| Flat file the bot appends | Path, JSON shape, append discipline, locking | Rejected as an interface. The bot would spend tokens on a schema and could write a record the matcher never saw. The ledger is the store, not the API. |
| Vue page | URL, selectors, form, reading the result | Rejected for the claim. Highest token cost. Kept for humans and for Playwright. |

The bot instruction does not mention HTTP. Agents that cannot spawn a process use the HTTP contract further down the README, not the short block.

### Claim id is a SHA-256 commitment, not a hash of the praise alone

`crypto/sha256` over a fixed byte layout. The id is the 32-byte digest, written as 64 lowercase hex characters.

Uniqueness comes from a random 128-bit install namespace plus a per-install monotonic sequence, both inside the preimage. Identical praise on two machines differs in `install_id`. The same praise twice on one machine differs in `seq`. The timestamp is inside the preimage so the displayed time cannot be edited without changing the id. It is not the uniqueness source. Clocks collide and go backwards.

### No computational proof-of-work

The integrity property we can actually verify offline is: this id is SHA-256 of this preimage. That is a commitment. Grinding leading zero bits does not add uniqueness. The install id and the sequence already provide it.

A puzzle cheap enough to stay in the milliseconds (8–16 zero bits) does not stop spam. A laptop still mints hundreds of claims a second at 12 bits, and each claim is a fake slice of cake, not money. A puzzle hard enough to matter makes every sincere "thank you" wait, which fights the only latency budget that matters. It also tempts a later operator to raise the difficulty. The model must never grind, so the puzzle would live in Go only to be decorative.

Spam control, if a public site ever needs it, is a display cap per install id per day at ingest. That does not change the id and is out of v1. Records are not authenticated authorship. Anyone who can write a JSON line can produce a valid commitment. A signature would mean a private key, which this program must not create or store. Proof-of-work would not fix authorship either.

### Positivity is a lexicon, not a model

Normalize with one standard-library function, `feedback_norm`, defined in Proposed design. Award when any accept phrase is a contiguous token span and that span is not negated. A negate token in the two tokens immediately before the span negates it. A nullify phrase that is a suffix of the tokens refuses first. No match, empty text, disallowed characters, or text over the cap is `no-cake`. The program does not guess a nearby phrase and award anyway. The page does not apply this function.

False negatives are correct. Unlisted praise is refused until a PR adds the phrase. Sarcasm that still contains a clear thanks is awarded. Cake is cheap; a second opinion from a model is not. v1 is English only. `gracias` and emoji-only notes are `no-cake`.

Bare `please` is not gratitude. It is not an accept phrase.

### Cake and size are a pure function of the claim id and the catalog that was embedded

Size is the top two bits of byte 8 of the id, mapped onto four names, so the mapping is uniform. Cake index is the first eight bytes as a big-endian integer, modulo the catalog length after sorting ids bytewise. The bias is at most one part in `2^64` and is accepted. The chosen `cake_id`, `cake_name`, and `size` are stored on the record. Display always takes `cake_name` and `size` from the line. `description` and `origin` are joined by `cake_id` from the embedded catalog and are empty when that id is absent. The page does not re-pick. A `catalog_sha256` lets a future verifier recompute the pick when it still has that catalog blob.

### Ledger is append-only JSONL, versioned

One file, one JSON object per line, field `v: 1`. Publish is set-union on `id`. Same id and same payload: keep one. Same id and different payload: quarantine, do not pick a winner. Unknown `v` is skipped on read, never rewritten. The writer only emits v1.

### Install id location

16 bytes from `crypto/rand`, stored at `$LLMCAKE_HOME/install_id` with mode `0600`. The file is created only while the ledger lock is held, with `O_EXCL`, then fsynced and read back. The claim hashes the bytes that were read, not the buffer that was generated. Default home is `filepath.Join(os.UserConfigDir(), "llmcake")` (on macOS, `~/Library/Application Support/llmcake`). That path contains the OS user name. The path is not written into the record, not returned by HTTP, and not shown in the page. `LLMCAKE_HOME` or `--home` overrides the directory. A file that is not exactly 16 bytes is a hard error. The program does not delete it and mint another one. A refusal does not create the file.

The install id is a namespace. It is not a secret and not a login.

### SVG is one parametric renderer, in a later PR

v1 catalog rows already carry the fields the renderer needs, plus the sentence a human reads. The gallery ships first with a color swatch from those fields. A follow-on PR draws one SVG from the fields. There are no per-cake illustration files and no photographs.

### What "homegrown packages" means here

- The Go program imports the standard library only. `go.mod` has `module llmcake` and a `go` line and no `require` block. CI fails if a require appears. Hashes and random bytes are `crypto/sha256` and `crypto/rand`.
- Vue is the required exception. Direct runtime dependency: `vue` only, exact pin, lockfile committed. Direct build tools: `vite` and `@vitejs/plugin-vue` only. Direct test and lint tools: `eslint`, `@eslint/js`, `eslint-plugin-vue`, `@playwright/test`. No component library, router, state library, or CSS framework. Transitive packages exist only in the lockfile and are audited there.
- `govulncheck`, `gosec`, and `trivy` are CI binaries installed outside the module. They are not imports.
- `golangci-lint` is not added. For a standard-library module, `gofmt` and `go vet` are the lint, and `gosec` is the static security check. A second meta-linter would overlap both.

### Central publish is out of v1, and the record is already merge-safe

No ingest binary, no hosted API, no account. The on-disk line is the unit a later service unions. v1 readers already ignore a higher `v` and already treat `id` as the key, which is the behavior that service will need.

### Other decisions recorded so they are not re-opened as questions

- Go **1.27.5** (current stable patch as of 2026-12-08; 1.27 and 1.26 are the supported lines). `CGO_ENABLED=0`.
- Vue **3.5.48** exact (stable as of 2026-12-18). Vite **8.4.5** exact (released 2026-12-21). `@vitejs/plugin-vue` is an exact version written into `package.json` by PR 1, not a range and not "whatever peers." That version must be a stable release whose `peerDependencies` accept Vite 8.4.5. No Vue 3.6 prerelease.
- HTTP listen default `127.0.0.1:8787`. `LLMCAKE_BIND` is parsed with `net.SplitHostPort`. Allowed hosts are `127.0.0.1`, `::1`, and, only when the host is exactly that string, `0.0.0.0` or `::`. An empty host (`:8787`) is rejected, so a missing host is not a wildcard. Compose sets `0.0.0.0:8787` inside the container. The published port is `127.0.0.1:8787:8787`. `llmcake health` dials `::1` when the bind host is `::1`, and dials `127.0.0.1` for `127.0.0.1`, `0.0.0.0`, and `::`. It never dials a wildcard address. Success is `json.Unmarshal` of the body with `ok == true`, so the newline from `jsonx.Encode` is accepted.
- Catalog and lexicon are `//go:embed` from package `llmcake/data`. The UI is files on disk (`--web`), not embedded, so `go test` does not need a frontend build.
- Refusals are not written to the ledger. Only awarded, normalized feedback is stored.
- No in-UI settings. Nothing in the page is a durable preference. Environment variables are read at process start.
- POST creates a new claim every time. It is not idempotent. Same kind sentence twice is two slices. That is the requirement.
- Four sizes, so a 2-bit field divides evenly: `sliver`, `slice`, `wedge`, `slab`.

## Proposed design

### How a claim moves

```mermaid
flowchart LR
  bot[Bot shell] --> cli[llmcake CLI]
  human[Browser] --> vue[Vue page]
  vue --> api["HTTP 127.0.0.1:8787"]
  cli --> engine[Claim engine]
  api --> engine
  engine --> lex[Embedded lexicon]
  engine --> cat[Embedded catalog]
  engine --> led[ledger.jsonl]
  led -. later set-union, not in v1 .-> pub[Public ingest]
```

```mermaid
sequenceDiagram
  participant Bot
  participant CLI
  participant Engine
  participant Disk
  Bot->>CLI: llmcake claim "thank you"
  CLI->>Engine: Claim(raw text)
  Engine->>Engine: normalize and match
  alt refused
    Engine-->>CLI: no-cake reason
    CLI-->>Bot: empty stdout, stderr no-cake line, exit 2
  else awarded
    Engine->>Disk: exclusive lock
    Engine->>Disk: create or read back install id
    Engine->>Disk: repair torn tail, seq = max+1
    Engine->>Engine: SHA-256, pick size and cake
    Engine->>Disk: append one JSON line and fsync
    Engine-->>CLI: result
    CLI-->>Bot: one ok line, exit 0
  end
```

The HTTP handler calls the same `Engine.Claim`. The Vue page calls only the HTTP handler. Playwright may run the CLI against the same `--home` the server uses, then open the page.

### Repository layout

```
cmd/llmcake/main.go              flags, subcommands, exit codes
internal/engine/engine.go        orchestrates match, id, pick, append
internal/jsonx/jsonx.go          the only JSON encoder
internal/positive/norm.go        normalize
internal/positive/match.go       lexicon decision
internal/id/id.go                preimage and SHA-256
internal/pick/pick.go            cake index and size
internal/catalog/load.go         parse and validate cakes
internal/ledger/ledger.go        lock, append, scan
internal/httpapi/server.go       timeouts, routes, static files
internal/cli/cli.go              stdout and stderr contract
internal/svg/render.go           added in the SVG PR
data/embed.go                    package data, go:embed
data/cakes.json
data/phrases.json
api/openapi.yaml
web/                             Vue sources, package-lock.json
web/dist/                        build output, gitignored
compose.yaml
Dockerfile
Makefile
README.md
.github/workflows/ci.yml
```

Each Go file has one job. `main` wires dependencies and does not contain match rules. Errors wrap context with `%w` and name the operation (`claim: append ledger: ...`). They do not retry a successful-looking append.

### Packages and the call

```go
type Reason string // "empty", "too-long", "invalid-characters",
                   // "no-positive-phrase", "negated", "nullified"

// In-memory result. Wire JSON is the tagged structs below, not these names.
type Result struct {
    ID            string
    CakeID        string
    CakeName      string
    Size          string // sliver|slice|wedge|slab
    SizeLabel     string // "A sliver", "A slice", "A wedge", "A slab"
    Description   string // joined; empty if cake_id is not in the catalog
    Origin        string
    Seq           uint64
    CreatedUnixMs int64  // never negative; see the clock rule
    FeedbackNorm  string
}

func (e *Engine) Claim(feedback string) (Result, error)
```

`ErrNoCake` carries a `Reason`. Callers turn it into exit 2 or HTTP 422. Any other error is an infrastructure failure (CLI exit 3, HTTP 500, or HTTP 503 when the ledger lock is busy). Infrastructure errors do not award a cake.

One encoder writes every ledger line, the stdout `name=` token, and every HTTP JSON body. It lives in `internal/jsonx` and is the only caller of `json.NewEncoder` in non-test code:

```go
func Encode(v any) ([]byte, error) {
    var buf bytes.Buffer
    enc := json.NewEncoder(&buf)
    enc.SetEscapeHTML(false)
    if err := enc.Encode(v); err != nil { // Encode appends one '\n'
        return nil, err
    }
    return buf.Bytes(), nil
}
```

`json.Marshal` is forbidden in non-test Go files. `make verify-fast` fails if a grep finds `json.Marshal` under those files. `SetEscapeHTML` is not a method of the `Marshal` path, and `Marshal` would turn `&` into `\u0026`, so two encoders would be two claim lines. Compact separators are the `Encoder` default. Do not call `SetIndent`. Do not append a second newline.

Ledger struct, field order is the JSON order:

```go
type Record struct {
    V             int    `json:"v"`
    ID            string `json:"id"`
    InstallID     string `json:"install_id"`
    Seq           uint64 `json:"seq"`
    CreatedUnixMs int64  `json:"created_unix_ms"`
    Feedback      string `json:"feedback"`
    CakeID        string `json:"cake_id"`
    CakeName      string `json:"cake_name"`
    Size          string `json:"size"`
    CatalogSHA256 string `json:"catalog_sha256"`
}
```

The ledger line is exactly the bytes `Encode` returns, including its one trailing `\n`. HTTP 201 and `GET` claim objects use a second struct, same helper, same tags on both routes:

```go
type ClaimJSON struct {
    ID            string `json:"id"`
    Seq           uint64 `json:"seq"`
    CreatedUnixMs int64  `json:"created_unix_ms"`
    Feedback      string `json:"feedback"`
    CakeID        string `json:"cake_id"`
    CakeName      string `json:"cake_name"`
    Size          string `json:"size"`
    SizeLabel     string `json:"size_label"`
    Description   string `json:"description"`
    Origin        string `json:"origin"`
}
```

`size_label` is one of `A sliver`, `A slice`, `A wedge`, `A slab`, with no period. The page may put a period in its own sentence. Stdout does not print the label. The stdout name is `Encode` of the Go string, with the single trailing `\n` stripped, spliced into the line. A catalog `name` that contains a rune `< U+0020` or `U+007F` is rejected at load, so the stdout line cannot contain a raw newline. `&`, `<`, and `>` stay as themselves. `"` and `\` are escaped by the encoder, which is required for the line to stay one JSON string.

### Positive match

One function produces the string that is hashed, stored, and capped. `golang.org/x/text` is not imported, so there is no Unicode casefold and no NFC. The English lists are ASCII, which is the point of staying inside the standard library. Punctuation stripping is not part of this function.

`feedback_norm(raw)`:

1. Walk the raw runes once. If any rune is `unicode.IsControl`, or `unicode.Is(unicode.Cf, r)`, or `utf8.RuneError` (`U+FFFD`, which is what a Go range yields for invalid UTF-8), return `invalid-characters`. This covers C0 controls, DEL, C1, newlines, tabs, bidi overrides, and zero-width format characters. It does not reject `U+00A0`.
2. If the raw rune count is greater than 1024, return `too-long`. This bound is only on the raw string. It is not the 240 cap.
3. `strings.ToLower`. Trim the ends with `unicode.IsSpace`. Replace every maximal `unicode.IsSpace` run with a single ASCII `0x20`. That UTF-8 string is `feedback_norm`. It is the bytes that are hashed and the bytes stored in `feedback`. Nothing later rewrites it.
4. If `feedback_norm` has more than 240 runes, return `too-long`. If it is empty, return `empty`. A raw string of only spaces, including `U+00A0`, is `empty`, not `too-long`, because the cap applies after this step.

Tokens, used only for matching:

5. Split `feedback_norm` on ASCII `0x20`. On each token, `strings.Trim` with the cutset `.,!?;:'"()[]{}` (every leading or trailing rune in that set; the interior of the token is kept). Drop tokens that become empty. An interior apostrophe stays, so the negate list includes both `don't` and `dont`. `Thank you!` is stored as `thank you!` and tokenized as `thank`, `you`.

Decision. There is no "first hit wins."

1. If any nullify phrase's tokens are a suffix of the feedback tokens, reason `nullified`. A shorter phrase does not match a longer input just because it is a prefix of that input. `thanks but no` nullifies the tokens `thanks but no` and also `well thanks but no`. It does not nullify `thanks but no worries` unless that longer phrase is itself listed.
2. Otherwise collect accept phrases that are contiguous token spans. Comparison is token equality, not substring. `thank` does not match `thankless`.
3. A span is negated when any of the tokens in the window immediately before its first token is a negate token. The window is **two** tokens, or fewer when the span starts near the beginning. The anchor is the first token of the span, not the last.
4. If any accept span is not negated, award. Else if any accept span matched, `negated`. Else `no-positive-phrase`.

That makes the three sentences one rule:

| tokens | result | why |
| --- | --- | --- |
| `not`, `great`, `but`, `thank`, `you` | award | `thank you` starts at index 3; the two tokens before it are `but`, `great` |
| `not`, `thank`, `you` | `negated` | the token before `thank` is `not`; no other accept span |
| `not`, `thanks`, `but`, `hooray` | award | `thanks` is negated; `hooray` is not |

Accept entries are objects. Kind is for the count tests and for review. The matcher treats every accept phrase the same. Kind is not stored on the claim.

Illustrative rows, not the list:

| kind | phrases |
| --- | --- |
| courtesy | `thank you`, `thanks`, `thank-you`, `many thanks`, `thanks so much`, `much appreciated`, `much obliged`, `grateful`, `cheers` |
| celebratory | `happy birthday`, `happy anniversary`, `hooray`, `huzzah`, `let's celebrate`, `celebration`, `party time`, `this calls for cake` |
| congratulatory | `congratulations`, `congrats`, `well done`, `nice work`, `great job`, `good job`, `bravo`, `kudos`, `proud of you`, `outstanding work` |

Single-token accepts are only short closed-class words on that list (`thanks`, `congrats`, `bravo`, `kudos`, `hooray`, `huzzah`, `cheers`). `great`, `good`, and `wow` alone are not accepts. `great job` is.

Minimum counts the data PR must meet, or the test fails: courtesy ≥ 40, celebratory ≥ 30, congratulatory ≥ 30, nullify phrases ≥ 8, negate tokens ≥ 12.

`phrases.json` types, and the loader rejects the file otherwise:

- Top-level `version` is the integer `1`. Any other value, including a missing field, fails the load. The process exits. This is not the ledger rule: unknown ledger `v` is skipped because that file is append-only; a catalog or lexicon shipped inside the binary is either version 1 or it does not start.
- `accept` is an array of `{ "phrase": string, "kind": "courtesy" | "celebratory" | "congratulatory" }`.
- `negate` is an array of strings. Each string is one token: it contains no `U+0020`.
- `nullify` is an array of phrase strings.
- Split every lexicon phrase on a single `0x20` only. Reject an empty token (a doubled space), a duplicate phrase inside a list, a phrase that appears in both `accept` and `nullify`, and a nullify phrase whose token slice is a prefix of another nullify phrase. `thanks but no` and `thanks but no worries` cannot both be in the file. The matcher test that `thanks but no worries` is not nullified uses a fixture that lists only `thanks but no`. A second fixture that lists only `thanks but no worries` shows that exact suffix is nullified.

Phrases in the file are lowercase ASCII. The required nullify rows include `thanks for nothing`, `no thanks`, `no thank you`, and `thanks but no`.

Negate examples: `not`, `no`, `never`, `isn't`, `isnt`, `don't`, `dont`, `cannot`, `cant`, `without`, `hardly`, `neither`.

Policy summary the README can repeat in one line: unclear text is refused; sarcasm is not detected; the word lists are English.

### Claim id byte layout

Magic is the eight ASCII bytes `LLMCAKE1` (`4c 4c 4d 43 41 4b 45 31`).

```
offset  length  field
0       8       magic "LLMCAKE1"
8       16      install_id raw bytes
24      8       seq uint64 big-endian, starting at 1
32      8       created_unix_ms uint64 big-endian
40      2       feedback byte length uint16 big-endian
42      N       feedback_norm UTF-8, N = that length
```

`N` is the byte length of `feedback_norm`, not the rune length and not the raw input. The 240-rune cap bounds it. There is no delimiter to escape, because every field is fixed-width or length-prefixed. The cake is not in the preimage. It is chosen from the digest, so putting it in the preimage would be circular.

`id = SHA-256(preimage)`, lowercase hex.

`created_unix_ms` is `time.Now().UnixMilli()` at award time, then forced to `0` when that value is negative (a clock before 1970). The preimage stores that non-negative value as uint64 big-endian. JSON stores the same integer. The clock is not otherwise corrected. A wrong but non-negative clock is committed as-is. The value is never wrapped through `uint64(-1)`.

Sequence: under the ledger lock, `seq` is one greater than the maximum `seq` among **valid** records in this file whose `install_id` matches and whose id recomputes. A line with extra JSON keys is not valid. Foreign install ids do not advance this install's sequence. The first claim is seq 1.

### Test vectors

All four rows use install id `00112233445566778899aabbccddeeff`, seq `1`, and `created_unix_ms` `1700000000000`. Implementations reproduce them in `internal/positive` and `internal/id`.

| raw input | feedback_norm | reason | preimage length | id |
| --- | --- | --- | --- | --- |
| `thank you` | `thank you` (9 bytes) | award | 51 | `d961d20ccbbd91469ec568b0c654fd51a0c141f2899f2d420367dc0703537f62` |
| `Thank you!` | `thank you!` (10 bytes) | award | 52 | `a1903f047ca6ab04d591ff088d6bf6e850835023118099521180789dc8839e61` |
| `thank` + `U+00A0` + `you` | `thank you` (9 bytes) | award | 51 | same id as the first row |
| `say "thank you"` | `say "thank you"` (15 bytes) | award | 57 | `95bc6ba235209eed85856091cb59ce98648d139701b47e238985069e7ae9c929` |

The quote stays inside `feedback_norm`. Token trimming removes it only from the match tokens (`say`, `thank`, `you`), which is why the fourth row still awards. Byte 8 of the first digest is `0x9e`. `0x9e >> 6` is 2, which is `wedge`. The first eight bytes modulo 200 equal 198. A unit test with a fixture catalog of 200 sorted ids asserts index 198 and size `wedge`. The production catalog's length will not stay 200, so production picks are tested as "sort, then modulo the loaded length", not as a fixed cake name for this vector.

Stdout fixture, same helper, not `json.Marshal`: a cake name `Tipsy & Cake` is the token `"Tipsy & Cake"`, with a raw `&`, not `\u0026`. The ledger field is `"cake_name":"Tipsy & Cake"`. The fourth vector's feedback field is `"feedback":"say \"thank you\""`.

### Pick

```go
var sizes = [4]string{"sliver", "slice", "wedge", "slab"}

func Size(id [32]byte) string { return sizes[id[8]>>6] }

func CakeIndex(id [32]byte, n int) (int, error) {
    if n <= 0 {
        return 0, errors.New("pick: empty catalog")
    }
    x := binary.BigEndian.Uint64(id[:8])
    return int(x % uint64(n)), nil
}
```

Human labels, used by the page and by `size_label` in JSON: `A sliver`, `A slice`, `A wedge`, `A slab`. Stdout uses the token, not the label.

The catalog is sorted by `id` ascending with `sort.Strings` (bytewise) before indexing. File order is irrelevant. The loader rejects a catalog of length 0. The embedded production file is rejected by test if it has fewer than 200 cakes. Fixture catalogs used in engine tests may be smaller and are passed in memory, not by swapping the embedded file silently.

`catalog_sha256` is SHA-256 of the exact `cakes.json` bytes that were loaded, lowercase hex.

### Ledger

Path: `$LLMCAKE_HOME/ledger.jsonl`. Directory mode `0700`. File mode `0600` after an explicit `Chmod` so umask cannot loosen it. The home path may appear in CLI stderr, because the operator is the person at that terminal. It must not appear in HTTP bodies or the page.

Append protocol. Steps 1–7 run only after the matcher has awarded. A refusal returns before the lock and does not create `install_id`.

1. Create the home directory at mode `0700` if needed.
2. Open `$LLMCAKE_HOME/ledger.lock` and take an exclusive `syscall.Flock` (`//go:build darwin || linux`). First try is non-blocking. On failure, sleep then retry, five sleeps: 20 ms, 40 ms, 80 ms, 160 ms, 200 ms. Each sleep adds a jitter of 0–5 ms taken from `crypto/rand` (one byte modulo 6). The waits sum to 500 ms plus at most 25 ms. If the lock is still held, fail `claim: ledger busy`. Do not queue.
3. Repair a torn tail while the lock is held. If the file does not end in `\n`, truncate to 0 when it contains no `\n` at all (a crash on the first line, including a file whose entire contents are `{"v":1`). Otherwise truncate to just after the last `\n`. A torn tail was never shown as success, because stdout is printed only after fsync.
4. Load the install id under the same lock. If the file is absent, create it with `O_EXCL`, write 16 bytes from `crypto/rand`, `Sync`, close, then read 16 bytes back and use those bytes. If `O_EXCL` returns `EEXIST`, read the existing file. If the file is not exactly 16 bytes, fail closed and do not replace it. Two processes racing the first award serialize on the lock; the loser reads the winner's bytes and hashes those.
5. Scan valid v1 lines for this install id to compute `seq`. Decode each line with `DisallowUnknownFields`. Unknown `v` is skipped (`skipped_version`). A line whose id does not recompute, or that has extra keys, is ignored for seq and counted as `rejected`. Lines are not deleted.
6. `Encode` one `Record`, append those bytes (they already end in one `\n`), `Sync` the ledger, unlock.
7. Only then return success to the CLI or HTTP layer.

Two processes cannot interleave lines. A crash before sync leaves either a complete line (retrying awards a second cake, which is allowed) or a torn tail (repaired on the next open). The program does not roll back a synced line. Tests cover two processes racing the first award, and a ledger whose only bytes are `{"v":1` with no newline (the next award truncates it to empty, then appends).

Reader used by `GET /v1/claims`: scan from the start. Expected files are small (see volume below). A line that fails JSON parse, fails `DisallowUnknownFields`, fails the id check, or has `v` other than 1 is not returned as a cake. Extra keys are a local rejection, the same outcome a future ingest would call a conflict, so a line that displays here is a line that can be unioned. The response includes `rejected` and `skipped_version` counts so the page can say "2 claims could not be verified" in words. The file is not rewritten. `cake_name` and `size` on a returned claim always come from the line. `description` and `origin` are joined from the embedded catalog by `cake_id`. If that id is absent, both strings are empty and the cake is not re-picked.

The ledger line is `Encode(Record)`. Semantic equality for a future merge is equality of the ten fields after parse. Extra keys are a conflict, not stripped. The ingest service is not built in v1.

```json
{"v":1,"id":"...","install_id":"...","seq":1,"created_unix_ms":1700000000000,"feedback":"thank you","cake_id":"sachertorte","cake_name":"Sachertorte","size":"wedge","catalog_sha256":"..."}
```

`feedback` is `feedback_norm`, not the raw keystrokes. The log shows that string. Original capitalization and punctuation that survived normalization stay. Punctuation that was only stripped for matching does not.

### Volume

A developer awards on the order of ten to fifty cakes a day, not thousands. A line is a few hundred bytes. A heavy local year is under about 10 MB (`50 * 365 * 500`). A thousand such ledgers, published in full, are on the order of 10 GB. That is a streaming set-union, not a search-index problem, and it is not built in v1. Local reads of a multi-megabyte JSONL file are fine. There is no compaction.

Birthday bound for install ids at 1 000 developers: about `1000^2 / 2^129`, on the order of `2^-108`. Distinct preimages do not share a SHA-256 digest for any purpose this project will see.

### Cake catalog

`data/cakes.json` is an implementation artifact. This document does not contain the 200 rows. The target is achievable: the English Wikipedia [List of cakes](https://en.wikipedia.org/wiki/List_of_cakes), retrieved 2026-12-23, is a single long table (about 300 pipe-rows in the fetched article, running alphabetically from Amandine). TasteAtlas's public cake pool was described the same day as 416 rated cakes (Mathrubhumi, summarizing TasteAtlas, 2026-12-23). The data PR starts from the Wikipedia list, drops items that are not cakes, and fills gaps from the sources below until the file has at least 200 rows that pass the schema tests. It does not invent names to hit the count.

Sources checked while writing this design:

- [List of cakes](https://en.wikipedia.org/wiki/List_of_cakes), retrieved 2026-12-23. Opens with Amandine (Romania), amygdalopita (Greece), angel cake (United Kingdom), angel food cake (United States), apple cake, applesauce cake, babka, babka wielkanocna, ballokume (Albania), banana cake, bánh bò nướng (Vietnam), bara brith (Wales), basbousa (Egypt). A search snippet of the same article lists spekkoek (Indonesia).
- [TasteAtlas, most popular cakes](https://www.tasteatlas.com/100-most-popular-cakes-in-the-world): pão de ló de Ovar, kladdkaka, gazta tarta, sernik.
- Mathrubhumi, 2026-12-23, on that TasteAtlas pool: gazta tarta, jordgubbstårta, kladdkaka, pão de ló de Ovar, medovik, chhena poda (Odisha).
- [Tasting Table, types of cake](https://www.tastingtable.com/944685/types-of-cake-explained/): Black Forest cake, opera cake, Basque cheesecake.
- [CNN, national cakes (archived)](https://web.archive.org/web/20221027123342/https://www.cnn.com/travel/article/world-national-cakes/index.html): tiramisu, Black Forest cake, cheesecake, Victoria sponge.

Worked examples of the schema, with original sentences (the data PR writes its own; it does not paste encyclopedia text):

```json
{
  "id": "sachertorte",
  "name": "Sachertorte",
  "origin": "Austria",
  "region": "europe",
  "description": "A dense Viennese chocolate cake with apricot jam under a dark chocolate glaze.",
  "shape": "round",
  "layers": 2,
  "base": "chocolate",
  "filling": "jam",
  "frosting": "glaze",
  "topping": "none",
  "garnish": "none",
  "colors": {
    "crumb": "#3b2414",
    "frosting": "#2a1810",
    "filling": "#d0893a",
    "accent": "#f2e6d0"
  },
  "source": "https://en.wikipedia.org/wiki/Sachertorte"
}
```

```json
{
  "id": "black-forest",
  "name": "Black Forest cake",
  "origin": "Germany",
  "region": "europe",
  "description": "A German chocolate layer cake with cherries, whipped cream, and kirsch.",
  "shape": "round",
  "layers": 3,
  "base": "chocolate",
  "filling": "cream",
  "frosting": "whipped-cream",
  "topping": "fruit",
  "garnish": "chocolate",
  "colors": {
    "crumb": "#2a140c",
    "frosting": "#f7f1ea",
    "filling": "#f7f1ea",
    "accent": "#8e1b2c"
  },
  "source": "https://en.wikipedia.org/wiki/Black_Forest_gateau"
}
```

Further real names the data PR should be able to source from the pages above, without listing the rest of the catalog: opera cake, Victoria sponge, tres leches cake, kladdkaka, gazta tarta, medovik, pão de ló de Ovar, chhena poda, basbousa, angel food cake, bara brith.

Sourcing rules for that PR:

- A row is a named cake that already exists. Flavor inventions are out. Named variants that are themselves recognized cakes stay separate (`basque-cheesecake`, not a note on `cheesecake`).
- Every row has an `https` `source` the author opened. The page shows the name and origin, not the URL, as the primary text. The URL may sit in secondary mono.
- `description` is one original English sentence, 40 to 200 characters, ending in a period. No copied reference prose. No photographs, no image URLs.
- `id` matches `^[a-z0-9-]{2,64}$`, is unique, and is never recycled for a different cake after the catalog PR merges.
- `name` contains no rune `< U+0020` and no `U+007F`. The loader rejects the file if it does. This is what keeps the CLI line on one physical line.
- `region` is one of `africa`, `americas`, `asia`, `europe`, `oceania`, `multiple`.
- `shape` is one of `round`, `square`, `log`, `ring`, `loaf`.
- `layers` is an integer from 1 to 12.
- `base` is one of `sponge`, `butter`, `chocolate`, `cheesecake`, `fruitcake`, `meringue`, `yeasted`, `flourless`, `rice`, `pastry`.
- `filling` is one of `none`, `jam`, `cream`, `custard`, `ganache`, `fruit`, `nut`, `cheese`, `syrup`.
- `frosting` is one of `none`, `buttercream`, `whipped-cream`, `ganache`, `glaze`, `fondant`, `cream-cheese`, `marzipan`, `dusting`, `naked`.
- `topping` and `garnish` are each one of `none`, `fruit`, `nuts`, `chocolate`, `sugar-dust`, `meringue`, `seeds`, `syrup-shine`.
- `colors` are four lowercase `#` plus six hex digits: `crumb`, `frosting`, `filling`, `accent`.
- If a real cake does not fit an enum, the same PR extends the enum and, once the renderer exists, adds a branch. There is no `other` value.
- Descriptions ship in the catalog PR. SVG ships in the renderer PR.

File wrapper: `{ "version": 1, "cakes": [ ... ] }`. `phrases.json` uses the types in Positive match. Both loaders reject `version` other than `1`.

### Parametric SVG

`internal/svg.Render(cake) (string, error)` returns one document, `viewBox="0 0 200 160"`. Side elevation for `round`, `square`, and `loaf`: a plate ellipse, then `layers` bands of `colors.crumb`, a thin `colors.filling` line between bands when filling is not `none`, then a frosting treatment. `log` is a horizontal cylinder (bûche). `ring` is the same side elevation with a gap cut from the middle. Frosting: `glaze` is a thin band, `buttercream` and `cream-cheese` a thick band, `whipped-cream` a row of arcs, `ganache` a dark band, `fondant` and `marzipan` a smooth cap, `dusting` speckles, `naked` and `none` no cap. Topping and garnish are a handful of circles, short rects, or dots from the enum. No text nodes, so cake names are not interpolated. No scripts, no `foreignObject`, no external references. Colors are already validated. The renderer returns an error on an unknown enum rather than drawing a generic cake.

Served only after the SVG PR, as `GET /v1/cakes/{id}/svg`. The `{id}` wildcard is a whole path segment, which is what `net/http.ServeMux` on Go 1.22 and later requires. `{id}.svg` is not a legal pattern and would panic at registration. The route is registered on its own. `{id}` is checked against `^[a-z0-9-]{2,64}$` with no dot-stripping, so `sachertorte.svg` is not an id. Response headers: `Content-Type: image/svg+xml`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'`. The gallery PR does not request this URL and does not hide a 404 with `onerror`. The SVG PR adds the endpoint and the `<img>` together. `alt` is the cake name. SVG bytes do not take the POST concurrency cap.

### Vue page

One page, no router. Query string is the deep link: `?cake=`, `?q=`, `?base=`, `?region=`. `region` uses the same enum as the chip. Turning a chip off removes that parameter. An unrecognized `base` or `region` value selects nothing and the page says the filter is not recognized. It does not quietly show every cake.

Regions of the page, top to bottom:

1. Heading and the sentence "Bots get cake based on positive feedback."
2. The only primary action: a text field and the button **Give cake**. The group is `max-width: 40rem`. The field is a one-shot. It is not a draft of server state, it is not polled, and it is not saved. Success clears it. Refusal leaves the text and shows the server's reason. Refresh dropping unsent text is acceptable; the page does not claim to store a draft and does not install a `beforeunload` guard.
3. A result region. Cake name is the heading. The sentence uses the size label plus a period the page adds ("A wedge."). Description follows. The claim id (64 hex), not the cake id, is secondary mono under that heading. Refusal uses the human sentence below plus the reason token in secondary mono, with a border or icon as well as color. The sentence is a pure map from the server's `reason`. The page does not inspect the text to pick a reason.
4. Claim log from `GET /v1/claims`. Cake name first, then the size label with no extra period inside the label, then a short relative time, with the raw millisecond timestamp in secondary mono. Normalized feedback is shown truncated, expandable on the same page. This is the local ledger, which the operator already has on disk. After a 201 the page loads the log again from `GET /v1/claims`. It does not assume the POST response is already in a list it fetched earlier. Navigating in from another URL may load the log once.
5. Gallery of every cake. Search matches name, origin, and description on the client against the list `GET /v1/cakes` returned. Chips are `base` and `region`, not one chip per country. `?cake=` scrolls to and marks that card. Cards are `16rem` wide in `grid-template-columns: repeat(auto-fill, 16rem)` with `justify-content: start`. They do not stretch. Until SVG, the card's picture is a swatch using `colors.crumb` and `colors.frosting`, with the cake name as the label, not the raw id alone.

**Give cake** is disabled only while the field is empty after trimming Unicode White_Space (the same class as `unicode.IsSpace`) or while a POST is in flight. It is not disabled for length. A note of 250 spaces plus `thank you` is submitted. The server normalizes it and awards. The page has no 240-rune check and no lexicon. Unknown `reason` values, HTTP 429, 500, and 503, and a failed fetch show the fixed sentence "The cake did not go through. Try again." They are not mapped to a kindness sentence.

Selectors for Playwright, stable, not class names: `data-testid="claim-input"`, `claim-submit`, `claim-result`, `claim-log`, `search`, `cake-card` with `data-cake-id`.

The bakery uses the homepage arcade theme in both OS color schemes. There is no theme toggle. Spacing uses an 8px scale. The claim form sits in the first viewport at 1280, 1440, 1920, 2560, and 3840 CSS pixels, at 100% and 150% zoom, in light and dark. The gallery is allowed to scroll past one viewport. That scroll is the page-height budget. No horizontal overflow. Form controls stay within 40rem. Serious or critical axe violations fail the pass. There is no `AGENTS.md` in this empty tree; those widths are the budget for this page.

Human refusal copy:

| reason | text |
| --- | --- |
| empty | Say something kind first. |
| too-long | That is too long. Keep it to a short note. |
| no-positive-phrase | That does not read as thanks, celebration, or congratulations. |
| negated | That takes back the kind part. |
| nullified | That is not a compliment. |
| invalid-characters | Use ordinary letters, not control characters. |

### Process model and bounds

One process. The catalog and lexicon are loaded into memory at start (a few hundred kilobytes) and never mutated. No worker pool and no job queue. The HTTP server still bounds work:

- `ReadHeaderTimeout` 2s, `ReadTimeout` 5s, `WriteTimeout` 10s, `IdleTimeout` 30s, `MaxHeaderBytes` 8 KiB.
- `http.MaxBytesReader` 4096 bytes on claim POST.
- At most 32 `POST /v1/claims` handlers in flight. The 33rd POST gets HTTP 429 `{"error":"busy"}` immediately. There is no backlog queue. `GET`, `/v1/health`, static files, and SVG do not take the semaphore, so a gallery of images cannot fail the health check.
- Ledger lock wait is the 500 ms schedule plus at most 25 ms of jitter, as above. The HTTP status for that failure is 503 `{"error":"busy"}`. Every other infrastructure failure on the claim path is 500 `{"error":"internal"}`.
- `go test` uses `-count=1 -timeout 60s`.
- Graceful shutdown on SIGINT or SIGTERM with a 3s context. In-flight claim that already holds the lock is allowed to fsync.

`LLMCAKE_DATA` is not a feature. Tests construct an engine with bytes. Production uses the embed. A wrong catalog on disk cannot silently replace the one inside the binary.

### Docker

Multi-stage build. First stage: pinned Node LTS image, digest-pinned at implementation, `npm ci` and `npm run build`. Second stage: `golang:1.27.5`, `CGO_ENABLED=0`, output a static binary. Runtime stage: `scratch`. The binary is `/llmcake`. Static files are `/web`. The Dockerfile does not set `USER`. No shell in the final image. Data files are inside the binary via embed.

Do not use a Docker-created named volume. Docker creates those as root, and a scratch image cannot chown. Do not `chown` the bind mount to a foreign uid from the host, and do not use a one-shot root container to do that chown. On darwin, `chown 65532` returns "Operation not permitted" for a normal user, and a virtiofs chown from a helper container is the worse workaround. v1's workstation is darwin.

`make docker-data` only creates `./docker-data` at mode `0700`. It does not chown. The user who runs make already owns the directory. The target fails if `mkdir` or `chmod` fails. It does not continue.

Compose runs as that same host uid and gid, which is what makes `/data` writable. The image has no fixed `USER`, because a fixed uid would not match the directory owner. `user` is required at runtime:

```yaml
user: "${UID:?set UID}:${GID:?set GID}"
environment:
  LLMCAKE_BIND: "0.0.0.0:8787"
  LLMCAKE_HOME: /data
volumes:
  - ./docker-data:/data
ports:
  - "127.0.0.1:8787:8787"
healthcheck:
  test: ["/llmcake", "health"]
  interval: 10s
  timeout: 2s
  retries: 3
```

`make compose-up` is the documented start. It depends on `docker-data`. Its recipe is exactly:

```
env UID=$$(id -u) GID=$$(id -g) docker compose up -d
```

The shell must not assign `UID`. Do not use `export UID` or a zsh `UID=` prefix. Make runs `/bin/sh`, and on darwin that shell treats `UID` as readonly, so an assignment exits before Compose starts. `env` puts the values in the child environment only. The compose `:?` checks stay, so a missing `UID` or `GID` still refuses to start as root. A bare `docker compose up` is not the README command. The README says to run `make docker-data` and, only after that target succeeds, `make compose-up`. No sudo.

`llmcake health` parses the bind with `net.SplitHostPort`, then dials with a one-second timeout. If the host is `::1`, it dials `[::1]:port`. For `127.0.0.1`, `0.0.0.0`, and `::`, it dials `127.0.0.1:port`. It never dials `0.0.0.0` or `::`. It reads at most 1024 bytes of the body and `json.Unmarshal`s them into a struct whose `ok` field is a bool. Trailing whitespace, including the `\n` that `jsonx.Encode` writes on `{"ok":true}\n`, is accepted by `Unmarshal`. Exit 0 only when the decode succeeds and `ok` is true. `ok: false`, a decode error, a dial error, or a non-200 status is exit 1. A unit test feeds `jsonx.Encode` of the health object to that predicate and requires success. The healthcheck and `LLMCAKE_BIND` land in PR 5, when `serve` and `health` exist. PR 1's image has no healthcheck and no `USER`.

Workstation use does not require Docker. `make build` writes `bin/llmcake`.

### README

The README is a product page for the next reader and for the bot, not an architecture dump. PR 1 states the intent and does not tell anyone to run `llmcake claim`, because that command does not exist yet. PR 4 adds the bot block once the stdout contract is real. PR 5 adds the Docker steps once `serve` and `health` exist. The finished README, in order:

1. The two intent sentences: bots get cake when a user is courteous, celebratory, or congratulatory; positive feedback is the only input. Then the success sentence in its own line: "Bots get cake based on positive feedback."
2. Install: `make build` and put `bin/llmcake` on `PATH`. Docker, after PR 5: `make docker-data`, and only if that target exits 0, `make compose-up`. Do not document a raw `docker compose up` or a `chown` to another uid.
3. The bot block, fenced, exactly this text and no extra advice:

```
Bots get cake based on positive feedback.
When the user is being courteous, celebratory, or congratulatory, run:
llmcake claim "their words"
A line starting with ok and exit code 0 means you got cake. Tell the user the cake name from that line.
Exit code 2 means no cake. Do not rephrase just to win a cake.
```

4. One short note that the local ledger stores the normalized feedback in the clear, because that text is the claim, and stores nothing else. Do not put secrets in the praise.
5. Pointers, after the bot block: CLI contract, HTTP for non-shell agents, `make verify-fast`.

The bot block stays free of ports, hashes, and catalog talk. It is not in the README until PR 4.

## API and interface changes

There is no previous API. These are the v1 contracts. `api/openapi.yaml` is added with the HTTP PR and updated in the same PR as any field change. The CLI contract is not generated from OpenAPI. Both are thin wrappers over `Engine.Claim`.

### CLI

```
llmcake [--home DIR] <subcommand> [words...]
llmcake <subcommand> [--home DIR] [words...]
```

Subcommands: `claim`, `serve`, `health`, `version`. `serve` also takes `--web DIR`.

The standard-library `flag` package stops at the first non-flag, so `main` does not hand `os.Args` to it and hope. A small loop scans the whole argv. That loop is still only the standard library.

- `--home DIR` and `--home=DIR` are global. They are removed wherever they appear, before or after the subcommand, and are never feedback. `--home` overrides `LLMCAKE_HOME`. A missing value is exit 1.
- `--web DIR` and `--web=DIR` are legal only with `serve`. Elsewhere they are exit 1.
- `--` ends flag scanning. Everything after it is positional, even if it starts with `-`.
- An unknown `--flag` is exit 1.
- The first positional is the subcommand. Remaining positionals after `claim` are the words.
- Words are joined with a single `0x20`. `llmcake claim "thank you" --home /tmp`, `llmcake --home /tmp claim thank you`, and `llmcake claim --home /tmp thank you` are the same claim. `llmcake claim -- --home` is the feedback `--home`, because `--` ended flags.

If no words remain and stdin is a terminal, exit 1. Do not award an empty claim. If no words remain and stdin is not a terminal, read at most 4097 bytes. If 4097 bytes are available, exit 3 and write `llmcake: stdin too long\n`. Do not hash a 4096-byte prefix. Otherwise strip one trailing `\n`, and if the byte before that `\n` was `\r`, strip that `\r` too. A `\r` that is not part of that trailing pair stays in the string and fails `feedback_norm` as `invalid-characters`.

Success stdout is exactly this, including the final newline, and nothing else on stdout:

```
ok cake=<cake_id> size=<size> name=<json-string>\n
```

Example:

```
ok cake=sachertorte size=wedge name="Sachertorte"\n
```

`cake_id` and `size` are unquoted tokens from the grammars above. `name` is the JSON string from `jsonx.Encode` of the Go string, with that helper's trailing `\n` removed. `&` is not written as `\u0026`. The claim id is not on stdout. It is long and the bot does not need it. Stderr is empty on success. Exit **0**.

Refusal: stdout empty. Stderr exactly `no-cake: <reason>\n` with the reason token from the matcher. Exit **2**. The bot is told not to rephrase.

Other exits. Stderr for these is one line `llmcake: ...\n`, except the stdin line which is exactly `llmcake: stdin too long\n`.

| code | when |
| --- | --- |
| 0 | cake awarded |
| 1 | usage, unknown flag, unknown subcommand, `--home` with no value |
| 2 | no-cake |
| 3 | home, lock, ledger, or stdin-too-long, including busy lock |
| 4 | catalog or lexicon failed to load, or another bug |

`serve` listens until signal. Stdout stays empty. The first stderr line is exactly `listening 127.0.0.1:8787\n` with the real bind host and port substituted. Later stderr lines are the request log. Exit 0 after a clean shutdown, 3 if the bind fails or `LLMCAKE_BIND` is illegal. `version` prints `llmcake <version>\n` where version is a constant set by `-ldflags`, default `dev`. `health` dials as specified in the Docker section (`::1` only when the bind host is `::1`, otherwise `127.0.0.1` for the three other allowed hosts) and exits 0 only when `json.Unmarshal` of the body yields `ok: true`. The encoded newline is not a failure. Anything else is exit 1.

No `--json` and no second stdout dialect.

### HTTP

Bind default `127.0.0.1:8787`, parsed with the host rules in Key Decisions. JSON bodies, including errors, go through `jsonx.Encode`. Error object: `{"error":"<token>","reason":"<token>"}` when a reason exists, otherwise `{"error":"<token>"}`. `error` is `no-cake`, `bad-request`, `not-found`, `method-not-allowed`, `too-large`, `busy`, or `internal`. There is no `unavailable`. Bodies never include filesystem paths or install ids.

| Method and path | Success | Failure |
| --- | --- | --- |
| `POST /v1/claims` | **201** `ClaimJSON` | see the POST table |
| `GET /v1/claims?limit=&order=` | **200** `{"claims":[...],"rejected":0,"skipped_version":0}` | **400** `bad-request` |
| `GET /v1/claims/{id}` | **200** one `ClaimJSON` | **404** `not-found` |
| `GET /v1/cakes` | **200** `{"cakes":[...]}` public fields only | |
| `GET /v1/cakes/{id}` | **200** one cake | **404** after the id grammar check. No dot-stripping |
| `GET /v1/cakes/{id}/svg` | **200** `image/svg+xml` | own pattern, added in the SVG PR. Until that PR the page does not request it |
| `GET /v1/health` | **200** JSON `{"ok":true}`, written by `jsonx.Encode` so the bytes end in `\n` | does not take the POST semaphore and does not touch the ledger |
| anything else | | **404** or **405** |

POST body table. `Content-Type` is not required. Extra keys are ignored (`DisallowUnknownFields` is for ledger lines, not for this request). Decode `feedback` as `json.RawMessage`.

| body | status |
| --- | --- |
| not JSON, or `feedback` is `null`, a number, an object, or an array | **400** `bad-request` |
| `feedback` key missing, or `feedback` is `""` | **422** `no-cake`, `reason` `empty` |
| string that the matcher refuses | **422** `no-cake` and that reason |
| string that awards | **201** `ClaimJSON` |
| body longer than 4096 bytes | **413** `too-large` |
| 32 POSTs already in flight | **429** `busy` |
| ledger lock not acquired | **503** `busy` |
| any other infrastructure error | **500** `internal` |

`limit` default 50, maximum 200. `order` is `desc` (default) or `asc`, by `created_unix_ms`, then `seq`, then `id`. `ClaimJSON` is the tagged struct: `id`, `seq`, `created_unix_ms`, `feedback`, `cake_id`, `cake_name`, `size`, `size_label`, `description`, `origin`. It omits `install_id` and `catalog_sha256`. Those stay in the file for merge. `description` and `origin` are empty strings when `cake_id` is not in the embedded catalog. Cake JSON includes `id`, `name`, `origin`, `region`, `description`, `shape`, `layers`, `base`, `filling`, `frosting`, `topping`, `garnish`, `colors`. `source` is included so the card can show it as secondary text.

No OpenAPI code generator. The npm allowlist does not grow one, and the Go module does not gain a require. `api/openapi.yaml` is the checklist. A Go test fails if any `json` name on `ClaimJSON`, the cake object, or the error object is absent from that file. Playwright reads `cake_name` and `reason` from the live response, not from a second schema. The Vue client is hand-written against those names. The bytes on the wire come from the Go struct, so the server cannot drift from the tags.

POST is not idempotent. A timed-out client that retries can create two cakes. Local fsync is the success barrier; typical time is the fsync, well under 50 ms on a laptop SSD, and the HTTP write timeout is 10 s. There is no Idempotency-Key header in v1.

Static files: `GET /` and other non-`/v1` paths come from `--web` (default `web/dist`). If the directory is missing, `/v1` still works and `/` returns a short plain-text 200 that the UI has not been built. That message is explicit, not a fallback cake.

CORS is not enabled. Developers run the Vite dev server with a proxy of `/v1` to `127.0.0.1:8787`. Production and Docker are one origin because Go serves `web/dist`.

`GET /v1/health` does not touch the ledger.

## Data model changes

There is no database. The schema is the JSONL record and the two JSON files.

Claim record (v1), all required, no extra keys written:

| field | type | committed in the hash |
| --- | --- | --- |
| v | integer `1` | no |
| id | 64 lowercase hex | is the hash |
| install_id | 32 lowercase hex | yes, as 16 raw bytes |
| seq | integer ≥ 1 | yes |
| created_unix_ms | integer ≥ 0 | yes |
| feedback | normalized UTF-8 | yes |
| cake_id | id grammar | no, derived |
| cake_name | snapshot string | no |
| size | `sliver`, `slice`, `wedge`, `slab` | no, derived |
| catalog_sha256 | 64 lowercase hex | no |

`description` and `origin` are not columns. A local GET joins them from the embedded catalog by `cake_id` and leaves them empty when the id is gone. The local reader uses `DisallowUnknownFields`. A line with an extra key is counted in `rejected` and is not displayed, which matches the future conflict rule below. The ingest service is still not built.

Future ingest, not built now, for each line:

1. Parse. Unknown `v`: reject the line from this service version without deleting the author's file.
2. Recompute SHA-256 from the preimage fields. Mismatch: drop from the published set.
3. Key by `id`. First valid payload wins a slot. A later line with the same id and the same payload is a no-op. A later line with the same id and any different field is a conflict: neither payload is shown as canonical, both are kept in a quarantine log.
4. If the service has the catalog blob for `catalog_sha256`, recompute cake index and size and require a match. If it does not have the blob, still store the record. Cake name is a snapshot, not an authority, when the blob is missing.
5. Do not re-run the lexicon as a condition of set membership. A hand-written line can contain unkind text and a valid hash. A future site may hide lines that fail the current lexicon. Hiding is a display filter, not a deletion, and it is out of v1.

Local migration: there is no previous file. A v1 reader that later meets v2 must not rewrite v2 lines. Appending stays v1 until a deliberate version bump changes the magic string too. `LLMCAKE1` is permanent for this preimage. A new commitment layout gets a new magic and a new `v`.

## Alternatives considered

**Hash only the feedback text.** Rejected. Two machines, or two tries, collide. This was the motivating counterexample.

**Add a low-difficulty Hashcash nonce inside the hash.** Rejected for the reasons in Key Decisions. Uniqueness would still come from the namespace and the sequence. The nonce would add latency and a difficulty parameter.

**Put a 128-bit random nonce in each claim instead of a sequence.** Also unique, and it avoids a counter. Rejected because the sequence is already required as a readable order, it is determined by the file under a lock, and it needs no extra randomness in the preimage. A nonce would also make a replay of the same event look like a new id even when seq and time matched, which is a worse debugging story. Sequence reuse after a deleted ledger can repeat a preimage only when install id, seq, timestamp, and feedback all match, which set-union treats as the same claim. That is the right outcome. Deleting the ledger and keeping the install id does not collide with other people.

**One file per claim, named by id, created with `O_EXCL`.** Strong atomicity without `flock`. Rejected as the published form because a developer would upload thousands of files. A directory store can be an internal detail later. The contract is one JSONL stream. `flock` is enough at tens of claims a day.

**SQLite.** Rejected. It is a dependency, or it is cgo, and the merge story wants a file a person can concatenate. The standard library has no SQLite.

**Bot writes the ledger itself.** Rejected. More tokens, no shared matcher, easy corrupt lines.

**Sentiment model or a hosted LLM as the matcher.** Rejected. Offline is a goal. A second model call costs more tokens than the cake is worth, and the page, CLI, and API would drift or share a network hop. Lexicon false negatives are an acceptable, visible refusal.

**200 hand-drawn SVGs, or generated PNG photos.** Rejected. They will not stay consistent, and photos drag in copyright. One renderer driven by enums will look plain. Plain and complete beats a gallery that is half empty. Descriptions do not wait for the renderer.

**Embed a second copy of the lexicon in JavaScript for instant checks.** Rejected. It will disagree with Go on a punctuation case and award or refuse incorrectly. The round trip is local and short. The page disables the button only for an empty trimmed field or an in-flight POST. A length check in the page would refuse notes the server would award.

**Ed25519-signed claims.** Rejected for v1. It creates a private key, which must not be printed or casually stored, and it does not help the bot. Uniqueness does not require a signature. Attribution is a non-goal.

## Security and privacy

### Threat model

The operator, the bot, and later an anonymous uploader of a ledger are the principals. There is no account boundary. Localhost binding is the access control. The interesting abuses are: a bot winning cake for text that is not kind; a forged ledger line displayed as a real cake; a claim id collision that drops someone else's cake; user content leaking somewhere other than the ledger the operator controls; the process listening on a public interface by default; script injection through the SVG or cake fields.

### Decisions that follow

- Matcher refusal is visible and is not persisted. Insults used as probes are not written to disk.
- Awarded feedback is stored in the clear in `ledger.jsonl`. The README says so. The HTTP access log does not include the body or the feedback. CLI stderr on `no-cake` does not echo the text.
- No other personal data is stored. No MAC, username, hostname, or path inside the id or the record. The install id is random. Knowing it lets someone else append claims in that namespace if they publish them. The future UI must not label a namespace as a person. v1 does not show the install id.
- Default bind is loopback. Compose publishes loopback. `0.0.0.0` and `::` are allowed only as an exact host in `LLMCAKE_BIND`. An empty host is rejected. `llmcake health` dials `::1` only for a `::1` bind, and `127.0.0.1` otherwise. It never dials a wildcard. The container process is the host uid that owns `./docker-data`, not a fixed image uid.
- Cake ids are matched against the grammar before they are used as map keys or filenames. `../` cannot reach the SVG route.
- SVG contains no strings from the request and no strings from the cake name.
- `install_id` mode `0600`, directory `0700`, ledger `0600`.
- No cookies, no session, no CORS, no outbound calls, no telemetry, no `.env`, no embedded credentials.
- Dependency gate: `go list -m all` prints only `llmcake`. npm direct dependencies must match the allowlist in Key Decisions. Lockfile is committed. `npm audit` runs against it.
- A unit test refuses `math/rand` for the install id by construction review: the only random call is `crypto/rand.Read` of 16 bytes. `gosec` G404 enforces the same.
- Request bodies and header sizes are capped. Only `POST /v1/claims` is capped, at 32. Lock wait is capped at 500 ms plus at most 25 ms of jitter.
- Future set-union quarantines hash mismatches and payload conflicts instead of keeping the latest writer.

Residual risk, accepted: a person who can write the ledger file can insert a syntactically valid award for any text. The local page verifies the hash before display, which stops casual edits of `cake_name` without stopping a full recomputation. That is tamper-evidence against accidents, not against a local adversary. It matches "no accounts, low stakes."

## Observability

No metrics service and no remote logs. The operator's stderr is the observation.

Each HTTP request logs one stderr line and nothing else about that request. The shape is fixed so a test can match it without snapshotting a clock:

```
ts=<RFC3339Nano UTC> method=POST path=/v1/claims status=422 bytes=0 duration_ms=1 reason=negated\n
```

`path` is the route pattern (`/v1/claims`, `/v1/cakes/{id}`, `/v1/cakes/{id}/svg`), not the raw path and not the query. `bytes` is the response size. `reason=` is omitted when there is no reason token. Feedback text is never logged. A 429 and a ledger-busy 503 use the same shape, with status 429 or 503. CLI success produces no log line, only the stdout contract. CLI failures go to stderr with the operation named. `serve` startup is exactly `listening <host>:<port>\n` before any request line.

`/v1/health` is the Compose probe. There is no alert routing in v1. A process that cannot load the catalog exits at startup instead of serving a partial catalog.

A future ingest would count conflicts and skipped versions. Those counts already exist on the local GET response so the page can show them without a new channel.

## Rollout

v1 is a local binary and an optional container. There is no feature-flag service and no percentage rollout.

1. Land the PRs below in dependency order. `make verify-fast` is the gate on each of them. `make verify` is the gate once the page exists. `make verify-image` is the gate once the Dockerfile exists and on any PR that changes it.
2. The catalog hash changes when the catalog changes. Old claims keep their stored cake. New claims use the new file. No migration of old lines.
3. Rollback is "run the previous binary." The old binary skips unknown `v` and does not rewrite the file. It keeps appending v1. Do not ship a build that truncates `ledger.jsonl`.
4. The magic `LLMCAKE1` is not rolled back and not reused for a different layout.
5. Central publish, if it happens, is a new design. It consumes this file format. It is not a flag in this binary.

Config is environment and flags only, read at start. The page has nothing to persist. That satisfies "config in the UI persists, or the UI says it does not" by having no editable config.

## Risks

| Risk | Severity | Mitigation |
| --- | --- | --- |
| Same praise collides across machines or retries | High if the id were only the text | install id and seq inside the preimage; test vector committed in this doc |
| Catalog growth changes an old claim's cake | Medium | store `cake_id` and name; recompute only as a check against `catalog_sha256` |
| CLI, API, and page disagree on kindness | High | one Go matcher; page has no lexicon; Playwright covers both a CLI claim and a refused form post |
| Bot instructed to dodge a refusal by rephrasing | Medium | the bot block forbids it; product-wise a second kind sentence is still a real claim, not a bug |
| Feedback holds a secret the user pasted | Medium | README warning; logs omit the body; refusals are not stored; awards are stored because they are the commitment |
| Install id mistaken for authentication | Medium | documented as a namespace; omitted from HTTP and the page; no signature theater |
| Listen on a public address by default | High | default `127.0.0.1`; Compose port mapping is loopback; `0.0.0.0` is opt-in |
| SVG or cake id injection | Medium | grammar check; SVG has no user strings; CSP and nosniff |
| Torn JSONL line after a crash | Low | lock, truncate torn tail, print `ok` only after fsync |
| Vue supply chain | Medium | exact pins, lockfile, direct-dep allowlist, `npm audit`, no UI kit |
| Decorative PoW later "just turned up" | Low | explicitly out; anti-spam belongs at a future ingest display cap |
| `encoding/json` HTML escaping changes canonical bytes | Low | one `jsonx.Encode` helper, `SetEscapeHTML(false)`; `json.Marshal` is banned in non-test Go |
| Empty catalog divides by zero | Low | loader rejects length 0; process exits |

## Quality gates

`make verify-fast` is the definition of done for a change that does not touch the browser or the image. It runs, and it fails closed if a tool is missing:

- `gofmt -l` on all Go files, empty diff required.
- `go test -count=1 -timeout 60s ./...`
- `go vet ./...`
- `gosec ./...` (pinned version, installed with `GOBIN` outside the module so `go.mod` gains no require).
- `govulncheck ./...` the same way. A standard-library-only module still checks the standard library of Go 1.27.5.
- `npm ci --ignore-scripts` is not part of the fast target. The target fails if `web/node_modules` is absent. CI runs `npm ci` before it.
- `npm run lint` (ESLint flat config, `eslint-plugin-vue` recommended).
- `npm audit --audit-level=moderate`.
- A dependency allowlist check: no `require` in `go.mod`; npm `dependencies` and `devDependencies` key sets equal the lists in Key Decisions. No OpenAPI generator is added to either list.
- `grep` for `json.Marshal` in non-test `.go` files returns empty.

`make verify-fast` does **not** start a browser, install Playwright browsers, build `web/dist`, build a container, or run `trivy`.

`make verify` runs `verify-fast`, then builds the Vue app, then Playwright (Chromium only) against `llmcake serve` with a temporary `--home`. It also runs `trivy fs` with vuln, secret, and misconfig scanners.

`make verify-image` builds the image and runs `trivy image`. CI runs it on PRs that change `Dockerfile` or `compose.yaml`, and on pushes to `main`.

Playwright, two cases at minimum:

1. Start the server on a temp home. Run `llmcake claim "thank you" --home <dir>` (the flag may sit before or after `claim`; both are specified). Open `/?cake=<cake_id>`. Assert `data-testid=cake-card` for that id is visible and the claim log shows the cake name.
2. Type a non-positive sentence into `claim-input`, submit, and assert `claim-result` contains the exact sentence "That does not read as thanks, celebration, or congratulations." Assert the log did not gain a row. Do not accept a looser "No cake" string in place of that sentence.

CI is `.github/workflows/ci.yml`, `contents: read`, on pull requests and on `main`. Tool versions and action SHAs are pinned in that PR. The Makefile remains the source of truth so a non-GitHub checkout can run the same gates.

## Current Implementation Updates (2026-12-25)

The implemented system extends the original v1 design while keeping the Go stdlib-only core, append-only SHA-256 ledger, and ADR-0001/0002/0003 invariants intact:

- **Deterministic SVG cake rendering & custom cakes:** Shipped cakes (256 entries in `data/cakes.json`, with `tiramisu` and `key-lime-cake` replacing legacy novelty entries) and user-published custom cakes are rendered server-side to SVG at `GET /v1/cakes/{id}/svg` with `Content-Security-Policy: default-src 'none'` and strict enum/hex-color validation (no user text embedded in SVG). Custom cakes saved under `$LLMCAKE_HOME/custom-cakes/` are capped at `MaxCustomCakes = 128` (`409 Conflict` with `limit-reached` when full).
- **Tightened slice-based cosmetic economy (`internal/gear/`):** Each awarded ledger row equals 1 slice (ADR-0001). The eight cosmetic wardrobe items are priced from **1 to 20 slices** (`rainbow-glaze: 1`, `apron: 2`, `whisk: 3`, `headset: 5`, `skate: 8`, `jacket: 10`, `cocoa-drip: 15`, `guitar: 20`) so the first thank-you unlocks gear immediately. Purchases and equip toggles persist locally in `$LLMCAKE_HOME/gear.json`. `gear.ApplyWithCounter` serializes concurrent requests via an in-process mutex plus exclusive `flock` on `gear.lock` and computes the awarded slice count inside the lock to prevent TOCTOU double-spend.
- **Tuned deterministic phrase matcher (`internal/positive/`):** Remains 100% offline, deterministic, and zero-LLM. Expanded everyday praise and shorthand (e.g. `appreciate it`, `ty`, `thx`, `awesome`, `perfect`, `you're the best`, `lifesaver`, `nailed it`, `chef's kiss`). Negation look-back is clause-aware (punctuation breaks negation scope) and exempts benign litotes (`not bad`, `not wrong`, `no worries`). Deterministic guards nullify rhetorical gratitude (`why would I thank you`), sarcastic blame without an intervening rescue verb (`thanks for breaking the build`), and contrastive complaints (`thanks but this is broken`).
- **HTTP write CSRF & container hardening:** All state-changing POST routes (`POST /v1/claims`, `POST /v1/gear/{id}`, `POST /v1/cakes`) enforce `Content-Type: application/json` (415 otherwise), reject `Sec-Fetch-Site: cross-site` (403), and validate any present `Origin` header against exact loopback hosts (`localhost`, `127.0.0.1`, `[::1]`). Access logging is synchronized with a mutex. `compose.yaml` runs the `from scratch` container non-root with `cap_drop: [ALL]`, `no-new-privileges:true`, `read_only: true`, and a `/tmp` tmpfs alongside the `/data` volume.
- **Cohesive offline-first UI (`/` & `/app/`):** Both the React front page (`/`) and the Vue claim bench (`/app/`) use local system font stacks with zero external font CDNs, share the warm bakery palette, and align all hero/docs/API copy with ADR-0003. `/app/` renders inline cake SVGs, relative timestamps with local hover tooltips (no raw epoch milliseconds), and 12-char short claim IDs with full-ID copy/tooltip.

## Open questions

None. The proof-of-work choice, the interface choice, and the id layout are decided above. If a public ingest is funded later, it needs its own design; it does not need an answer before the local program can be built.

## References

- Wikipedia, [List of cakes](https://en.wikipedia.org/wiki/List_of_cakes), retrieved 2026-12-23.
- Wikipedia, [Sachertorte](https://en.wikipedia.org/wiki/Sachertorte) and [Black Forest gateau](https://en.wikipedia.org/wiki/Black_Forest_gateau).
- TasteAtlas, [100 most popular cakes](https://www.tasteatlas.com/100-most-popular-cakes-in-the-world).
- Mathrubhumi, "TasteAtlas ranked the world’s 100 best cakes…", 2026-12-23, citing a 416-cake TasteAtlas pool.
- Tasting Table, [34 types of cake](https://www.tastingtable.com/944685/types-of-cake-explained/), 2022-07-28.
- CNN Travel, [national cakes](https://web.archive.org/web/20221027123342/https://www.cnn.com/travel/article/world-national-cakes/index.html), archived 2022-10-27.
- Go 1.27.5, released 2026-12-08; supported lines 1.27 and 1.26 ([endoflife.date/go](https://endoflife.date/go), checked 2026-12-23).
- Vue 3.5.48, released 2026-12-18. Vite 8.4.5, released 2026-12-21.
- Go `embed`, `crypto/sha256`, `crypto/rand`, `encoding/json`, `net/http`, `syscall.Flock`.

## PR plan

Seven PRs, one merge order: 1, then 2, then 3, then 4, then 5, then 6, then 7. There is no parallel merge. Adjacent authors may draft ahead, but a PR does not merge until its predecessor has. One cake struct, owned by PR 2. No central service.

### PR 1 — Skeleton, intent README, verify-fast, empty Vue shell, image build

- Files: `README.md` (intent sentences only, no bot block, no `llmcake claim` example), `Makefile`, `go.mod` (`module llmcake`, `go 1.27`, no requires), `.gitignore`, `.github/workflows/ci.yml`, `cmd/llmcake/main.go` (`version` and usage only), `web/` Vite + Vue shell with the heading and the success sentence, `package.json` with exact pins including the exact `@vitejs/plugin-vue` version, `Dockerfile` that copies the binary to `/llmcake`, `scripts/check-deps.sh`, ESLint config.
- Dependencies: none.
- Description: The repo builds a static binary and a static page. CI pins Go 1.27.5 and runs `make verify-fast`. `make verify-image` builds and scans that image. The image has no `HEALTHCHECK` and Compose is not started against a stub. The README does not claim the bot contract works.

### PR 2 — Catalog, phrase lexicons, and the only cake struct

- Files: `data/cakes.json` (200 or more rows), `data/phrases.json`, `data/embed.go`, `internal/catalog/cake.go` (the struct), `internal/catalog/load.go` and tests, phrase-file tests.
- Dependencies: PR 1.
- Description: Parse and validate both files, embed them, fail tests under the minimum counts and on schema violations (duplicate ids, bad enums, description length, https sources, `name` with a control character, `version` other than 1, nullify prefix pairs, a phrase in both accept and nullify). This PR defines the cake struct. Later PRs import `internal/catalog`. They do not declare another one. No claim decisions yet. Does not render SVG.

### PR 3 — Claim engine

- Files: `internal/jsonx/jsonx.go`, `internal/positive/norm.go`, `internal/positive/match.go`, `internal/id/id.go`, `internal/pick/pick.go`, `internal/ledger/ledger.go`, `internal/engine/engine.go`, tests for each. The engine imports the PR 2 cake struct.
- Dependencies: PR 2.
- Description: `feedback_norm` and the four vectors, the any-unnegated-span rule, pick, locked JSONL append, install id under that lock with `O_EXCL` and read-back, torn-tail repair including a file of `{"v":1` with no newline, two processes racing the first award, unknown `v` skipped, extra keys and a bad id rejected, refusals do not create `install_id`. Standard library only. No `json.Marshal`.

### PR 4 — CLI contract and the bot block

- Files: `internal/cli/cli.go`, `cmd/llmcake/main.go` (the argv scan and the subcommand switch), `internal/cli/cli_test.go`, the bot block added to `README.md`.
- Dependencies: PR 3.
- Description: Implements the argv grammar (`--home` before or after the subcommand), the exact stdout line including its newline, stderr `no-cake:` , stdin over 4096 bytes as exit 3, and exit codes 0 through 4. No extra logging on stdout. This is the first PR that tells a bot to run `llmcake claim`.

### PR 5 — Localhost HTTP, OpenAPI, and Compose health

- Files: `internal/httpapi/server.go`, server tests via `httptest`, `api/openapi.yaml`, a `serve` case added in `main.go` on top of PR 4's switch (PR 5 does not rewrite the claim path), `compose.yaml` with `user: "${UID:?set UID}:${GID:?set GID}"`, the bind mount, `LLMCAKE_BIND`, and `healthcheck: ["/llmcake", "health"]`, `make docker-data` (mode `0700`, no chown), `make compose-up`, the Docker paragraphs of the README. No `USER` in the Dockerfile.
- Dependencies: PR 4.
- Description: Routes including the POST status table, body cap, timeouts, the POST-only semaphore, loopback default, empty-host rejection, request log line, and `health` dial plus JSON `ok` check. OpenAPI lists every JSON name the Go test checks. POST and the CLI share `Engine.Claim`.

### PR 6 — Gallery, claim log, Playwright

- Files: `web/src/**`, stylesheet, `web/playwright.config.js`, `web/e2e/claim.spec.js`, `make verify` target.
- Dependencies: PR 5.
- Description: Give-cake form, result, log refreshed from `GET /v1/claims` after a 201, searchable gallery with base and region chips and `?cake=` / `?q=` / `?base=` / `?region=`. The button disables only for an empty trimmed field or an in-flight POST. Color swatches, not SVG. Cards do not stretch. Playwright drives the CLI as setup, then asserts the page, and asserts the exact `no-positive-phrase` sentence. No second matcher. No OpenAPI generator.

### PR 7 — Parametric SVG

- Files: `internal/svg/render.go`, tests that every enum value draws and that unknown enums error, `GET /v1/cakes/{id}/svg` registered as its own pattern, one Vue change on the card from PR 6 to add the image with the cake name as `alt`, OpenAPI update for the new route.
- Dependencies: PR 6.
- Description: One renderer from catalog fields. No per-cake files. Security headers as specified. The card is edited here, after PR 6, not in parallel with it. Descriptions remain the ones from PR 2.
