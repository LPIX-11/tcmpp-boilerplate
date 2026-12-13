import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appDialog, confirmDialog, DIALOG_SELECTOR } from './dialog.js';

const stack = (page) => {
  globalThis.getCurrentPages = () => (page ? [page] : []);
};

beforeEach(() => {
  globalThis.wx.showModal = vi.fn(({ success }) => success({ confirm: true }));
});
afterEach(() => {
  delete globalThis.getCurrentPages;
});

describe('appDialog', () => {
  it('uses the page’s dialog component when it declares one', async () => {
    const show = vi.fn(() => Promise.resolve(true));
    stack({ selectComponent: (sel) => (sel === DIALOG_SELECTOR ? { show } : null) });
    expect(await appDialog({ title: 'T', message: 'M' })).toBe(true);
    expect(show).toHaveBeenCalledWith({ title: 'T', message: 'M' });
    expect(wx.showModal).not.toHaveBeenCalled();
  });

  it('falls back to the system modal on a page without one', async () => {
    stack({ selectComponent: () => null });
    const onCancel = vi.fn();
    wx.showModal = vi.fn(({ success }) => success({ confirm: false }));
    expect(await appDialog({ message: 'M', cancelText: 'Non', onCancel })).toBe(false);
    expect(wx.showModal.mock.calls[0][0]).toMatchObject({ content: 'M', showCancel: true });
    expect(onCancel).toHaveBeenCalled();
  });

  it('never rejects: a modal the runtime refuses is a no', async () => {
    stack(null);
    wx.showModal = vi.fn(({ fail }) => fail({ errMsg: 'showModal:fail' }));
    expect(await appDialog({ message: 'M' })).toBe(false);
  });

  it('pauses the page’s loader while it asks, and brings it back', async () => {
    let answer;
    const page = {
      data: { _loaderVisible: true, _loaderMessage: 'Paiement…' },
      _loaderGeneration: 3,
      setData: vi.fn(),
      selectComponent: () => ({ show: () => new Promise((r) => (answer = r)) }),
    };
    stack(page);
    const asked = appDialog({ message: 'Continuer ?' });
    expect(page.setData).toHaveBeenCalledWith({ _loaderVisible: false });
    answer(true);
    await asked;
    expect(page.setData).toHaveBeenLastCalledWith({
      _loaderVisible: true,
      _loaderMessage: 'Paiement…',
    });
  });

  it('leaves the loader alone when the page changed it meanwhile', async () => {
    let answer;
    const page = {
      data: { _loaderVisible: true, _loaderMessage: 'x' },
      _loaderGeneration: 1,
      setData: vi.fn(),
      selectComponent: () => ({ show: () => new Promise((r) => (answer = r)) }),
    };
    stack(page);
    const asked = appDialog({});
    page._loaderGeneration = 2; // the page hid or re-showed its loader itself
    answer(false);
    await asked;
    expect(page.setData).toHaveBeenCalledTimes(1);
  });
});

describe('confirmDialog', () => {
  it('asks a yes/no question with the message it was given', async () => {
    stack(null);
    expect(await confirmDialog('Transaction identique, continuer ?')).toBe(true);
    expect(wx.showModal.mock.calls[0][0]).toMatchObject({
      content: 'Transaction identique, continuer ?',
      showCancel: true,
    });
  });
});
