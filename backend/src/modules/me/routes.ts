import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { C, out } from '../../lib/db.ts';
import { badRequest, notFound } from '../../lib/errors.ts';
import { requireUser } from '../../lib/auth.ts';
import { HttpUrl, limit, typed } from '../../lib/util.ts';
import { APP_KINDS, Crop, MAX_UPLOAD, ownUpload, saveImage, UploadUrl } from '../../lib/storage.ts';
import { latestLegal } from '../content/routes.ts';
import { activity } from '../admin/log.ts';
import { deleteAccount } from '../users/service.ts';

const STEPS = ['personal', 'work', 'photo', 'terms', 'done'];
const MIN_AGE = 18; // ponytail: legal copy still says [Minimum age requirement]; India's DPDP Act treats under-18s as children
const DMY = z.union([z.literal(''), z.string().regex(/^\d{2}\/\d{2}\/\d{4}$/)]);
const Text = (max: number) => z.string().trim().max(max);

const Experience = z.object({
  id: z.string().max(40),
  title: Text(80),
  company: Text(80),
  start: DMY,
  end: DMY,
  location: Text(80),
  description: Text(500),
}).refine(x => !x.start || !x.end || dmy(x.end) >= dmy(x.start), { message: 'End date can’t be before the start date', path: ['end'] });
type Experience = z.infer<typeof Experience>;

const Education = z.object({
  id: z.string().max(40),
  school: Text(100),
  degree: Text(100),
  field: Text(100),
  start: DMY,
  end: DMY, // may be in the future: expected graduation
  location: Text(80),
  description: Text(300),
}).refine(x => !x.start || !x.end || dmy(x.end) >= dmy(x.start), { message: 'End year can’t be before the start year', path: ['end'] });

const Patch = z
  .object({
    fullName: z.string().trim().min(2).max(60),
    gender: z.enum(['Male', 'Female']),
    dob: z.iso.date().refine(d => {
      const cutoff = new Date();
      cutoff.setFullYear(cutoff.getFullYear() - MIN_AGE);
      return new Date(d) <= cutoff && d > '1900-01-01';
    }, `You must be at least ${MIN_AGE}`),
    position: Text(80),
    company: Text(80),
    location: Text(80),
    avatarUrl: UploadUrl.nullable(),
    bio: Text(3000),
    about: Text(3000),
    website: HttpUrl,
    linkedin: HttpUrl,
    instagram: HttpUrl,
    extraLinks: z.array(HttpUrl).max(5),
    photos: z.array(UploadUrl).max(6),
    experiences: z.array(Experience).max(20),
    education: z.array(Education).max(10),
    /** Onboarding screen the user moved on to; only ever moves forward. */
    step: z.enum(['work', 'photo', 'terms']),
  })
  .partial()
  .strict();

const dmy = (s: string) => {
  const [d, m, y] = s.split('/').map(Number);
  return new Date(y!, m! - 1, d).getTime();
};
/** Total years across experiences (overlaps counted twice: good enough for a filter). */
const experienceYears = (xs: Experience[]) =>
  Math.min(50, Math.floor(xs.reduce((n, x) => (x.start ? n + Math.max(0, (x.end ? dmy(x.end) : Date.now()) - dmy(x.start)) : n), 0) / (365.25 * 864e5)));

const ME = Object.fromEntries(
  ('phone fullName gender dob position company location avatarUrl bio about website linkedin instagram extraLinks photos experiences education ' +
    'verified superUser onboardingStep connectionsCount thumbsCount termsVersion privacyVersion consentAt createdAt').split(' ').map(k => [k, 1]),
);

export async function meById(id: string) {
  const me = await C.users.findOne({ _id: id }, { projection: ME });
  if (!me) throw notFound();
  me.superUser = !!me.superUser; // accounts from before the role have no field
  me.thumbsCount ??= 0; // nor one from before thumbs up
  me.education ??= []; // nor from before education
  return out(me);
}

