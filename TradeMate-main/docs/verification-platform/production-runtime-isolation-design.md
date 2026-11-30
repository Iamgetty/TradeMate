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

The current implementation uses a small statically linked launcher in the distroless runtime. It applies RLIMIT_CPU=2s, RLIMIT_NOFILE=64, RLIMIT_FSIZE=0, RLIMIT_CORE=0, PR_SET_NO_NEW_PRIVS and PR_SET_DUMPABLE=0 before execing the parser Node process. It closes inherited descriptors above stdin/stdout/stderr with `close_range`, then installs an architecture-checked seccomp BPF filter that returns `EPERM` for network socket creation, connect/bind/listen/accept and `io_uring` entry points where available. Local `socketpair` and socket data-path operations remain available for runtime IPC; no network socket can be created or connected, and inherited descriptors above stdio are closed. The CI smoke test explicitly attempts TCP connections from the parser to both IPv4 loopback (`127.0.0.1`) and IPv6 loopback (`::1`) and requires `EPERM`; a synthetic PNG parse must still pass. The parent retains a 3-second wall-clock kill deadline and the parser's 128 MiB V8 heap ceiling. This is syscall-level network defense-in-depth, not a separate network namespace: the child still shares the API network namespace and cgroup, has no independent RSS/PID cgroup, and has no production-qualified namespace boundary. A service container's network-none setting is not a production topology because the API itself needs approved issuer/provider connectivity. Do not mark the independent parser boundary complete until separate network and resource boundaries exist and are tested.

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
