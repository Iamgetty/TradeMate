# Metadusk Identity production runtime isolation design

**Status:** engineering design and release gate only. Not an approved AWS change, deployed configuration, or proof of isolation.

## Non-negotiable product constraints

- No persistence: no database, object store, evidence volume, cache, durable queue, audit/history store, request-body capture, retained counters, telemetry or backups containing identity data.
- Verification remains disabled in production until product owner, security and legal/privacy approvals are recorded and the selected runtime is qualified.
- No Render. No changes to the existing TradeMate host, Cloudflare routing, AWS resources, IAM, DNS or secrets are authorized by this document.
- Never place identity evidence, provider payloads, bearer tokens or biometric templates in environment variables, command-line arguments, files, container labels, logs or crash dumps.

## Required process topology

The API and evidence parser must not share a network namespace.

1. **API service:** network-enabled only for explicitly approved issuer/JWKS and provider destinations; non-root; read-only root; no host mounts; no Docker socket; no Linux capabilities; no-new-privileges; bounded memory, CPU, PIDs, file descriptors and request concurrency.
2. **Parser service/process:** no network namespace connectivity; no DNS; no outbound or inbound TCP/UDP; non-root; read-only root; tiny bounded tmpfs only if required; no host mounts; no capabilities; no-new-privileges; seccomp; bounded memory, CPU, PIDs, file descriptors and wall-clock deadline.
3. **IPC:** transient pipe or Unix-domain socket on volatile runtime memory only. Strict length-prefixed protocol, bounded request and response bytes, one request per child, no tenant/token/subject/consent fields, no filesystem path, no provider credential. Parent kills parser on timeout, disconnect or malformed response and does not release concurrency capacity until process exit is confirmed.
4. **Lifecycle:** parser process is disposable. No queue, spool directory, restart journal, crash dump, core file, request capture or persistent IPC buffer. On shutdown, reject new work, abort in-flight work, kill parser children and wait for exit.
5. **Failure:** if isolation primitive, cgroup, seccomp, read-only filesystem, process ceiling or memory ceiling is unavailable, parser startup fails closed and verification stays disabled.

The inline CI/development child path uses a small statically linked launcher in the distroless runtime. It applies RLIMIT_CPU=2s, RLIMIT_NOFILE=64, RLIMIT_FSIZE=0, RLIMIT_CORE=0, PR_SET_NO_NEW_PRIVS and PR_SET_DUMPABLE=0 before execing the parser Node process. It closes inherited descriptors above stdin/stdout/stderr with `close_range`, installs an architecture-checked seccomp BPF filter that returns `EPERM` for network socket creation, connect/bind/listen/accept and `io_uring` entry points where available, and execs Node with only `LANG=C` and `TZ=UTC`. Local `socketpair` and socket data-path operations remain available for runtime IPC. The CI smoke test explicitly attempts TCP connections from the parser to both IPv4 loopback (`127.0.0.1`) and IPv6 loopback (`::1`) and requires `EPERM`; it also verifies seccomp is active, inherited descriptors above stdio are closed, the environment is sanitized and a synthetic PNG parse succeeds. This inline child path is defense-in-depth only: it shares the API network namespace and cgroup, has no independent RSS/PID cgroup, and is not an acceptable production boundary. Production now fails closed unless the separate socket-activated parser service described below is configured. A service container's network-none setting is not a production topology because the API itself needs approved issuer/provider connectivity.

## Implemented systemd socket-activated parser profile

The repository now includes reference units at: The units pass `systemd-analyze verify` locally on systemd 257, and the verification-platform CI job now runs the same syntax check on its Ubuntu runner; this is syntax validation, not runtime isolation evidence.

- `apps/verification/deploy/systemd/metadusk-evidence-parser.socket`
- `apps/verification/deploy/systemd/metadusk-evidence-parser@.service`

The API connects to the filesystem AF_UNIX socket configured by `METADUSK_PARSER_SOCKET=/run/metadusk-evidence-parser/parser.sock`. The API sends only the bounded JSON envelope containing media type and base64 evidence bytes, then half-closes its write side. The accepted socket is passed as stdin/stdout to a one-shot service instance; the existing parser child reads stdin to EOF and returns exactly one byte (`1` or `0`) on stdout. No tenant, subject, consent, bearer token, provider data or filesystem path crosses this IPC boundary.

The socket unit uses `Accept=yes` and `MaxConnections=2`, so systemd creates a distinct service process for each connection. The template applies `PrivateNetwork=yes`, `RestrictAddressFamilies=AF_UNIX`, `IPAddressDeny=any`, and masks the host `/run` tree with `TemporaryFileSystem=/run:ro` so the parser cannot connect to unrelated host Unix sockets; the systemd-preopened accepted socket remains available through stdin/stdout. It also applies a dedicated cgroup with CPU/memory/PID ceilings, read-only filesystem protections and a four-second hard service lifetime. The native launcher then applies the existing per-process rlimits, closes inherited descriptors above stdio, installs the architecture-checked seccomp filter and execs Node with a sanitized environment containing only `LANG=C` and `TZ=UTC`. The API client keeps its three-second deadline and two-request local concurrency cap. Production now fails closed if `METADUSK_PARSER_SOCKET` is absent; inline child mode requires the explicit `METADUSK_PARSER_ALLOW_INLINE_CHILD=true` test/development override.

