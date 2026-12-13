import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  scanTicket,
  scanLifecycle,
  resetScanState,
  outcomeOf,
  SCAN_OUTCOME,
  RELEASE_GAP_MS,
  RETRY_AFTER_MS,
  LOST_ANSWER_MS,
  SCANNER_SETTLE_MS,
} from './scan.js';

vi.mock('../config.js', () => ({ config: { APP_ID: 'mptest' } }));

/** Drive the runtime's camera the way the SDK calls it. */
const camera = (behaviour) => {
  const calls = [];
  globalThis.wx.scanCode = vi.fn((opts) => {
    calls.push(opts);
    behaviour(opts);
  });
  return calls;
};

beforeEach(() => {
  delete globalThis.wx.scanCode;
  resetScanState();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('outcomeOf', () => {
  it('reads a closed camera as cancelled, a refused permission as denied, the rest as failed', () => {
    expect(outcomeOf({ code: 'CANCELLED' })).toBe(SCAN_OUTCOME.CANCELLED);
    expect(outcomeOf({ code: 'DENIED' })).toBe(SCAN_OUTCOME.DENIED);
    expect(outcomeOf({ code: 'HOST_ERROR' })).toBe(SCAN_OUTCOME.FAILED);
    expect(outcomeOf({ code: 'UNAVAILABLE' })).toBe(SCAN_OUTCOME.FAILED);
    expect(outcomeOf(undefined)).toBe(SCAN_OUTCOME.FAILED);
  });
});

describe('scanTicket', () => {
  it('is camera-only by default (rolling codes) and asks for QR and barcodes', async () => {
    const calls = camera((o) => o.success({ result: 'EV-ABC' }));
    const res = await scanTicket();
    expect(calls[0].onlyFromCamera).toBe(true);
    expect(calls[0].scanType).toEqual(['qrCode', 'barCode']);
    expect(res).toEqual({
      outcome: SCAN_OUTCOME.READ,
      code: 'EV-ABC',
      errMsg: '',
      albumAllowed: false,
    });
  });

  it('opens the album only when asked (static codes) and says so', async () => {
    const calls = camera((o) => o.success({ result: 'EV-ABC' }));
    const res = await scanTicket({ cameraOnly: false });
    expect(calls[0].onlyFromCamera).toBe(false);
    expect(res.albumAllowed).toBe(true);
  });

  it('retries with the album when the host refuses the camera-only scanner, flagged', async () => {
    const calls = camera((o) =>
      o.onlyFromCamera
        ? o.fail({ errMsg: 'scanCode:fail invalid parameter' })
        : o.success({ result: 'EV-X' })
    );
    const res = await scanTicket();
    expect(calls.map((c) => c.onlyFromCamera)).toEqual([true, false]);
    expect(res).toMatchObject({ outcome: SCAN_OUTCOME.READ, code: 'EV-X', albumAllowed: true });
  });

  it('does not retry on a cancel or a refused permission', async () => {
    const calls = camera((o) => o.fail({ errMsg: 'scanCode:fail cancel' }));
    const res = await scanTicket();
    expect(calls).toHaveLength(1);
    expect(res.outcome).toBe(SCAN_OUTCOME.CANCELLED);
    expect(res.code).toBe('');
  });

  it('reads a refused permission as denied, as an outcome, never a rejection', async () => {
    camera((o) => o.fail({ errMsg: 'scanCode:fail auth deny' }));
    const res = await scanTicket();
    expect(res.outcome).toBe(SCAN_OUTCOME.DENIED);
  });

  it('trims the code on a read', async () => {
    camera((o) => o.success({ result: '  EV-ABC \n' }));
    expect((await scanTicket()).code).toBe('EV-ABC');
  });

  it('fails cleanly when the runtime has no scanner', async () => {
    const res = await scanTicket();
    expect(res.outcome).toBe(SCAN_OUTCOME.FAILED);
  });
});

describe('chained scans — one camera, hundreds of openings', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 21, 20, 0, 0));
  });

  it('opens ONE scanner at a time: a second call answers busy and opens nothing', async () => {
    let answer;
    const calls = camera((o) => {
      answer = o.success;
    });
    const first = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    expect((await scanTicket()).outcome).toBe(SCAN_OUTCOME.BUSY);
    expect(calls).toHaveLength(1);
    answer({ result: 'EV-1' });
    expect((await first).code).toBe('EV-1');
  });

  it('waits for the camera’s breath before the next opening, never fails for it', async () => {
    const calls = camera((o) => o.success({ result: 'EV-1' }));
    await scanTicket();
    const next = scanTicket();
    await vi.advanceTimersByTimeAsync(RELEASE_GAP_MS - 1);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect((await next).outcome).toBe(SCAN_OUTCOME.READ);
    expect(calls).toHaveLength(2);
  });

  it('does not wait when the last scanner closed long ago', async () => {
    const calls = camera((o) => o.success({ result: 'EV-1' }));
    await scanTicket();
    await vi.advanceTimersByTimeAsync(RELEASE_GAP_MS);
    const res = await scanTicket();
    expect(res.outcome).toBe(SCAN_OUTCOME.READ);
    expect(calls).toHaveLength(2);
  });

  it('tries once more, after a pause, when the scanner could not open', async () => {
    let opened = 0;
    camera((o) => {
      opened += 1;
      // The SDK retries the camera-only refusal with the album at once: both fail first.
      if (opened <= 2) {
        o.fail({ errMsg: 'scanCode:fail camera busy' });
      } else {
        o.success({ result: 'EV-OK' });
      }
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS - 1);
    expect(opened).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await scan).toMatchObject({ outcome: SCAN_OUTCOME.READ, code: 'EV-OK' });
  });

  it('says failed when the second opening fails too, and never tries a third', async () => {
    const calls = camera((o) => o.fail({ errMsg: 'scanCode:fail camera busy' }));
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS);
    expect((await scan).outcome).toBe(SCAN_OUTCOME.FAILED);
    expect(calls).toHaveLength(4);
  });

  it('never retries a cancel, a refused permission, or a runtime without a scanner', async () => {
    const calls = camera((o) => o.fail({ errMsg: 'scanCode:fail cancel' }));
    expect((await scanTicket()).outcome).toBe(SCAN_OUTCOME.CANCELLED);
    expect(calls).toHaveLength(1);
    delete globalThis.wx.scanCode;
    resetScanState();
    expect((await scanTicket()).outcome).toBe(SCAN_OUTCOME.FAILED);
  });

  it('gives up a scan whose answer never comes once the page is back on screen', async () => {
    let late;
    camera((o) => {
      late = o.success;
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    scanLifecycle.pageHidden();
    await vi.advanceTimersByTimeAsync(20000);
    scanLifecycle.pageShown();
    await vi.advanceTimersByTimeAsync(LOST_ANSWER_MS);
    expect((await scan).outcome).toBe(SCAN_OUTCOME.CANCELLED);
    // The host wakes up afterwards: nobody is waiting, and the next scan is its own.
    late({ result: 'EV-LATE' });
    const calls = camera((o) => o.success({ result: 'EV-NEXT' }));
    const next = scanTicket();
    await vi.advanceTimersByTimeAsync(RELEASE_GAP_MS);
    expect((await next).code).toBe('EV-NEXT');
    expect(calls).toHaveLength(1);
  });

  it('keeps waiting while the scanner covers the page, however long the agent aims', async () => {
    let answer;
    camera((o) => {
      answer = o.success;
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    scanLifecycle.pageHidden();
    await vi.advanceTimersByTimeAsync(60000);
    answer({ result: 'EV-SLOW' });
    expect((await scan).code).toBe('EV-SLOW');
  });

  it('a page shown without ever being covered says nothing about the scanner', async () => {
    let answer;
    camera((o) => {
      answer = o.success;
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    scanLifecycle.pageShown();
    await vi.advanceTimersByTimeAsync(LOST_ANSWER_MS * 4);
    answer({ result: 'EV-1' });
    expect((await scan).code).toBe('EV-1');
  });

  it('an answer that arrives within the grace is the answer', async () => {
    let answer;
    camera((o) => {
      answer = o.success;
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    scanLifecycle.pageHidden();
    scanLifecycle.pageShown();
    await vi.advanceTimersByTimeAsync(LOST_ANSWER_MS - 1);
    answer({ result: 'EV-JUST' });
    expect((await scan).code).toBe('EV-JUST');
  });

  it('covered again before the grace ends: the host reopened a scanner, the scan lives', async () => {
    let answer;
    camera((o) => {
      answer = o.success;
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    scanLifecycle.pageHidden();
    scanLifecycle.pageShown();
    await vi.advanceTimersByTimeAsync(500);
    scanLifecycle.pageHidden();
    await vi.advanceTimersByTimeAsync(LOST_ANSWER_MS * 3);
    answer({ result: 'EV-ALBUM' });
    expect((await scan).code).toBe('EV-ALBUM');
  });
});

describe('whose hide is it — the scanner’s, or the user leaving?', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 21, 20, 0, 0));
  });

  it('the scanner’s while one is open, and for a moment after it closed', async () => {
    expect(scanLifecycle.scannerOwnsScreen()).toBe(false);
    let answer;
    camera((o) => {
      answer = o.success;
    });
    const scan = scanTicket();
    await vi.advanceTimersByTimeAsync(0);
    expect(scanLifecycle.scannerOwnsScreen()).toBe(true);
    answer({ result: 'EV-1' });
    await scan;
    expect(scanLifecycle.scannerOwnsScreen()).toBe(true);
    await vi.advanceTimersByTimeAsync(SCANNER_SETTLE_MS - 1);
    expect(scanLifecycle.scannerOwnsScreen()).toBe(true);
    await vi.advanceTimersByTimeAsync(1);
    expect(scanLifecycle.scannerOwnsScreen()).toBe(false);
  });

  it('the scanner’s too while the next opening waits for the camera’s breath', async () => {
    camera((o) => o.success({ result: 'EV-1' }));
    await scanTicket();
    await vi.advanceTimersByTimeAsync(SCANNER_SETTLE_MS);
    await scanTicket();
    const next = scanTicket();
    expect(scanLifecycle.scannerOwnsScreen()).toBe(true);
    await vi.advanceTimersByTimeAsync(RELEASE_GAP_MS);
    await next;
  });
});