export default async function me(fastify: FastifyInstance) {
  const app = typed(fastify);
  app.addHook('onRequest', requireUser);

  app.get('/me', req => meById(req.user.id));

  app.patch('/me', { schema: { body: Patch } }, async req => {
    const { step, experiences, ...fields } = req.body;
    if (fields.avatarUrl || fields.photos) {
      const cur = await C.users.findOne({ _id: req.user.id }, { projection: { avatarUrl: 1, photos: 1 } });
      const had = [cur?.avatarUrl, ...(cur?.photos ?? [])];
      if ([fields.avatarUrl, ...(fields.photos ?? [])].some(u => u && !had.includes(u) && !ownUpload(u, req.user.id)))
        throw badRequest('Upload the image first');
    }
    const set: Record<string, unknown> = { ...fields };
    if (experiences) Object.assign(set, { experiences, experienceYears: experienceYears(experiences) });
    if (Object.keys(set).length) await C.users.updateOne({ _id: req.user.id }, { $set: set });

    const me = await meById(req.user.id);
    if (step && STEPS.indexOf(step) > STEPS.indexOf(me.onboardingStep)) {
      if (!(me.fullName && me.gender && me.dob)) throw badRequest('Add your name, gender and date of birth first');
      if (step === 'terms' && !me.avatarUrl) throw badRequest('Add a profile photo first');
      await C.users.updateOne({ _id: req.user.id }, { $set: { onboardingStep: step } });
      me.onboardingStep = step;
    }
    return me;
  });

  app.post('/me/consent', { schema: { body: z.object({ termsVersion: z.int(), privacyVersion: z.int() }) } }, async req => {
    const [terms, privacy] = await Promise.all([latestLegal('terms'), latestLegal('privacy')]);
    if (req.body.termsVersion !== terms.version || req.body.privacyVersion !== privacy.version)
      throw badRequest('The terms were updated, please review them again', 'legal_outdated');
    const u = await C.users.findOneAndUpdate(
      { _id: req.user.id, onboardingStep: { $in: ['terms', 'done'] } },
      { $set: { consentAt: new Date(), termsVersion: terms.version, privacyVersion: privacy.version, onboardingStep: 'done' } },
      { projection: { fullName: 1 } },
    );
    if (!u) throw badRequest('Finish your profile first');
    if (req.user.onboardingStep === 'terms') await activity('onboarded', `${u.fullName} joined Orier`, `/admin/users/${req.user.id}`);
    return meById(req.user.id);
  });

  app.put(
    '/me/push-token',
    { schema: { body: z.object({ token: z.string().min(10).max(4096), platform: z.enum(['android', 'ios']).optional() }) } },
    async (req, reply) => {
      const { token, platform } = req.body;
      // A device token belongs to whoever signed in on that phone last
      await C.sessions.updateMany({ pushToken: token, _id: { $ne: req.sessionId } }, { $set: { pushToken: null } });
      await C.sessions.updateOne({ _id: req.sessionId }, { $set: { pushToken: token, ...(platform && { platform }) } });
      return reply.code(204).send();
    },
  );

  // Settings → push off: this phone stops getting pushes, other signed-in phones keep theirs
  app.delete('/me/push-token', async (req, reply) => {
    await C.sessions.updateOne({ _id: req.sessionId }, { $set: { pushToken: null } });
    return reply.code(204).send();
  });

  app.delete('/me', async (req, reply) => {
    await deleteAccount(req.user.id);
    return reply.code(204).send();
  });

  app.post('/media', { schema: { querystring: z.object({ kind: z.enum(APP_KINDS), crop: Crop.optional() }) } }, async req => {
    await limit(`upload:${req.user.id}`, 30, 3600, 'Upload limit reached, try again later');
    const file = await req.file({ limits: { fileSize: MAX_UPLOAD, files: 1 } });
    if (!file) throw badRequest('Attach an image as "file"');
    return { url: await saveImage(await file.toBuffer(), req.query.kind, req.user.id, req.query.crop) };
  });
}
