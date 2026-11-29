/** Stateless ICAO TD3 passport MRZ parser. Caller must discard parsed fields immediately after use. */
export interface Td3PassportMrz {
  documentCode: string;
  issuingState: string;
  surname: string;
  givenNames: string;
  documentNumber: string;
  nationality: string;
  birthDateYYMMDD: string;
  sex: 'M' | 'F' | 'X' | '<';
  expiryDateYYMMDD: string;
  checks: { documentNumber: boolean; birthDate: boolean; expiryDate: boolean; composite: boolean };
  valid: boolean;
}

const MRZ_WEIGHTS = [7, 3, 1] as const;
const CHAR_VALUES: Readonly<Record<string, number>> = Object.freeze({
  '<': 0, ...Object.fromEntries('0123456789'.split('').map((c, i) => [c, i])),
  ...Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c, i) => [c, i + 10])),
});

function checksum(value: string): string | null {
  let sum = 0;
  for (let i = 0; i < value.length; i += 1) {
    const n = CHAR_VALUES[value[i]!];
    if (n === undefined) return null;
    sum += n * MRZ_WEIGHTS[i % MRZ_WEIGHTS.length]!;
  }
  return String(sum % 10);
}

function check(field: string, digit: string): boolean {
  return digit.length === 1 && checksum(field) === digit;
}

function parseNames(raw: string): { surname: string; givenNames: string } {
  const normalized = raw.replace(/<+$/, '');
  const [surname = '', givenNames = ''] = normalized.split('<<', 2);
  return { surname: surname.replace(/</g, ' ').trim(), givenNames: givenNames.replace(/</g, ' ').trim() };
}

export function parseTd3PassportMrz(input: string): Td3PassportMrz | null {
  if (typeof input !== 'string') return null;
  const lines = input.replace(/\r/g, '').split('\n').map(line => line.trim()).filter(Boolean);
  if (lines.length !== 2 || lines.some(line => line.length !== 44 || !/^[A-Z0-9<]+$/.test(line))) return null;
  const [line1, line2] = lines as [string, string];
  if (!line1.startsWith('P<') || !/^[A-Z]{3}$/.test(line1.slice(2, 5))) return null;

  const docNumber = line2.slice(0, 9);
  const docNumberCheck = line2.charAt(9);
  const nationality = line2.slice(10, 13);
  const birth = line2.slice(13, 19);
  const birthCheck = line2.charAt(19);
  const sexRaw = line2[20];
  const expiry = line2.slice(21, 27);
  const expiryCheck = line2.charAt(27);
  const compositeCheck = line2.charAt(43);

  const checks = {
    documentNumber: check(docNumber, docNumberCheck),
    birthDate: check(birth, birthCheck),
    expiryDate: check(expiry, expiryCheck),
    composite: check(line2.slice(0, 10) + line2.slice(13, 20) + line2.slice(21, 43), compositeCheck),
  };
  const { surname, givenNames } = parseNames(line1.slice(5, 44));
  const sex = sexRaw === 'M' || sexRaw === 'F' || sexRaw === 'X' || sexRaw === '<' ? sexRaw : null;
  if (!sex || !/^[A-Z]{3}$/.test(nationality) || !surname || !birth || !expiry) return null;
  return {
    documentCode: line1.slice(0, 2),
    issuingState: line1.slice(2, 5),
    surname,
    givenNames,
    documentNumber: docNumber.replace(/<+$/, ''),
    nationality,
    birthDateYYMMDD: birth,
    sex,
    expiryDateYYMMDD: expiry,
    checks,
    valid: Object.values(checks).every(Boolean),
  };
}
