import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { DEMO_PASSWORD, seedDatabase } from './seed';

/** Loads the demo company the first time the app starts on an empty database. */
@Injectable()
export class SeedOnStartup implements OnApplicationBootstrap {
  private readonly logger = new Logger('Seed');

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.get('SKIP_SEED') === 'true') return;
    const seeded = await seedDatabase(this.prisma);
    if (seeded) this.logger.log(`Loaded demo data (password for all demo users: ${DEMO_PASSWORD})`);
  }
}
