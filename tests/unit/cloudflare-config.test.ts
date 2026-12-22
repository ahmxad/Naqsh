import { afterEach, describe, expect, it, vi } from 'vitest';
import defineWorker from '../../cloudflare.config';
import { isAdminPath } from '../../src/config/routes';

type Binding = { type: string; name?: string; id?: string; dev?: { remote?: boolean }; value?: unknown };
const TEST_SITE_KEY = '1x00000000000000000000AA';

describe('cloudflare.config.ts', () => {
  const context = { isPreview: false, mode: undefined };
  const env = defineWorker(context).worker.env as Record<string, Binding>;

  it('sends admin and API paths to the Worker before the static 404 page answers them', () => {
    expect(defineWorker(context).worker.assets).toMatchObject({ notFoundHandling: '404-page', runWorkerFirst: ['/admin', '/admin/*', '/api/*', '/_image'] });
    for (const path of ['/admin', '/admin/', '/admin/posts/1/']) expect(isAdminPath(path)).toBe(true);
    for (const path of ['/administration/', '/articles/admin/']) expect(isAdminPath(path)).toBe(false);
  });

  it('declares the D1 binding under DB', () => {
    expect(env.DB).toMatchObject({ type: 'd1', name: 'naqsh' });
  });

  it('keeps secrets out of plain-text bindings', () => {
    // Secrets must be `secret` bindings (values from .dev.vars / Cloudflare), never text committed here.
    const textNames = Object.entries(env).filter(([, b]) => b.type === 'text').map(([n]) => n);
    for (const name of textNames.filter((n) => n !== 'TURNSTILE_SITE_KEY')) expect(name).not.toMatch(/SECRET|TOKEN|KEY|PASSWORD|PEPPER/i);
  });

  it('adds no Images or R2 binding without owner approval (ADR-003, ADR-005)', () => {
    const types = Object.values(env).map((b) => b.type);
    expect(types).not.toContain('images');
    expect(types).not.toContain('r2');
  });

  describe('build targets', () => {
    afterEach(() => vi.unstubAllEnvs());

    async function load(deploy: string, isPreview: boolean) {
      vi.stubEnv('NAQSH_DEPLOY', deploy);
      vi.resetModules();
      const { default: config } = await import('../../cloudflare.config');
      return config({ isPreview, mode: 'production' }).worker.env as Record<string, Binding>;
    }

    it('ordinary builds stay on local data and the Turnstile test key', async () => {
      const local = await load('', false);
      expect(local.DB.dev).toEqual({ remote: false });
      expect(local.TURNSTILE_SITE_KEY.value).toBe(TEST_SITE_KEY);
    });

    it('a production deploy reads the remote database and uses the real widget', async () => {
      const production = await load('1', false);
      expect(production.DB).toMatchObject({ name: 'naqsh', dev: { remote: true } });
      expect(production.TURNSTILE_SITE_KEY.value).toMatch(/^0x/);
    });

    it('a preview never touches the production database', async () => {
      const [production, preview] = [await load('1', false), await load('1', true)];
      expect(preview.DB).toMatchObject({ name: 'naqsh-preview', dev: { remote: true } });
      expect(preview.DB.id).not.toBe(production.DB.id);
      expect(preview.TURNSTILE_SITE_KEY.value).toBe(TEST_SITE_KEY);
    });
  });
});
