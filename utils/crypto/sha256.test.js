// Published vectors: FIPS 180-4 examples and RFC 4231 HMAC cases. A wrong
// bit here means the gate refuses every honest ticket.
import { describe, it, expect } from 'vitest';
import { createHash, createHmac } from 'node:crypto';
import { sha256Hex, hmacSha256Hex, utf8Bytes } from './sha256.js';

describe('sha256Hex', () => {
  it('matches the FIPS vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'
    );
  });

  it('hashes multi-block input', () => {
    expect(sha256Hex('a'.repeat(1000))).toBe(
      '41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3'
    );
  });

  it('encodes accents as UTF-8', () => {
    expect(utf8Bytes('é')).toEqual([0xc3, 0xa9]);
    expect(utf8Bytes('€')).toEqual([0xe2, 0x82, 0xac]);
  });
});

describe('hmacSha256Hex', () => {
  it('matches RFC 4231 case 2', () => {
    expect(hmacSha256Hex('Jefe', 'what do ya want for nothing?')).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843'
    );
  });

  it('matches RFC 4231 case 1 (0x0b × 20 key)', () => {
    const key = String.fromCharCode(...new Array(20).fill(0x0b));
    expect(hmacSha256Hex(key, 'Hi There')).toBe(
      'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7'
    );
  });

  it('hashes a key longer than one block first, like node does', () => {
    // Keys are JS strings, UTF-8 encoded (so 0xaa is two bytes here): the
    // reference is node's own HMAC over the same encoding, not RFC 4231's
    // raw-byte case 6.
    const key = String.fromCharCode(...new Array(131).fill(0xaa));
    const msg = 'Test Using Larger Than Block-Size Key - Hash Key First';
    const expected = createHmac('sha256', Buffer.from(key, 'utf8')).update(msg).digest('hex');
    expect(hmacSha256Hex(key, msg)).toBe(expected);
    expect(sha256Hex('a'.repeat(200))).toBe(
      createHash('sha256').update('a'.repeat(200)).digest('hex')
    );
  });
});
