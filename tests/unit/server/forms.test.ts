import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { action, checkbox, formValues, handlePost, id, idList, optionalText } from '../../../src/server/forms';
import { DomainError } from '../../../src/domain/errors';

const url = new URL('http://localhost/admin/posts/1/');
const post = (fields: Record<string, string | string[]>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const one of [v].flat()) form.append(k, one);
  return new Request(url, { method: 'POST', body: form });
};

describe('formValues', () => {
  it('turns repeated names into arrays', () => {
    const form = new FormData();
    form.append('a', '1');
    form.append('c', '1');
    form.append('c', '2');
    expect(formValues(form)).toEqual({ a: '1', c: ['1', '2'] });
  });
});

describe('field schemas', () => {
  it('coerce ids, empty optional text and checkbox groups', () => {
    expect(id.parse('7')).toBe(7);
    expect(id.safeParse('0').success).toBe(false);
    expect(id.safeParse('x').success).toBe(false);
    expect(optionalText.parse('  ')).toBeNull();
    expect(optionalText.parse(' a ')).toBe('a');
    expect(idList.parse(undefined)).toEqual([]);
    expect(idList.parse('3')).toEqual([3]);
    expect(idList.parse(['3', '4'])).toEqual([3, 4]);
    expect(checkbox.parse(undefined)).toBe(false);
    expect(checkbox.parse('on')).toBe(true);
  });
});

describe('handlePost', () => {
  const ran: unknown[] = [];
  const actions = {
    save: action(z.object({ title: z.string().min(1) }), 'Saved.', async (data) => void ran.push(data)),
    go: action(z.object({}), 'Moved.', async () => '/admin/'),
    fail: action(z.object({}), 'x', async () => {
      throw new DomainError('invalid_slug', 'Bad slug.');
    }),
    crash: action(z.object({}), 'x', async () => {
      throw new Error('bug');
    }),
  };

  it('ignores GET', async () => {
    expect(await handlePost(new Request(url), url, actions)).toBeNull();
  });

  it('validates, runs and redirects back with a notice', async () => {
    const res = (await handlePost(post({ intent: 'save', title: 'T' }), url, actions)) as Response;
    expect(res.status).toBe(303);
    expect(res.headers.get('Location')).toBe('/admin/posts/1/?notice=Saved.');
    expect(ran).toEqual([{ title: 'T' }]);
  });

  it('redirects where the action says', async () => {
    const res = (await handlePost(post({ intent: 'go' }), url, actions)) as Response;
    expect(res.headers.get('Location')).toBe('/admin/?notice=Moved.');
  });

  it('returns invalid input with the submitted values, without running the action', async () => {
    ran.length = 0;
    expect(await handlePost(post({ intent: 'save', title: '' }), url, actions)).toMatchObject({ error: /title/, values: { title: '' } });
    expect(ran).toEqual([]);
  });

  it('rejects unknown intents, including inherited names', async () => {
    expect(await handlePost(post({ intent: 'nope' }), url, actions)).toMatchObject({ error: 'Unknown form action.' });
    expect(await handlePost(post({ intent: 'toString' }), url, actions)).toMatchObject({ error: 'Unknown form action.' });
  });

  it('shows domain errors and rethrows anything else', async () => {
    expect(await handlePost(post({ intent: 'fail' }), url, actions)).toMatchObject({ error: 'Bad slug.' });
    await expect(handlePost(post({ intent: 'crash' }), url, actions)).rejects.toThrow('bug');
  });
});
