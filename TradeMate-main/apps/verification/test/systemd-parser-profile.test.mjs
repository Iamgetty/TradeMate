import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const socketUnit = readFileSync(new URL('../deploy/systemd/metadusk-evidence-parser.socket', import.meta.url), 'utf8');
const serviceUnit = readFileSync(new URL('../deploy/systemd/metadusk-evidence-parser@.service', import.meta.url), 'utf8');

function section(source, name) {
  const match = source.match(new RegExp('\\\\[' + name + '\\\\]([\\\\s\\\\S]*?)(?=\\\\n\\\\[|$)'));
  assert.ok(match, 'missing [' + name + '] section');
  return match[1];
}

test('systemd parser socket accepts only bounded per-request AF_UNIX service instances', () => {
  const socket = section(socketUnit, 'Socket');
  assert.match(socket, /^ListenStream=\\/run\\/metadusk-evidence-parser\\/parser\\.sock$/m);
  assert.match(socket, /^Accept=yes$/m);
  assert.match(socket, /^MaxConnections=2$/m);
  assert.match(socket, /^SocketMode=0660$/m);
  assert.match(socket, /^RemoveOnStop=yes$/m);
  assert.doesNotMatch(socket, /^ListenStream=\\d+\\.\\d+\\.\\d+\\.\\d+:/m);
});

test('each parser service instance is isolated, resource-bounded and does not journal parser output', () => {
  const service = section(serviceUnit, 'Service');
  for (const directive of [
    /^StandardInput=socket$/m,
    /^StandardOutput=socket$/m,
    /^StandardError=null$/m,
    /^PrivateNetwork=yes$/m,
    /^RestrictAddressFamilies=AF_UNIX$/m,
    /^IPAddressDeny=any$/m,
    /^NoNewPrivileges=yes$/m,
    /^CapabilityBoundingSet=$/m,
    /^AmbientCapabilities=$/m,
    /^ProtectSystem=strict$/m,
    /^ProtectHome=yes$/m,
    /^PrivateTmp=yes$/m,
    /^MemoryMax=512M$/m,
    /^MemorySwapMax=0$/m,
    /^CPUQuota=100%$/m,
    /^TasksMax=16$/m,
    /^RuntimeMaxSec=4s$/m,
    /^LimitCORE=0$/m,
    /^LimitNOFILE=64$/m,
    /^LogLevelMax=emerg$/m,
  ]) assert.match(service, directive);
  assert.match(service, /^ExecStart=.*evidence-parser-launcher .*evidence-validation-child\\.js$/m);
  assert.doesNotMatch(service, /^StandardOutput=journal$/m);
  assert.doesNotMatch(service, /^StandardError=journal$/m);
});

test('production parser API requires the isolated socket and only permits inline mode by explicit override', () => {
  const source = readFileSync(new URL('../src/evidence-validation-process.ts', import.meta.url), 'utf8');
  assert.match(source, /METADUSK_PARSER_SOCKET/);
  assert.match(source, /process\\.env\\.NODE_ENV === 'production'/);
  assert.match(source, /METADUSK_PARSER_ALLOW_INLINE_CHILD !== 'true'/);
  assert.match(source, /validateEvidenceViaSocket/);
});
