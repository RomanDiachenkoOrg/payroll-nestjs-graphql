import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { Request, Response } from 'express';
import { join } from 'path';
import { formatPercent, formatUsd } from './common/money';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const hbs = require('hbs');

let helpersRegistered = false;

function registerHelpers(): void {
  if (helpersRegistered) return;
  helpersRegistered = true;
  hbs.registerHelper('money', (cents: number) => formatUsd(cents ?? 0));
  hbs.registerHelper('percent', (bp: number) => formatPercent(bp ?? 0));
  hbs.registerHelper('hours', (h: number) => (Math.round((h ?? 0) * 100) / 100).toString());
  hbs.registerHelper('eq', (a: unknown, b: unknown) => a === b);
  hbs.registerHelper('lower', (s: string) => (s ?? '').toLowerCase());
  hbs.registerHelper('datetime', (d: Date | string | null) =>
    d ? new Date(d).toISOString().replace('T', ' ').slice(0, 16) + ' UTC' : '',
  );
  hbs.registerHelper('isAdmin', (user: { role?: string }) => user?.role === 'ADMIN');
}

/** Shared HTTP setup used by main.ts and the e2e tests. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  const root = join(__dirname, '..');
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
  app.useStaticAssets(join(root, 'public'), { prefix: '/public/' });
  app.setBaseViewsDir(join(root, 'views'));
  app.setViewEngine('hbs');
  app.set('view options', { layout: 'layout' });
  hbs.registerPartials(join(root, 'views', 'partials'));
  registerHelpers();

  const http = app.getHttpAdapter().getInstance();
  http.get('/', (_req: Request, res: Response) => res.redirect('/admin'));
  return app;
}
