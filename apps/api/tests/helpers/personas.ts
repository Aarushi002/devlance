import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import request from 'supertest';
import { SUPER_ADMIN_ROLE_NAME } from '@devlance/shared';
import { createApp } from '../../src/app.js';
import { auth } from '../../src/auth/auth.js';
import { migrator } from './db.js';

export const app = createApp();
export const WEB_ORIGIN = 'http://localhost:5173';
export const TEST_PASSWORD = 'test-password-for-ci-only-1';

export interface Persona {
  id: string;
  email: string;
  name: string;
  cookie: string;
}

interface PersonaOptions {
  client?: boolean;
  freelancer?: boolean;
  completeFreelancer?: boolean;
  verified?: boolean;
  staffPermissions?: string[];
  superAdmin?: boolean;
  twoFactor?: boolean;
  status?: 'ACTIVE' | 'SUSPENDED';
  signIn?: boolean;
}

/** Creates a user with fixtures and signs in through Better Auth to obtain a real session cookie. */
export async function createPersona(label: string, options: PersonaOptions = {}): Promise<Persona> {
  const email = `${label.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${randomUUID().slice(0, 6)}@devlance.test`;
  const name = label;
  const user = await migrator.user.create({
    data: { email, name, emailVerified: options.verified ?? true },
  });
  await migrator.account.create({
    data: {
      userId: user.id,
      providerId: 'credential',
      accountId: user.id,
      password: await hashPassword(TEST_PASSWORD),
    },
  });

  if (options.client)
    await migrator.clientProfile.create({
      data: { userId: user.id, displayName: name, country: 'IN' },
    });
  if (options.freelancer || options.completeFreelancer) {
    const category = await migrator.category.findFirstOrThrow({
      where: { slug: 'full-stack-development' },
    });
    const skills = await migrator.skill.findMany({ take: 3, orderBy: { name: 'asc' } });
    await migrator.freelancerProfile.create({
      data: {
        userId: user.id,
        ...(options.completeFreelancer
          ? {
              headline: 'Experienced engineer for web applications',
              bio: 'I build and maintain web applications with a focus on reliability, testing and clear communication with clients throughout the project lifecycle and beyond.',
              primaryCategoryId: category.id,
              country: 'IN',
              availability: 'FULL_TIME',
              skills: { create: skills.map((s) => ({ skillId: s.id, yearsExperience: 3 })) },
            }
          : {}),
      },
    });
  }
  if (options.staffPermissions?.length) {
    const role = await migrator.staffRole.create({
      data: {
        name: `Test role ${randomUUID().slice(0, 8)}`,
        permissions: { create: options.staffPermissions.map((permission) => ({ permission })) },
      },
    });
    await migrator.userStaffRole.create({ data: { userId: user.id, roleId: role.id } });
  }
  if (options.superAdmin) {
    const role = await migrator.staffRole.findFirstOrThrow({
      where: { name: SUPER_ADMIN_ROLE_NAME },
    });
    await migrator.userStaffRole.create({ data: { userId: user.id, roleId: role.id } });
  }

  let cookie = '';
  if (options.signIn !== false && (options.verified ?? true)) {
    // Server-side call (not rate limited) that goes through the same Better Auth sign-in logic.
    const response = await auth.api.signInEmail({
      body: { email, password: TEST_PASSWORD },
      asResponse: true,
    });
    if (!response.ok) throw new Error(`sign-in failed for ${label}: ${response.status}`);
    cookie = response.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  }
  // A session that completed TOTP is simulated by enabling 2FA after sign-in; the real TOTP
  // challenge is covered separately in auth.test.ts.
  if (options.twoFactor)
    await migrator.user.update({ where: { id: user.id }, data: { twoFactorEnabled: true } });
  if (options.status === 'SUSPENDED') {
    await migrator.user.update({ where: { id: user.id }, data: { status: 'SUSPENDED' } });
  }
  return { id: user.id, email, name, cookie };
}

export const anonymous: Persona = { id: '', email: '', name: 'Anonymous', cookie: '' };

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

/** Sends a request as a persona with the browser headers a real client would send. */
export function as(persona: Persona, method: Method, path: string, body?: unknown) {
  let req = request(app)[method](path).set('Origin', WEB_ORIGIN);
  if (persona.cookie) req = req.set('Cookie', persona.cookie);
  if (body !== undefined)
    req = req.set('Content-Type', 'application/json').send(JSON.stringify(body));
  return req;
}
