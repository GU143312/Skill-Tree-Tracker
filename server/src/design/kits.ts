import { BadRequestException, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { z } from 'zod';
import { documentSchema, inspect, syllabusSchema, assets } from './document';

const parent = resolve(__dirname, '../..');
const root = resolve(
  parent,
  basename(parent) === 'dist' ? '../..' : '..',
  'content/courses',
);
// Never turn an HTTP parameter into a filesystem path. Only checked-in assets
// and manifests are eligible for distribution.
export const catalog = ['python-orders', 'library-joins'] as const;
const locations: Record<(typeof assets)[number], string> = {
  'orders.csv': 'python-orders',
  'valid-orders.csv': 'python-orders',
  'report.md': 'python-orders',
  'guide.md': 'python-orders',
  'library.sql': 'library-joins',
};
const manifest = z
  .object({
    key: z.enum(catalog),
    title: z.string().min(1).max(160),
    description: z.string().max(4000),
    language: z.string(),
    author: z.string().min(1),
    version: z.string().min(1),
    provenance: z.string().min(1),
    lessons: z.array(z.string().regex(/^\d{2}$/)).min(1),
    syllabus: syllabusSchema,
  })
  .strict();

export function resource(name: string) {
  const parsed = z.enum(assets).safeParse(name);
  if (!parsed.success) throw new NotFoundException('Unknown lesson resource.');
  const filename = parsed.data;
  return {
    filename,
    text: readFileSync(resolve(root, locations[filename], filename), 'utf8'),
  };
}
function readKit(key: (typeof catalog)[number]) {
  const read = (file: string): unknown =>
    JSON.parse(
      readFileSync(resolve(root, key, file + '.json'), 'utf8'),
    ) as unknown;
  const { lessons, syllabus, ...info } = manifest.parse(read('manifest'));
  const document = documentSchema.parse({
    lessons: lessons.map(read),
    syllabus,
  });
  const issues = inspect(document, undefined, true);
  if (info.key !== key || issues.length)
    throw new Error(
      'Invalid built-in course ' + key + ' ' + JSON.stringify(issues),
    );
  for (const lesson of document.lessons) {
    for (const file of lesson.assets) {
      if (locations[file] !== key || !resource(file).text.trim())
        throw new Error('Missing course material ' + file);
    }
  }
  return {
    info: {
      ...info,
      lessons: lessons.length,
      minutes: document.lessons.reduce((t, n) => t + n.minutes, 0),
      questions: document.lessons.reduce((t, n) => t + n.questions.length, 0),
    },
    document,
  };
}
export type Kit = ReturnType<typeof readKit>;
const kits = catalog.map(readKit);
export const listKits = () => kits.map((k) => k.info);
export function getKit(key: string) {
  const kit = kits.find((k) => k.info.key === key);
  if (!kit) throw new BadRequestException('Choose an installed course kit.');
  return kit;
}
