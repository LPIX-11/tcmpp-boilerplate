import { describe, it, expect } from 'vitest';
import { Bus } from './index.js';

describe('Bus.onState', () => {
  it('hands the listener the VALUE, with the change record second', () => {
    const seen = [];
    const off = Bus.onState('tenant.data', (value, change) => seen.push([value, change]));
    Bus.setState('tenant.data', { primaryColor: '#007A3D' });
    off();
    expect(seen).toHaveLength(1);
    expect(seen[0][0]).toEqual({ primaryColor: '#007A3D' });
    expect(seen[0][1]).toMatchObject({ key: 'tenant.data', value: { primaryColor: '#007A3D' } });
  });

  it('passes a primitive through unchanged', () => {
    const seen = [];
    const off = Bus.onState('network.connected', (value) => seen.push(value));
    Bus.setState('network.connected', false);
    off();
    expect(seen).toEqual([false]);
  });
});
