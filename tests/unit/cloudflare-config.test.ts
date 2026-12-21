import { describe, expect, it } from 'vitest';
import defineWorker from '../../cloudflare.config';

type Binding = { type: string; name?: string };

describe('cloudflare.config.ts', () => {
  // If the config starts branching on ctx.mode, test each mode here.
  const env = defineWorker().worker.env as Record<string, Binding>;

  it('declares the D1 binding under DB', () => {
    expect(env.DB).toMatchObject({ type: 'd1', name: 'naqsh' });
  });

  it('keeps secrets out of plain-text bindings', () => {
    // Secrets must be `secret` bindings (values from .dev.vars / Cloudflare), never text committed here.
    const textNames = Object.entries(env).filter(([, b]) => b.type === 'text').map(([n]) => n);
    for (const name of textNames) expect(name).not.toMatch(/SECRET|TOKEN|KEY|PASSWORD|PEPPER/i);
  });

  it('adds no Images or R2 binding without owner approval (ADR-003, ADR-005)', () => {
    const types = Object.values(env).map((b) => b.type);
    expect(types).not.toContain('images');
    expect(types).not.toContain('r2');
  });
});
