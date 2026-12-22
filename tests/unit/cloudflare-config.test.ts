import { describe, expect, it } from 'vitest';
import defineWorker from '../../cloudflare.config';
import { isAdminPath } from '../../src/config/routes';

type Binding = { type: string; name?: string };

describe('cloudflare.config.ts', () => {
  // If the config starts branching on ctx.mode, test each mode here.
  const env = defineWorker().worker.env as Record<string, Binding>;

  it('sends admin and API paths to the Worker before the static 404 page answers them', () => {
    expect(defineWorker().worker.assets).toMatchObject({ notFoundHandling: '404-page', runWorkerFirst: ['/admin', '/admin/*', '/api/*', '/_image'] });
    for (const path of ['/admin', '/admin/', '/admin/posts/1/']) expect(isAdminPath(path)).toBe(true);
    for (const path of ['/administration/', '/articles/admin/']) expect(isAdminPath(path)).toBe(false);
  });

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