The API's own systemd unit must include the following dependency and environment wiring (merge these directives into the approved API unit rather than copying a second service definition):

```ini
[Unit]
Requires=metadusk-evidence-parser.socket
After=metadusk-evidence-parser.socket

[Service]
Environment=METADUSK_PARSER_SOCKET=/run/metadusk-evidence-parser/parser.sock
UnsetEnvironment=METADUSK_PARSER_ALLOW_INLINE_CHILD
User=metadusk-api
Group=metadusk-api
```

This is an implementation and deployment profile, **not a qualified production boundary yet**. It must be installed only on a separately approved host, with matching `metadusk-api` and `metadusk-parser` users/groups and the exact Node/launcher paths adapted to the approved artifact. The socket path permissions, systemd version and unit syntax, PrivateNetwork/AF_UNIX behavior, cgroup v2 limits, child kill/timeout behavior, memory headroom and two-instance load must be tested on the selected runtime. The host must also enforce the no-persistence policy for systemd/journald. A reference host-wide drop-in is provided at `apps/verification/deploy/systemd/60-metadusk-no-persistence-journald.conf.example`; it sets `Storage=none` and disables syslog, kmsg, console and wall forwarding. Parser stdout is the IPC response, stderr is discarded, and unit logging is capped. This host-wide setting must only be used on a dedicated approved Metadusk host, never on the shared TradeMate host. Verify no independent syslog, CloudWatch agent, remote journal, APM or support collector receives service or request data. Do not install these units on the shared TradeMate staging host; it remains unsuitable.

## Linux/systemd qualification target

The following are target controls to translate into the approved AWS runtime profile, not a drop-in unit file. IPAddressDeny=any is suitable for a dedicated parser unit only; applying it to the API would break approved issuer/provider access.

- Dedicated unprivileged User and Group identities.
- NoNewPrivileges=yes, empty CapabilityBoundingSet and AmbientCapabilities.
- ProtectSystem=strict, ProtectHome=yes, PrivateTmp=yes, PrivateDevices=yes.
- ProtectKernelTunables=yes, ProtectKernelModules=yes, ProtectControlGroups=yes.
- RestrictSUIDSGID=yes, LockPersonality=yes, MemoryDenyWriteExecute=yes where compatible with the approved OCR/WASM engine.
- LimitCORE=0, LimitNOFILE=64 for parser, explicit TasksMax, MemoryMax, MemorySwapMax=0, CPUQuota and watchdog/runtime deadline.
- Parser-only IPAddressDeny=any and RestrictAddressFamilies=AF_UNIX (or no address families if IPC uses inherited pipes).
- SystemCallFilter/seccomp allowlist validated against Node, PDF.js and OCR runtime; do not deploy an untested syscall filter.
- cgroup v2 memory/CPU/PID controls measured under real native/WASM workloads; Node heap ceilings are not total RSS ceilings.

## Qualification evidence required

- Prove parser PID/cgroup differs from API PID/cgroup and has a separate no-network namespace.
- From parser process, prove IPv4, IPv6, loopback, DNS and Unix-network access policy exactly matches design; no fallback route or inherited socket is available.
- Prove API can reach only approved egress destinations; test DNS rebinding, redirects, proxy variables, IPv4/IPv6 and metadata-service access.
- Verify memory.current, memory.peak, memory.events, cpu.stat and pids.current/pids.events under benign and adversarial workloads.
- Kill parser at each IPC phase; test parent timeout, child crash, malformed/oversized output, OOM kill, SIGTERM/SIGKILL and service restart.
- Run representative JPEG/PNG/PDF corpus, malformed/polyglot files and decompression bombs. Confirm no evidence bytes in logs, dumps, tmpfs after teardown, telemetry or artifacts.
- Run load profile including simultaneous OCR, PDF parsing, issuer key refresh and provider latency. Demonstrate API headroom without affecting existing TradeMate workloads.
- Record exact AMI/kernel, runtime, image digest, cgroup version, seccomp profile, systemd version, limits and test artifacts. No personal identity data in qualification artifacts.

## Existing host constraint

The previously inspected TradeMate staging EC2 host is a shared 2-vCPU/2-GiB t3.small, has active TradeMate services and a self-hosted runner, and did not have Docker installed during preflight. It is not an approved Metadusk host. Do not install Docker, change systemd, alter Node alternatives, reserve memory, or start a parser there without separate explicit change authorization and capacity review.

## Release gate

Production runtime isolation is **not qualified** until the parser has an independently enforced network and resource boundary, all tests above pass on the selected AWS runtime, the exact deployment profile is reviewed, and the owner explicitly authorizes the change.
