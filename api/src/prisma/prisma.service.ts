import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { PrismaClient } from '../generated/prisma/client';
import { createPrismaAdapter } from './create-prisma-client';

// Connects on first query rather than on module init: the process must start while the database
// is down, so /health/ready can report it instead of the app crash-looping.
@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(config: AppConfig) {
    super({ adapter: createPrismaAdapter(config.databaseUrl) });
  }

  // onModuleDestroy would be too early: it runs while the HTTP server is still answering requests.
  // Whatever uses the database in the background has to stop in beforeApplicationShutdown.
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
