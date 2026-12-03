import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VERSION_COMPATIBILITY_ERRORS,
  VERSION_MAXIMUM_PROBLEM_KEY,
  VERSION_MINIMUM_PROBLEM_KEY,
} from '@tamanu/constants';
import { ClientIncompatibleError } from '@tamanu/errors';
import { buildVersionCompatibilityCheck } from '../../src/utils/buildVersionCompatibilityCheck';
import { log } from '../../src/services/logging';

vi.mock('../../src/services/logging', () => ({
  log: {
    error: vi.fn(),
  },
}));

function makeReq(headers = {}, path = '/api/sync/pull') {
  return {
    path,
    header: name => headers[name],
  };
}

function makeRes() {
  return {
    setHeader: vi.fn(),
  };
}

describe('buildVersionCompatibilityCheck', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sets min/max headers when configured', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq();
    const res = makeRes();
    const next = vi.fn();

    check(req, res, next);

    expect(res.setHeader).toHaveBeenCalledWith('X-Min-Client-Version', '1.0.0');
    expect(res.setHeader).toHaveBeenCalledWith('X-Max-Client-Version', '2.0.0');
  });

  it('calls next when X-Version is missing (third-party / tests)', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({});
    const res = makeRes();
    const next = vi.fn();

    check(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('allows a client version inside [min, max]', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({ 'X-Version': '1.5.0' });
    const res = makeRes();
    const next = vi.fn();

    check(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('allows client exactly at min and max', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');

    for (const version of ['1.0.0', '2.0.0']) {
      const next = vi.fn();
      check(makeReq({ 'X-Version': version }), makeRes(), next);
      expect(next).toHaveBeenCalledWith();
    }
  });

  it('throws ClientIncompatibleError when client is below min', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({ 'X-Version': '0.9.9' });
    const res = makeRes();
    const next = vi.fn();

    expect(() => check(req, res, next)).toThrow(ClientIncompatibleError);
    expect(next).not.toHaveBeenCalled();
  });

  it('includes minimum and maximum keys on LOW error', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({ 'X-Version': '0.9.9' });
    const res = makeRes();
    const next = vi.fn();

    try {
      check(req, res, next);
    } catch (e) {
      expect(e).toBeInstanceOf(ClientIncompatibleError);
      expect(e.message).toBe(VERSION_COMPATIBILITY_ERRORS.LOW);
      expect(e.extraData[VERSION_MINIMUM_PROBLEM_KEY]).toBe('1.0.0');
      expect(e.extraData[VERSION_MAXIMUM_PROBLEM_KEY]).toBe('2.0.0');
      return;
    }
    throw new Error('expected ClientIncompatibleError');
  });

  it('throws ClientIncompatibleError when client is above max by more than a patch', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({ 'X-Version': '2.1.0' });
    const res = makeRes();
    const next = vi.fn();

    expect(() => check(req, res, next)).toThrow(ClientIncompatibleError);
    expect(next).not.toHaveBeenCalled();
  });

  it('includes minimum and maximum keys on HIGH error', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({ 'X-Version': '2.1.0' });
    const res = makeRes();
    const next = vi.fn();

    try {
      check(req, res, next);
    } catch (e) {
      expect(e.message).toBe(VERSION_COMPATIBILITY_ERRORS.HIGH);
      expect(e.extraData[VERSION_MINIMUM_PROBLEM_KEY]).toBe('1.0.0');
      expect(e.extraData[VERSION_MAXIMUM_PROBLEM_KEY]).toBe('2.0.0');
      return;
    }
    throw new Error('expected ClientIncompatibleError');
  });

  it('allows client above max when only the patch segment is newer', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
    const req = makeReq({ 'X-Version': '2.0.1' });
    const res = makeRes();
    const next = vi.fn();

    check(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(log.error).toHaveBeenCalledWith(
      'Allowing client v2.0.1 with higher patch than max supported v2.0.0 to connect',
    );
  });

  it('includes mobile updateUrl in LOW error extraData when configured', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0', {
      mobile: 'https://example.com/update?min={minVersion}',
    });
    const req = makeReq({
      'X-Version': '0.1.0',
      'X-Tamanu-Client': 'Tamanu Mobile',
    });
    const res = makeRes();
    const next = vi.fn();

    try {
      check(req, res, next);
    } catch (e) {
      expect(e.extraData.updateUrl).toBe('https://example.com/update?min=1.0.0');
      return;
    }
    throw new Error('expected ClientIncompatibleError');
  });

  it('skips min check when min is falsy', () => {
    const check = buildVersionCompatibilityCheck(undefined, '2.0.0');
    const req = makeReq({ 'X-Version': '0.0.1' });
    const res = makeRes();
    const next = vi.fn();

    check(req, res, next);

    expect(next).toHaveBeenCalledWith();
  });

  it('skips max check when max is falsy', () => {
    const check = buildVersionCompatibilityCheck('1.0.0', undefined);
    const req = makeReq({ 'X-Version': '99.0.0' });
    const res = makeRes();
    const next = vi.fn();

    check(req, res, next);

    expect(next).toHaveBeenCalledWith();
  });
  describe('what an out-of-date mobile app may still do', () => {
    const MOBILE = { 'X-Version': '2.70.0', 'X-Tamanu-Client': 'Tamanu Mobile' };

    it('lets an out-of-date mobile app log in, so staff can work while it updates', () => {
      const check = buildVersionCompatibilityCheck('2.71.0', '2.71.999');
      const req = makeReq(MOBILE, '/api/login');
      const res = makeRes();
      const next = vi.fn();

      check(req, res, next);

      expect(next).toHaveBeenCalledWith();
    });

    it('lets an out-of-date mobile app fetch its facility settings, so a device held at the security check can pick up a changed setting', () => {
      const check = buildVersionCompatibilityCheck('2.71.0', '2.71.999');
      const req = makeReq(MOBILE, '/api/setFacility');
      const res = makeRes();
      const next = vi.fn();

      check(req, res, next);

      expect(next).toHaveBeenCalledWith();
    });

    it('does not let a mobile app too old to update itself fetch its facility settings', () => {
      const check = buildVersionCompatibilityCheck('2.71.0', '2.71.999');
      const req = makeReq(
        { 'X-Version': '2.69.5', 'X-Tamanu-Client': 'Tamanu Mobile' },
        '/api/setFacility',
      );
      const res = makeRes();

      expect(() => check(req, res, vi.fn())).toThrow(ClientIncompatibleError);
    });

    it('still turns that app away from every other route, which is what starts its update', () => {
      const check = buildVersionCompatibilityCheck('2.71.0', '2.71.999');
      const req = makeReq(MOBILE, '/api/sync/pull');
      const res = makeRes();

      expect(() => check(req, res, vi.fn())).toThrow(ClientIncompatibleError);
    });

    it('does not exempt a mobile app too old to update itself, which only offers the update link at login', () => {
      const check = buildVersionCompatibilityCheck('2.71.0', '2.71.999');
      const req = makeReq(
        { 'X-Version': '2.69.5', 'X-Tamanu-Client': 'Tamanu Mobile' },
        '/api/login',
      );
      const res = makeRes();

      expect(() => check(req, res, vi.fn())).toThrow(ClientIncompatibleError);
    });

    it('does not exempt other clients from logging in out of date', () => {
      const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
      const req = makeReq(
        { 'X-Version': '0.1.0', 'X-Tamanu-Client': 'Tamanu Facility Server' },
        '/api/login',
      );
      const res = makeRes();

      expect(() => check(req, res, vi.fn())).toThrow(ClientIncompatibleError);
    });

    it('does not exempt a mobile app that is too new, which updating cannot fix', () => {
      const check = buildVersionCompatibilityCheck('1.0.0', '2.0.0');
      const req = makeReq(
        { 'X-Version': '9.0.0', 'X-Tamanu-Client': 'Tamanu Mobile' },
        '/api/login',
      );
      const res = makeRes();

      expect(() => check(req, res, vi.fn())).toThrow(ClientIncompatibleError);
    });
  });
});
